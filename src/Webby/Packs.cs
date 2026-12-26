using System.IO;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.VisualBasic.FileIO;

namespace Webby;

// part of a library in one file, to give to someone else. It's a zip: pack.json says what it is, and items/<n> holds what a library folder does.
// Packs come from strangers, so nothing in one is trusted: it is unpacked away from the library, checked, and only moved in once the person agrees
public static class Packs
{
    public const string Ending = ".webbypack";
    private const int MaxItems = 500, MaxFiles = 5000;
    private const long MaxTotal = 400_000_000, MaxText = 40_000_000;
    // what a 3D model may bring along
    private static readonly HashSet<string> Beside = new(StringComparer.OrdinalIgnoreCase) { ".mtl", ".bin", ".tga", ".bmp" };
    private static string Home => Path.Combine(Bridge.DataDir, "Packs");

    public static bool Is(string path) => path.EndsWith(Ending, StringComparison.OrdinalIgnoreCase);

    public static void Make(string to, List<string> ids, string name, string by, string about)
    {
        if (ids.Count is 0 or > MaxItems) throw new InvalidOperationException($"Choose between 1 and {MaxItems} things.");
        var part = to + ".part";
        try
        {
            File.Delete(part);
            using (var z = ZipFile.Open(part, ZipArchiveMode.Create))
            {
                void Text(string path, string text) { using var w = new StreamWriter(z.CreateEntry(path).Open(), new UTF8Encoding(false)); w.Write(text); }
                Text("pack.json", new JsonObject { ["format"] = 1, ["name"] = Short(name, 60), ["by"] = Short(by, 60), ["about"] = Short(about, 400), ["count"] = ids.Count }.ToJsonString());
                for (var n = 0; n < ids.Count; n++)
                {
                    var dir = Library.Folder(ids[n]);
                    var item = JsonNode.Parse(File.ReadAllText(Path.Combine(dir, "item.json")))!.AsObject();
                    foreach (var k in new[] { "at", "group", "id" }) item.Remove(k);
                    Text($"items/{n}/item.json", item.ToJsonString());
                    foreach (var f in Directory.EnumerateFiles(dir, "*", System.IO.SearchOption.AllDirectories))
                        if (Path.GetRelativePath(dir, f).Replace('\\', '/') is var rel && rel != "item.json" && Allowed(rel)) z.CreateEntryFromFile(f, $"items/{n}/{rel}");
                }
            }
            File.Move(part, to, true);
        }
        finally { File.Delete(part); }
    }

    public static JsonObject Open(string path)
    {
        Cancel();
        var token = Guid.NewGuid().ToString("N");
        var dir = Directory.CreateDirectory(Path.Combine(Home, token)).FullName;
        try
        {
            var skipped = Unpack(path, dir);
            var about = Read(Path.Combine(dir, "pack.json")) ?? throw new InvalidOperationException("That file isn't a Webby pack.");
            if (Number(about["format"]) is not 1) throw new InvalidOperationException("That pack was made with a newer Webby. Update Webby to install it.");
            var items = new JsonArray();
            foreach (var at in Directory.Exists(Path.Combine(dir, "items")) ? Directory.EnumerateDirectories(Path.Combine(dir, "items")).OrderBy(d => int.Parse(Path.GetFileName(d))) : Enumerable.Empty<string>())
            {
                if (Read(Path.Combine(at, "item.json")) is not { } o) { skipped++; continue; }
                var kind = Words(o["kind"], 20);
                var whole = Path.Combine(at, "project.json");
                if (kind is not ("" or "step" or "starter") || (kind == "starter") != File.Exists(whole)) { skipped++; continue; }
                // only what Webby knows about, and the files that are really there
                var item = new JsonObject { ["name"] = Words(o["name"], 80) is { Length: > 0 } n ? n : "Untitled", ["files"] = new JsonArray([.. FilesIn(at).Select(f => (JsonNode)f)]) };
                if (kind != "") item["kind"] = kind;
                foreach (var k in kind switch { "step" => new[] { "step", "more" }, "starter" => ["look"], _ => ["node", "css", "fonts"] }) if (o[k] is { } v) item[k] = v.DeepClone();
                File.WriteAllText(Path.Combine(at, "item.json"), item.ToJsonString());
                item["at"] = int.Parse(Path.GetFileName(at));
                if (kind == "starter") item["project"] = File.ReadAllText(whole);
                items.Add(item);
            }
            if (items.Count == 0) throw new InvalidOperationException("There's nothing in that pack that Webby can use.");
            return new JsonObject { ["token"] = token, ["name"] = Words(about["name"], 60) is { Length: > 0 } t ? t : "Pack", ["by"] = Words(about["by"], 60), ["about"] = Words(about["about"], 400), ["items"] = items, ["skipped"] = skipped };
        }
        catch (Exception e)
        {
            Cancel();
            if (e is InvalidOperationException) throw;
            if (e is InvalidDataException or JsonException or ArgumentException or NotSupportedException) throw new InvalidOperationException("That pack is damaged, or isn't a Webby pack.");
            throw;
        }
    }

