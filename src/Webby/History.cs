using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Webby;

public sealed partial class History(string project)
{
    private const string Stamp = "yyyyMMdd-HHmmss-fff";
    private static readonly TimeSpan Between = TimeSpan.FromMinutes(Environment.GetEnvironmentVariable("WEBBY_TEST") is null ? 10 : 0);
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

    public void BeforeSave(string current)
    {
        if (!File.Exists(current)) return;
        var last = All().FirstOrDefault();
        if (last.File is not null && DateTime.Now - last.At < Between) return;
        Keep(File.ReadAllText(current), null);
    }

    public string Keep(string json, string? name)
    {
        Directory.CreateDirectory(Dir);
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
        Prune();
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

    // all from the last day, daily for a month, then weekly; named ones are kept
    private void Prune()
    {
        var names = Names();
        var kept = new HashSet<string>();
        foreach (var v in All().Where(v => !names.ContainsKey(v.Id)))
        {
            var age = DateTime.Now - v.At;
            if (age < TimeSpan.FromDays(1)) continue;
            var slot = age < TimeSpan.FromDays(30) ? v.At.ToString("yyyyMMdd") : $"w{v.At.Year}-{ISOWeek.GetWeekOfYear(v.At)}";
            if (!kept.Add(slot)) v.File.Delete();
        }
    }
}
