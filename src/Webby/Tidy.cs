using System.IO;

namespace Webby;

// clears what Webby made for itself and no longer needs. Projects, exports, the library, plugins and settings are never touched
public static class Tidy
{
    private static readonly string[] Temporary = ["Preview", "Phone", "Publish", "Import", "ImportBrowser", "VideoBrowser", "Video", "Packs", "PluginIn"];
    public const long CacheLimit = 50_000_000;
    private static FileStream? _open;
    private static string Mark => Path.Combine(Bridge.DataDir, "open.lock");

    public static void Start()
    {
        try { Directory.CreateDirectory(Bridge.DataDir); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return; }
        Sweep();
        // every open Webby holds this, so one that closes never clears what another is using
        for (var i = 0; i < 20 && _open is null; i++)
            try { _open = new FileStream(Mark, FileMode.OpenOrCreate, FileAccess.Read, FileShare.Read); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Thread.Sleep(50); }
    }

    public static void Finish() { _open?.Dispose(); _open = null; Sweep(); }

    private static void Sweep()
    {
        try
        {
            using var alone = new FileStream(Mark, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
            foreach (var name in Temporary) Remove(Path.Combine(Bridge.DataDir, name));
            var kept = Path.Combine(Bridge.DataDir, "WebView2", "EBWebView", "Default");
            string[] caches = [Path.Combine(kept, "Cache"), Path.Combine(kept, "Code Cache")];
            if (caches.Sum(Size) > CacheLimit) foreach (var c in caches) Remove(c);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    private static long Size(string dir) => Directory.Exists(dir) ? new DirectoryInfo(dir).EnumerateFiles("*", SearchOption.AllDirectories).Sum(f => f.Length) : 0;

    // anything still in use goes next time
    private static void Remove(string dir)
    {
        try { if (Directory.Exists(dir)) Directory.Delete(dir, true); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
}