    // the old ones only go to the Recycle Bin once the new ones are in
    public static JsonArray Install(string token, IEnumerable<int> keep, string group, IEnumerable<string> replace)
    {
        if (!Regex.IsMatch(token, "^[0-9a-f]{32}$") || !Directory.Exists(Path.Combine(Home, token))) throw new InvalidOperationException("Open the pack again first.");
        var old = replace.Select(Library.Folder).ToList();
        var at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        var moved = new List<string>();
        try
        {
            foreach (var n in keep.Distinct())
            {
                var from = Path.Combine(Home, token, "items", n.ToString());
                var item = Read(Path.Combine(from, "item.json")) ?? throw new InvalidOperationException("Open the pack again first.");
                item["group"] = Short(group, 60);
                item["at"] = at--;
                File.WriteAllText(Path.Combine(from, "item.json"), item.ToJsonString());
                var to = Library.Folder(Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(Path.GetDirectoryName(to)!);
                Directory.Move(from, to);
                moved.Add(to);
            }
        }
        catch { foreach (var d in moved) Directory.Delete(d, true); throw; }
        foreach (var d in old.Where(Directory.Exists)) FileSystem.DeleteDirectory(d, UIOption.OnlyErrorDialogs, RecycleOption.SendToRecycleBin);
        Cancel();
        return Library.List();
    }

    public static void Cancel()
    {
        try { if (Directory.Exists(Home)) Directory.Delete(Home, true); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    private static int Unpack(string path, string dir)
    {
        using var z = ZipFile.OpenRead(path);
        if (z.Entries.Count > MaxFiles) throw new InvalidOperationException("That pack has too many files in it.");
        var buf = new byte[81920];
        long total = 0;
        var skipped = 0;
        foreach (var e in z.Entries.Where(e => !e.FullName.EndsWith('/')))
        {
            var m = Regex.Match(e.FullName, @"^items/(0|[1-9]\d{0,2})/(.+)$", RegexOptions.Singleline);
            if (e.FullName != "pack.json" && !(m.Success && int.Parse(m.Groups[1].Value) < MaxItems && Allowed(m.Groups[2].Value))) { skipped++; continue; }
            var to = Bridge.Inside(dir, e.FullName);
            if (File.Exists(to)) { skipped++; continue; }
            Directory.CreateDirectory(Path.GetDirectoryName(to)!);
            using var i = e.Open();
            using var o = new FileStream(to, FileMode.CreateNew);
            var most = to.EndsWith("item.json") || to.EndsWith("project.json") || to.EndsWith("pack.json") ? MaxText : MaxTotal;
            // zip headers can lie about size
            for (int n; (n = i.Read(buf)) > 0;) { if ((total += n) > MaxTotal || o.Length + n > most) throw new InvalidOperationException("That pack is too large."); o.Write(buf, 0, n); }
        }
        return skipped;
    }

    // plain names only, and only the kinds of file a project holds. So no programs, shortcuts or scripts for Windows
    private static bool Allowed(string rel)
    {
        if (rel is "item.json" or "project.json") return true;
        var parts = rel.Split('/');
        if (rel.Length > 180 || parts.Length < 3 || parts.Any(p => p.Trim(' ', '.') != p || p == "" || p.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || p.Contains('\\') || Regex.IsMatch(p, @"^(con|prn|aux|nul|com\d|lpt\d)(\.|$)", RegexOptions.IgnoreCase))) return false;
        // a copied page: its own file for the frame, the pictures and shapes swapped into it, and the rest as it was copied
        if (parts[0] == "live") return Regex.IsMatch(parts[1], @"^[\w-][\w.-]{0,90}$") && string.Join('/', parts.Skip(2)) is var inside && (inside == "webby-live.js" || Bridge.LiveSafe(inside) || (parts[2] == "own" && Bridge.LiveSafe("s" + inside[3..])));
        return parts[0] == "assets" && (Bridge.KindOf(rel) is not null || (parts[1] == "models" && Beside.Contains(Path.GetExtension(rel))));
    }

    private static IEnumerable<string> FilesIn(string dir)
    {
        var assets = Path.Combine(dir, "assets");
        var live = Path.Combine(dir, "live");
        return (Directory.Exists(assets) ? Directory.EnumerateFiles(assets, "*", System.IO.SearchOption.AllDirectories) : []).Concat(Directory.Exists(live) ? Directory.EnumerateDirectories(live) : [])
            .Select(f => Path.GetRelativePath(dir, f).Replace('\\', '/'));
    }

    private static JsonObject? Read(string file)
    {
        try { return File.Exists(file) ? JsonNode.Parse(File.ReadAllText(file)) as JsonObject : null; }
        catch (JsonException) { return null; }
    }

    private static int? Number(JsonNode? n) => n is JsonValue v && v.TryGetValue<int>(out var i) ? i : null;
    private static string Words(JsonNode? n, int most) => n is JsonValue v && v.TryGetValue<string>(out var s) ? Short(s, most) : "";
    private static string Short(string s, int most) => Regex.Replace(s, @"[\p{C}\s]+", " ").Trim() is var t && t.Length > most ? t[..most] : t;
}
