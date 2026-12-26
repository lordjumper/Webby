using System.IO;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.VisualBasic.FileIO;

namespace Webby;

// Things people add to their own Webby: a folder with plugin.json and main.js in it. Each runs in a sealed frame on an address of its own,
// so all it can do is ask Webby, and all it can reach is what the person said yes to
public sealed class Plugins(Func<JsonObject> settings, Action save, Action<JsonObject> tell) : IDisposable
{
    // not a neighbour of webby.example, so the browser keeps plugins in a process of their own and a stuck one can't freeze the editor
    public const string Host = "plugin.webby-addon.example";
    public const string Ending = ".webbyplugin";
    private const string Id = "^[a-z0-9][a-z0-9-]{1,40}$";
    private const long MaxTotal = 50_000_000;
    private static readonly string[] Can = ["read", "change"];
    private readonly Dictionary<string, FileSystemWatcher> _watch = [];
    private static string Installed => Path.Combine(Bridge.DataDir, "Plugins");
    private static string Kept => Path.Combine(Bridge.DataDir, "PluginData");
    public static string Workshop => Folders.Plugins;

    private sealed record Manifest(string Name, string Version, string By, string About, string Icon, string Main, string[] Can, string[] Internet)
    {
        // what the person says yes to. If it changes, they are asked again
        public string Asks => string.Join(' ', Can.Concat(Internet).Order(StringComparer.Ordinal));
    }

    // { id: { dir (only for one being made), on, yes } }
    private JsonObject Known { get { if (settings()["plugins"] is JsonObject o) return o; var made = new JsonObject(); settings()["plugins"] = made; return made; } }
    private static string Check(string id) => Regex.IsMatch(id, Id) ? id : throw new InvalidOperationException("Unknown plugin.");
    private string FolderOf(string id) => (Known[Check(id)]?["dir"])?.GetValue<string>() ?? Path.Combine(Installed, id);

    private static (string Id, Manifest M) Read(string dir)
    {
        var file = Path.Combine(dir, "plugin.json");
        if (!File.Exists(file)) throw new InvalidOperationException("There's no plugin.json in there.");
        JsonObject o;
        try { o = JsonNode.Parse(File.ReadAllText(file), null, new JsonDocumentOptions { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true }) as JsonObject ?? throw new JsonException("It should be an object."); }
        catch (JsonException e) { throw new InvalidOperationException($"plugin.json has a mistake in it. {e.Message}"); }
        string S(string k, int most, string or = "") => o[k] is null ? or : o[k] is JsonValue v && v.TryGetValue<string>(out var s) ? (Regex.Replace(s, @"[\p{C}\s]+", " ").Trim() is var t && t.Length > most ? t[..most] : t) : throw new InvalidOperationException($"In plugin.json, {k} should be text.");
        string[] L(string k) => o[k] is null ? [] : o[k] is JsonArray a && a.All(x => x is JsonValue v && v.TryGetValue<string>(out _)) ? [.. a.Select(x => x!.GetValue<string>()).Distinct()] : throw new InvalidOperationException($"In plugin.json, {k} should be a list of text.");
        var id = S("id", 60);
        if (!Regex.IsMatch(id, Id)) throw new InvalidOperationException("In plugin.json, id should be small letters, numbers and dashes, such as my-plugin.");
        var can = L("can");
        if (can.FirstOrDefault(c => !Plugins.Can.Contains(c)) is { } odd) throw new InvalidOperationException($"In plugin.json, can has “{odd}” in it. It takes read and change.");
        var net = L("internet");
        if (net.FirstOrDefault(u => !Regex.IsMatch(u, @"^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$") && !Regex.IsMatch(u, @"^http://(localhost|127\.0\.0\.1):\d{1,5}$")) is { } bad) throw new InvalidOperationException($"In plugin.json, internet has “{bad}” in it. It takes addresses such as https://api.example.com, with nothing after them.");
        var main = S("main", 120, "main.js");
        if (!Regex.IsMatch(main, @"^[\w-][\w.-]*(/[\w-][\w.-]*)*\.m?js$")) throw new InvalidOperationException("In plugin.json, main should be a JavaScript file in the same folder.");
        return (id, new Manifest(S("name", 40) is { Length: > 0 } n ? n : id, S("version", 20), S("by", 60), S("about", 300), S("icon", 40), main, can, net));
    }

