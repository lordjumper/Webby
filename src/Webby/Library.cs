using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.VisualBasic.FileIO;

namespace Webby;

// saved components, shared by every project: Library/<id>/item.json next to a copy of each file it uses
public static class Library
{
    private static string Home => Path.Combine(Bridge.DataDir, "Library");
    private static string Folder(string id) => Regex.IsMatch(id, "^[0-9a-f]{32}$") ? Path.Combine(Home, id) : throw new InvalidOperationException("Unknown component.");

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
        var id = Guid.NewGuid().ToString("N");
        var dir = Folder(id);
        Directory.CreateDirectory(dir);
        try
        {
            var kept = new JsonArray();
            foreach (var f in files.Distinct())
            {
                if (find(f) is not { } from) continue;
                var to = Bridge.Inside(Path.Combine(dir, "assets"), Path.Combine(dir, f));
                Directory.CreateDirectory(Path.GetDirectoryName(to)!);
                File.Copy(from, to, true);
                kept.Add(f);
            }
            item["name"] = name;
            item["at"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            item["files"] = kept;
            File.WriteAllText(Path.Combine(dir, "item.json"), item.ToJsonString());
        }
        catch { Directory.Delete(dir, true); throw; }
        return List();
    }

    // copies the files into the project; a different file with the same name sends them all to a folder of their own
    public static JsonObject Use(string id, string project)
    {
        var dir = Folder(id);
        var files = (JsonNode.Parse(File.ReadAllText(Path.Combine(dir, "item.json")))?["files"] as JsonArray ?? []).Select(x => x!.GetValue<string>()).ToList();
        var root = Path.Combine(project, "assets");
        string From(string f) => Bridge.Inside(Path.Combine(dir, "assets"), Path.Combine(dir, f));
        string To(string f) => Bridge.Inside(root, Path.Combine(project, f));
        var clash = files.Any(f => File.Exists(To(f)) && !Same(From(f), To(f)));
        var map = new JsonObject();
        foreach (var f in files)
        {
            var parts = f.Split('/', 3);
            var name = clash && parts.Length == 3 ? $"{parts[0]}/{parts[1]}/{id[..8]}/{parts[2]}" : f;
            if (!File.Exists(From(f))) continue;
            Directory.CreateDirectory(Path.GetDirectoryName(To(name))!);
            if (!File.Exists(To(name))) File.Copy(From(f), To(name));
            if (name != f) map[f] = name;
        }
        return map;
    }

    private static bool Same(string a, string b) => new FileInfo(a) is var x && new FileInfo(b) is var y && x.Exists && x.Length == y.Length && File.ReadAllBytes(a).AsSpan().SequenceEqual(File.ReadAllBytes(b));

    public static JsonArray Rename(string id, string name)
    {
        var file = Path.Combine(Folder(id), "item.json");
        var o = JsonNode.Parse(File.ReadAllText(file))!.AsObject();
        o["name"] = name;
        File.WriteAllText(file, o.ToJsonString());
        return List();
    }

    public static JsonArray Remove(string id)
    {
        FileSystem.DeleteDirectory(Folder(id), UIOption.OnlyErrorDialogs, RecycleOption.SendToRecycleBin);
        return List();
    }
}
