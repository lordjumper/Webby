using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.VisualBasic.FileIO;

namespace Webby;

// what someone saves to use again, in every project: Library/<id>/item.json next to a copy of each file it uses.
// kind is empty for a component, step for a Logic step, or starter for a whole project, which sits in project.json
public static class Library
{
    private static string Home => Path.Combine(Bridge.DataDir, "Library");
    public static string Folder(string id) => Regex.IsMatch(id, "^[0-9a-f]{32}$") ? Path.Combine(Home, id) : throw new InvalidOperationException("Unknown component.");

    public static JsonArray List()
    {
        var all = new List<JsonObject>();
        if (Directory.Exists(Home))
            foreach (var dir in Directory.EnumerateDirectories(Home))
                try { if (Regex.IsMatch(Path.GetFileName(dir), "^[0-9a-f]{32}$") && JsonNode.Parse(File.ReadAllText(Path.Combine(dir, "item.json"))) is JsonObject o) { o["id"] = Path.GetFileName(dir); all.Add(o); } }
                catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { }
        return new JsonArray([.. all.OrderByDescending(o => o["at"]?.GetValue<long>() ?? 0)]);
    }

    public static JsonArray Save(string name, JsonObject item, IEnumerable<string> files, Func<string, string?> find)
    {
        Write(name, item, files, find);
        return List();
    }

    // new ones are written before the old ones they replace go to the Recycle Bin
    public static JsonArray SaveMany(JsonArray items, IEnumerable<string> replace, Func<string, string?> find)
    {
        var old = replace.Select(Folder).ToList();
        foreach (var x in items) Write(x!["name"]!.GetValue<string>(), x["item"]!.DeepClone().AsObject(), x["files"]!.AsArray().Select(f => f!.GetValue<string>()), find);
        foreach (var dir in old.Where(Directory.Exists)) FileSystem.DeleteDirectory(dir, UIOption.OnlyErrorDialogs, RecycleOption.SendToRecycleBin);
        return List();
    }

    private static void Write(string name, JsonObject item, IEnumerable<string> files, Func<string, string?> find)
    {
        var id = Guid.NewGuid().ToString("N");
        var dir = Folder(id);
        Directory.CreateDirectory(dir);
        try
        {
            var kept = new JsonArray();
            foreach (var f in files.Distinct())
            {
                if (f.StartsWith("live/")) { if (find(f + "/webby-live.js") is { } mark) { CopyFolder(Path.GetDirectoryName(mark)!, Bridge.Inside(Path.Combine(dir, "live"), Path.Combine(dir, f))); kept.Add(f); } continue; }
                if (find(f) is not { } from) continue;
                var to = Bridge.Inside(Path.Combine(dir, "assets"), Path.Combine(dir, f));
                Directory.CreateDirectory(Path.GetDirectoryName(to)!);
                File.Copy(from, to, true);
                kept.Add(f);
            }
            if (item["project"] is JsonValue whole) { item.Remove("project"); File.WriteAllText(Path.Combine(dir, "project.json"), whole.GetValue<string>()); }
            item["name"] = name;
            item["at"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            item["files"] = kept;
            File.WriteAllText(Path.Combine(dir, "item.json"), item.ToJsonString());
        }
        catch { Directory.Delete(dir, true); throw; }
    }

    public static void CopyFolder(string from, string to)
    {
        foreach (var f in Directory.EnumerateFiles(from, "*", System.IO.SearchOption.AllDirectories))
        {
            var d = Path.Combine(to, Path.GetRelativePath(from, f));
            Directory.CreateDirectory(Path.GetDirectoryName(d)!);
            File.Copy(f, d, true);
        }
    }

    public static string Starter(string id) => File.ReadAllText(Path.Combine(Folder(id), "project.json"));

    public static JsonObject Use(string id, string project)
    {
        var dir = Folder(id);
        return Bring((JsonNode.Parse(File.ReadAllText(Path.Combine(dir, "item.json")))?["files"] as JsonArray ?? []).Select(x => x!.GetValue<string>()), dir, project, id[..8]);
    }

    // copies the files into the project; a different file with the same name sends them all to a folder of their own
    public static JsonObject Bring(IEnumerable<string> list, string dir, string project, string from)
    {
        var map = new JsonObject();
        var all = list.ToList();
        foreach (var f in all.Where(x => x.StartsWith("live/")))
        {
            var src = Bridge.Inside(Path.Combine(dir, "live"), Path.Combine(dir, f));
            if (!Directory.Exists(src)) continue;
            var name = f;
            for (var i = 2; Directory.Exists(Bridge.Inside(Path.Combine(project, "live"), Path.Combine(project, name))); i++) name = $"{f}-{i}";
            CopyFolder(src, Path.Combine(project, name));
            if (name != f) map[f] = name;
        }
        var files = all.Where(x => !x.StartsWith("live/")).ToList();
        var folder = Regex.Replace(from.ToLowerInvariant(), "[^a-z0-9]+", "-").Trim('-') is { Length: > 0 } f0 ? f0 : "copied";
        var root = Path.Combine(project, "assets");
        string From(string f) => Bridge.Inside(Path.Combine(dir, "assets"), Path.Combine(dir, f));
        string To(string f) => Bridge.Inside(root, Path.Combine(project, f));
        var clash = files.Any(f => File.Exists(To(f)) && !Same(From(f), To(f)));
        string Moved(string f, string to) => f.Split('/', 3) is { Length: 3 } p ? $"{p[0]}/{p[1]}/{to}/{p[2]}" : f;
        var spare = folder;
        for (var n = 2; clash && n < 100 && files.Any(f => File.Exists(To(Moved(f, spare))) && !Same(From(f), To(Moved(f, spare)))); n++) spare = $"{folder}-{n}";
        foreach (var f in files)
        {
            var name = clash ? Moved(f, spare) : f;
            if (!File.Exists(From(f))) continue;
            Directory.CreateDirectory(Path.GetDirectoryName(To(name))!);
            if (!File.Exists(To(name))) File.Copy(From(f), To(name));
            if (name != f) map[f] = name;
        }
        return map;
    }

    private static bool Same(string a, string b) => new FileInfo(a) is var x && new FileInfo(b) is var y && x.Exists && x.Length == y.Length && File.ReadAllBytes(a).AsSpan().SequenceEqual(File.ReadAllBytes(b));

    public static JsonArray Rename(string id, string name) { Change(id, "name", name); return List(); }

    public static JsonArray Move(IEnumerable<string> ids, string group)
    {
        foreach (var id in ids.ToList()) Change(id, "group", group);
        return List();
    }

    private static void Change(string id, string key, string value)
    {
        var file = Path.Combine(Folder(id), "item.json");
        var o = JsonNode.Parse(File.ReadAllText(file))!.AsObject();
        o[key] = value;
        File.WriteAllText(file, o.ToJsonString());
    }

    public static JsonArray RemoveMany(IEnumerable<string> ids)
    {
        foreach (var dir in ids.Select(Folder).ToList()) if (Directory.Exists(dir)) FileSystem.DeleteDirectory(dir, UIOption.OnlyErrorDialogs, RecycleOption.SendToRecycleBin);
        return List();
    }

    public static JsonArray Remove(string id)
    {
        FileSystem.DeleteDirectory(Folder(id), UIOption.OnlyErrorDialogs, RecycleOption.SendToRecycleBin);
        return List();
    }
}