    public JsonArray List()
    {
        var ids = Known.Select(x => x.Key).ToHashSet();
        if (Directory.Exists(Installed)) ids.UnionWith(Directory.EnumerateDirectories(Installed).Select(d => Path.GetFileName(d)!));
        var all = new JsonArray();
        foreach (var id in ids.Where(x => Regex.IsMatch(x, Id)).Order())
        {
            var k = Known[id] as JsonObject;
            var o = new JsonObject { ["id"] = id, ["dev"] = k?["dir"] is not null, ["dir"] = FolderOf(id), ["on"] = k?["on"]?.GetValue<bool>() ?? false };
            try
            {
                var (real, m) = Read(FolderOf(id));
                if (real != id) throw new InvalidOperationException($"Its id is now “{real}”. Add the folder again.");
                if (!File.Exists(Path.Combine(FolderOf(id), m.Main))) throw new InvalidOperationException($"There's no {m.Main} in its folder.");
                foreach (var (key, v) in new[] { ("name", m.Name), ("version", m.Version), ("by", m.By), ("about", m.About), ("icon", m.Icon), ("asks", m.Asks) }) o[key] = v;
                o["can"] = new JsonArray([.. m.Can.Select(x => (JsonNode)x)]);
                o["internet"] = new JsonArray([.. m.Internet.Select(x => (JsonNode)x)]);
                o["yes"] = k?["yes"]?.GetValue<string>() == m.Asks;
            }
            catch (Exception e) when (e is InvalidOperationException or IOException or UnauthorizedAccessException) { o["name"] = id; o["problem"] = e.Message; o["yes"] = false; }
            all.Add(o);
            Watch(id, o["dev"]!.GetValue<bool>() && o["on"]!.GetValue<bool>());
        }
        return all;
    }

    // a folder is used where it is, so it can be worked on. A file is copied in
    public string Add(string path)
    {
        if (!Directory.Exists(path)) return Install(path);
        var (id, m) = Read(path = Path.GetFullPath(path));
        var was = Known[id] as JsonObject;
        Known[id] = new JsonObject { ["dir"] = path, ["on"] = false, ["yes"] = was?["yes"]?.DeepClone() };
        save();
        return id;
    }

