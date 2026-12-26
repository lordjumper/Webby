using System.IO;
using System.Text.Json.Nodes;

namespace Webby;

// where things go: Documents\Webby, with Projects, Plugins and Exports inside.
// before 1.5.0 there were separate "Webby Projects" and "Webby Exports" folders. They keep working until the person says to move them
public static class Folders
{
    private static string? Set(string name) => Environment.GetEnvironmentVariable(name) is { Length: > 0 } d ? Path.GetFullPath(d) : null;
    // a test copy never looks in the real Documents
    private static string Documents => Set("WEBBY_DOCS_DIR") ?? (Quiet.Testing ? Path.Combine(Bridge.DataDir, "Documents") : null) ?? Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
    private static string? Test => Set("WEBBY_PROJECTS_DIR");

    public static string Home => Test is { } t ? Path.GetDirectoryName(t)! : Path.Combine(Documents, "Webby");
    public static string Projects => Test ?? Pick("Projects");
    public static string Exports => Pick("Exports");
    public static string Plugins => Path.Combine(Home, "Plugins");

    private static string Old(string kind) => Path.Combine(Documents, $"Webby {kind}");
    private static string New(string kind) => Path.Combine(Home, kind);
    private static bool InUse(string kind) => Test is null && Directory.Exists(Old(kind)) && Directory.EnumerateFileSystemEntries(Old(kind)).Any();
    private static string Pick(string kind) => InUse(kind) && !Directory.Exists(New(kind)) ? Old(kind) : New(kind);

    public static bool HasOld { get { try { return InUse("Projects") || InUse("Exports"); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; } } }
    // both, so nothing left behind drops off the start screen
    public static IEnumerable<string> ProjectFolders => new[] { Projects }.Concat(Test is null ? [Old("Projects")] : []).Distinct(StringComparer.OrdinalIgnoreCase).Where(Directory.Exists);

    // one thing at a time, so something that's open elsewhere stays put and the rest still moves. Never writes over anything
    public static (int Moved, List<string> Left) Move(JsonObject settings)
    {
        var went = new List<(string From, string To)>(); var left = new List<string>();
        foreach (var kind in new[] { "Projects", "Exports" })
        {
            if (!InUse(kind)) continue;
            string from = Old(kind), to = New(kind);
            Directory.CreateDirectory(to);
            foreach (var item in Directory.GetFileSystemEntries(from))
            {
                var name = Path.GetFileName(item); var target = Path.Combine(to, name);
                if (name.Equals("desktop.ini", StringComparison.OrdinalIgnoreCase)) continue;
                if (Path.Exists(target)) { left.Add(name); continue; }
                try { Directory.Move(item, target); went.Add((item, target)); }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { left.Add(name); }
            }
            went.Add((from, to)); // last, so what stayed behind is told apart from the folder itself
            try { if (!Directory.EnumerateFileSystemEntries(from).Any()) Directory.Delete(from); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }
        Repoint(settings, went);
        return (went.Count(w => Path.GetFileName(w.From) is not ("Webby Projects" or "Webby Exports")), left);
    }

    // recent projects, open tabs, the export folder and the sites you publish to are all remembered by where they are
    private static void Repoint(JsonNode? node, List<(string From, string To)> went)
    {
        string? Now(string s)
        {
            foreach (var (from, to) in went)
            {
                if (s.Equals(from, StringComparison.OrdinalIgnoreCase)) return Like(s, to);
                if (Path.GetFileName(from) is not ("Webby Projects" or "Webby Exports") && s.StartsWith(from + "\\", StringComparison.OrdinalIgnoreCase)) return Like(s, to + s[from.Length..]);
            }
            return null;
        }
        // some are kept in small letters
        static string Like(string was, string now) => was == was.ToLowerInvariant() ? now.ToLowerInvariant() : now;
        if (node is JsonObject o)
            foreach (var (key, value) in o.ToList())
            {
                if (value is JsonValue v && v.TryGetValue<string>(out var s)) { if (Now(s) is { } n) o[key] = n; }
                else Repoint(value, went);
                if (Now(key) is { } k) { var held = o[key]; o.Remove(key); o[k] = held; }
            }
        else if (node is JsonArray a)
            for (var i = 0; i < a.Count; i++)
                if (a[i] is JsonValue v && v.TryGetValue<string>(out var s)) { if (Now(s) is { } n) a[i] = n; }
                else Repoint(a[i], went);
    }
}
