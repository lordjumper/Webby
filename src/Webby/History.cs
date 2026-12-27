using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.VisualBasic.FileIO;

namespace Webby;

public sealed partial class History(string project)
{
    private const string Stamp = "yyyyMMdd-HHmmss-fff";
    private string Dir => Path.Combine(project, ".webby", "versions");
    private string NamesPath => Path.Combine(Dir, "names.json");

    [GeneratedRegex(@"^\d{8}-\d{6}-\d{3}$")] private static partial Regex Id();

    private JsonObject Names()
    {
        try { return JsonNode.Parse(File.ReadAllText(NamesPath)) as JsonObject ?? []; } catch (Exception e) when (e is IOException or System.Text.Json.JsonException) { return []; }
    }

    private List<(string Id, DateTime At, FileInfo File)> All() => !Directory.Exists(Dir) ? [] :
        [.. new DirectoryInfo(Dir).EnumerateFiles("*.gz").Select(f => (Id: Path.GetFileNameWithoutExtension(f.Name), File: f))
            .Where(x => Id().IsMatch(x.Id)).Select(x => (x.Id, DateTime.ParseExact(x.Id, Stamp, CultureInfo.InvariantCulture), x.File)).OrderByDescending(x => x.Item2)];

    public string Keep(string json, string? name)
    {
        Directory.CreateDirectory(Dir);
        foreach (var f in Directory.EnumerateFiles(Dir, "*.gz.tmp")) File.Delete(f); // a copy that was cut off
        var last = All().FirstOrDefault();
        string id;
        if (last.File is not null && Hash(Unpack(last.File.FullName)) == Hash(json)) id = last.Id;
        else
        {
            var at = DateTime.Now;
            while (File.Exists(PathOf(id = at.ToString(Stamp, CultureInfo.InvariantCulture)))) at = at.AddMilliseconds(1);
            using (var f = File.Create(PathOf(id) + ".tmp"))
            using (var z = new GZipStream(f, CompressionLevel.Optimal))
                z.Write(Encoding.UTF8.GetBytes(json));
            File.Move(PathOf(id) + ".tmp", PathOf(id));
        }
        if (name is not null) { var n = Names(); n[id] = name; WriteNames(n); }
        return id;
    }

    public object List()
    {
        var names = Names();
        return All().Select(v => new { id = v.Id, at = new DateTimeOffset(v.At).ToUnixTimeMilliseconds(), name = names[v.Id]?.GetValue<string>(), size = v.File.Length }).ToList();
    }

    public string Read(string id) => Unpack(PathOf(id));

    public void Rename(string id, string? name)
    {
        if (!File.Exists(PathOf(id))) return;
        var n = Names();
        if (string.IsNullOrWhiteSpace(name)) n.Remove(id); else n[id] = name.Trim();
        WriteNames(n);
    }

    private void WriteNames(JsonObject n)
    {
        File.WriteAllText(NamesPath + ".tmp", n.ToJsonString());
        File.Move(NamesPath + ".tmp", NamesPath, true);
    }

    private string PathOf(string id) => Id().IsMatch(id) ? Path.Combine(Dir, id + ".gz") : throw new InvalidOperationException("That version doesn't exist.");
    private static string Hash(string s) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(s)));

    private static string Unpack(string path)
    {
        if (!File.Exists(path)) throw new InvalidOperationException("That version doesn't exist.");
        using var z = new GZipStream(File.OpenRead(path), CompressionMode.Decompress);
        using var r = new StreamReader(z, Encoding.UTF8);
        return r.ReadToEnd();
    }

    public void Delete(IEnumerable<string> ids)
    {
        var n = Names();
        foreach (var id in ids)
        {
            var path = PathOf(id);
            if (File.Exists(path)) FileSystem.DeleteFile(path, UIOption.OnlyErrorDialogs, RecycleOption.SendToRecycleBin);
            if (n.Remove(id)) WriteNames(n);
        }
    }
}