    private string Install(string zip)
    {
        var part = Path.Combine(Bridge.DataDir, "PluginIn", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(part);
        try
        {
            using (var z = ZipFile.OpenRead(zip))
            {
                if (z.Entries.Count > 2000) throw new InvalidOperationException("That plugin has too many files in it.");
                long total = 0;
                var buf = new byte[81920];
                foreach (var e in z.Entries.Where(e => !e.FullName.EndsWith('/')))
                {
                    if (!Allowed(e.FullName)) continue;
                    var to = Bridge.Inside(part, e.FullName);
                    if (File.Exists(to)) continue;
                    Directory.CreateDirectory(Path.GetDirectoryName(to)!);
                    using var i = e.Open();
                    using var o = File.Create(to);
                    for (int n; (n = i.Read(buf)) > 0;) { if ((total += n) > MaxTotal) throw new InvalidOperationException("That plugin is too large."); o.Write(buf, 0, n); }
                }
            }
            var (id, _) = Read(part);
            var home = Path.Combine(Installed, id);
            if (Directory.Exists(home)) FileSystem.DeleteDirectory(home, UIOption.OnlyErrorDialogs, RecycleOption.SendToRecycleBin);
            Directory.CreateDirectory(Installed);
            Directory.Move(part, home);
            Known[id] = new JsonObject { ["on"] = false, ["yes"] = null };
            save();
            return id;
        }
        catch (InvalidDataException) { throw new InvalidOperationException("That file is damaged, or isn't a Webby plugin."); }
        finally { if (Directory.Exists(part)) Directory.Delete(part, true); }
    }

    // only what a sealed page can use. Nothing Windows would run
    private static bool Allowed(string rel) => rel.Length < 200 && rel.Split('/').All(p => Regex.IsMatch(p, @"^[\w@+-][\w.@+ -]*$") && !p.EndsWith('.') && !p.EndsWith(' ') && !Regex.IsMatch(p, @"^(con|prn|aux|nul|com\d|lpt\d)(\.|$)", RegexOptions.IgnoreCase))
        && (StaticServer.TypeOf(rel) != "application/octet-stream" || rel.EndsWith(".md", StringComparison.OrdinalIgnoreCase));

    // everything in the folder, as one file to give to someone
    public string Pack(string id, string to)
    {
        var dir = FolderOf(id);
        Read(dir);
        var part = to + ".part";
        try
        {
            File.Delete(part);
            using (var z = ZipFile.Open(part, ZipArchiveMode.Create))
                foreach (var f in Directory.EnumerateFiles(dir, "*", System.IO.SearchOption.AllDirectories))
                    if (Path.GetRelativePath(dir, f).Replace('\\', '/') is var rel && !rel.StartsWith("node_modules/") && Allowed(rel)) z.CreateEntryFromFile(f, rel);
            File.Move(part, to, true);
        }
        finally { File.Delete(part); }
        return to;
    }

    public string New(string name)
    {
        var id = Regex.Replace(name.ToLowerInvariant(), "[^a-z0-9]+", "-").Trim('-');
        if (id.Length > 36) id = id[..36].Trim('-');
        if (!Regex.IsMatch(id, Id)) id = "my-plugin";
        var root = Path.GetFullPath(Workshop);
        var made = id;
        for (var i = 2; Directory.Exists(Path.Combine(root, made)) || Known[made] is not null || Directory.Exists(Path.Combine(Installed, made)); i++) made = $"{id}-{i}";
        var dir = Directory.CreateDirectory(Path.Combine(root, made)).FullName;
        var from = Path.Combine(AppContext.BaseDirectory, "ui", "plugin");
        File.Copy(Path.Combine(from, "main.js"), Path.Combine(dir, "main.js"));
        File.Copy(Path.Combine(from, "plugins.md"), Path.Combine(dir, "GUIDE.md"));
        var o = new JsonObject { ["id"] = made, ["name"] = name, ["version"] = "1.0.0", ["by"] = "", ["about"] = "", ["icon"] = "puzzle", ["can"] = new JsonArray("read", "change"), ["internet"] = new JsonArray() };
        File.WriteAllText(Path.Combine(dir, "plugin.json"), o.ToJsonString(new JsonSerializerOptions { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }));
        return Add(dir);
    }

    // asks is what was on screen when they said yes, so a plugin can't change it in between
    public void Switch(string id, bool on, string? asks)
    {
        var (real, m) = Read(FolderOf(id));
        if (real != id) throw new InvalidOperationException("That plugin has changed. Add it again.");
        var k = Known[id] as JsonObject;
        if (k is null) Known[id] = k = [];
        if (on && k["yes"]?.GetValue<string>() != m.Asks) { if (asks != m.Asks) throw new InvalidOperationException("That plugin has just changed what it asks for. Have another look."); k["yes"] = asks; }
        k["on"] = on;
        save();
    }
    public void Off(string id) { if (Known[Check(id)] is JsonObject k) { k["on"] = false; save(); } }

    // one being made is only forgotten: its folder belongs to whoever is making it
    public void Remove(string id)
    {
        Check(id);
        Watch(id, false);
        var dev = Known[id]?["dir"] is not null;
        var home = Path.Combine(Installed, id);
        if (!dev && Directory.Exists(home)) FileSystem.DeleteDirectory(home, UIOption.OnlyErrorDialogs, RecycleOption.SendToRecycleBin);
        Known.Remove(id);
        save();
    }

    public JsonNode? Data(string id) { var f = Path.Combine(Kept, Check(id) + ".json"); try { return File.Exists(f) ? JsonNode.Parse(File.ReadAllText(f)) : null; } catch (JsonException) { return null; } }
    public void Keep(string id, string json)
    {
        if (json.Length > 2_000_000) throw new InvalidOperationException("That's more than a plugin can keep (2 MB).");
        Directory.CreateDirectory(Kept);
        var f = Path.Combine(Kept, Check(id) + ".json");
        File.WriteAllText(f + ".tmp", json);
        File.Move(f + ".tmp", f, true);
    }

    private void Watch(string id, bool on)
    {
        if (_watch.TryGetValue(id, out var old) && (!on || old.Path != FolderOf(id))) { old.Dispose(); _watch.Remove(id); }
        if (!on || _watch.ContainsKey(id)) return;
        try
        {
            var w = new FileSystemWatcher(FolderOf(id)) { IncludeSubdirectories = true, NotifyFilter = NotifyFilters.LastWrite | NotifyFilters.FileName };
            void Say(object? s, FileSystemEventArgs e) => tell(new JsonObject { ["event"] = "plugin", ["id"] = id });
            w.Changed += Say; w.Created += Say; w.Deleted += Say; w.Renamed += (s, e) => Say(s, e);
            w.EnableRaisingEvents = true;
            _watch[id] = w;
        }
        catch (Exception e) when (e is ArgumentException or IOException or UnauthorizedAccessException) { }
    }

    // what a frame at https://plugin…/<id>/ gets, with the rules it runs under
    public (Stream? Body, string Head) Serve(string path)
    {
        const string none = "Cache-Control: no-store\r\n";
        var m = Regex.Match(path, "^/([a-z0-9-]+)/(.*)$");
        if (!m.Success || !Regex.IsMatch(m.Groups[1].Value, Id) || Known[m.Groups[1].Value] is not JsonObject k || k["on"]?.GetValue<bool>() != true) return (null, none);
        try
        {
            var id = m.Groups[1].Value;
            var dir = FolderOf(id);
            var (real, man) = Read(dir);
            if (real != id || k["yes"]?.GetValue<string>() != man.Asks) return (null, none);
            var own = $"https://{Host}/{id}/";
            var net = string.Join(' ', man.Internet);
            var head = $"{none}Access-Control-Allow-Origin: *\r\nX-DNS-Prefetch-Control: off\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: sandbox allow-scripts allow-forms; default-src 'none'; script-src {own} 'unsafe-inline' 'wasm-unsafe-eval'; style-src {own} 'unsafe-inline'; img-src {own} data: blob: {net}; font-src {own} data:; media-src {own} data: blob: {net}; connect-src {own} data: blob: {net}; worker-src blob:; frame-src 'none'; form-action 'none'; base-uri 'none'; webrtc 'block'\r\n";
            var rel = m.Groups[2].Value;
            if (rel == "") return (new MemoryStream(Encoding.UTF8.GetBytes($"<!DOCTYPE html>\n<html lang=\"en\">\n<head><meta charset=\"utf-8\"><title>{System.Net.WebUtility.HtmlEncode(man.Name)}</title><link rel=\"stylesheet\" href=\"~webby.css\"><script src=\"~webby.js\"></script></head>\n<body><script type=\"module\" src=\"{man.Main}\"></script></body>\n</html>")), head + "Content-Type: text/html; charset=utf-8");
            var file = rel is "~webby.js" or "~webby.css" ? Path.Combine(AppContext.BaseDirectory, "ui", "plugin", rel[1..]) : Bridge.Inside(dir, rel);
            if (!File.Exists(file)) return (null, head);
            return (new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete), head + "Content-Type: " + StaticServer.TypeOf(file));
        }
        catch (Exception e) when (e is InvalidOperationException or IOException or UnauthorizedAccessException or ArgumentException) { return (null, none); }
    }

    public void Dispose() { foreach (var w in _watch.Values) w.Dispose(); _watch.Clear(); }
}
