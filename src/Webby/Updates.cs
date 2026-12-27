using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Webby;

// looks for a newer version on GitHub, and gets its setup file when asked.
// A file only runs if it came from Webby's own releases and matches the size and checksum GitHub lists for it
public static class Updates
{
    private const string Project = "lordjumper/Webby";
    private const long Largest = 400L << 20;
    public const string Page = $"https://github.com/{Project}/releases/latest";
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(20), MaxResponseContentBufferSize = 1 << 20 };
    private static readonly HttpClient Files = new() { Timeout = Timeout.InfiniteTimeSpan };

    // Ready says whether Webby can install it by itself
    public sealed record News(string Version, string[] Notes, bool Ready);
    private sealed record Setup(string Version, string Url, long Size, string Sum);

    private static Setup? _offered, _got;
    private static CancellationTokenSource? _getting;

    private static string? Feed => Quiet.Testing ? Environment.GetEnvironmentVariable("WEBBY_UPDATE_FEED") : $"https://api.github.com/repos/{Project}/releases/latest";
    private static string From => Quiet.Testing ? new Uri(new Uri(Feed!), "/files/").ToString() : $"https://github.com/{Project}/releases/download/";
    private static string Folder => Path.Combine(Bridge.DataDir, "Update");
    private static string FileOf(Setup s) => Path.Combine(Folder, $"WebbySetup-{s.Version}.exe");
    // a copy that was never installed, such as one built from the source, has nothing to update
    private static bool Installed => File.Exists(Path.Combine(AppContext.BaseDirectory, "unins000.exe")) || (Quiet.Testing && Environment.GetEnvironmentVariable("WEBBY_UPDATE_ANY") is not null);
    public static Version Current => Clean(Assembly.GetExecutingAssembly().GetName().Version!);
    private static Version Clean(Version v) => new(v.Major, v.Minor, Math.Max(0, v.Build));

    public static async Task<News?> CheckAsync()
    {
        if (Feed is not { } feed) return null;
        using var ask = new HttpRequestMessage(HttpMethod.Get, feed);
        ask.Headers.UserAgent.ParseAdd("Webby");
        using var res = await Http.SendAsync(ask);
        // nothing has been released yet
        if (res.StatusCode == HttpStatusCode.NotFound) return null;
        res.EnsureSuccessStatusCode();
        var o = JsonNode.Parse(await res.Content.ReadAsStringAsync());
        if (!Version.TryParse(o?["tag_name"]?.GetValue<string>().TrimStart('v', 'V'), out var found) || Clean(found) <= Current) return null;
        var version = Clean(found).ToString();
        _offered = Find(o["assets"] as JsonArray, version);
        var notes = (o["body"]?.GetValue<string>() ?? "").Split('\n').Select(l => l.Trim()).Where(l => l.StartsWith("- ") || l.StartsWith("* ")).Select(l => l[2..].Trim()).Where(l => l != "").Take(20);
        return new News(version, [.. notes.Select(l => l.Length > 400 ? l[..400] + "…" : l)], _offered is not null && Installed);
    }

    private static Setup? Find(JsonArray? files, string version)
    {
        foreach (var f in files ?? [])
        {
            if (f?["name"]?.GetValue<string>() != "WebbySetup.exe") continue;
            var url = f["browser_download_url"]?.GetValue<string>() ?? "";
            var size = f["size"]?.GetValue<long>() ?? 0;
            var sum = f["digest"]?.GetValue<string>() ?? "";
            if (url.StartsWith(From, StringComparison.Ordinal) && !url.Contains("..") && size is > 0 and < Largest && Regex.IsMatch(sum, "^sha256:[0-9a-f]{64}$")) return new Setup(version, url, size, sum[7..]);
        }
        return null;
    }

    public static async Task GetAsync(Action<double> progress)
    {
        var s = _offered is { } o && Installed ? o : throw new InvalidOperationException("There’s no update to download.");
        if (_getting is not null) throw new InvalidOperationException("The update is already downloading.");
        using var stop = _getting = new CancellationTokenSource();
        try
        {
            _got = null;
            Clear();
            Directory.CreateDirectory(Folder);
            // give up if nothing arrives for a while
            stop.CancelAfter(TimeSpan.FromSeconds(30));
            using var ask = new HttpRequestMessage(HttpMethod.Get, s.Url);
            ask.Headers.UserAgent.ParseAdd("Webby");
            using var res = await Files.SendAsync(ask, HttpCompletionOption.ResponseHeadersRead, stop.Token);
            res.EnsureSuccessStatusCode();
            await using (var from = await res.Content.ReadAsStreamAsync(stop.Token))
            await using (var to = new FileStream(FileOf(s), FileMode.Create, FileAccess.Write, FileShare.None))
            {
                var buf = new byte[1 << 17];
                long done = 0;
                var said = -1;
                for (int n; (n = await from.ReadAsync(buf, stop.Token)) > 0;)
                {
                    stop.CancelAfter(TimeSpan.FromSeconds(30));
                    if ((done += n) > s.Size) throw new InvalidDataException();
                    await to.WriteAsync(buf.AsMemory(0, n), stop.Token);
                    if ((int)(done * 100 / s.Size) is var now && now != said) progress((said = now) / 100.0);
                }
            }
            await using (var check = File.OpenRead(FileOf(s))) if (!await SameAsync(check, s)) throw new InvalidDataException();
            _got = s;
        }
        catch (Exception e)
        {
            Clear();
            throw new InvalidOperationException(e switch
            {
                InvalidDataException => "The download didn’t match the one on GitHub, so Webby deleted it. Try again, or get it from GitHub.",
                OperationCanceledException => "The download stopped.",
                IOException or UnauthorizedAccessException => "Couldn’t save the update. Check there’s space on your PC.",
                _ => "Couldn’t download the update. Check your internet and try again.",
            });
        }
        finally { _getting = null; }
    }

    public static void Stop() { try { _getting?.Cancel(); } catch (ObjectDisposedException) { } }

    // checks the file once more, and keeps it locked against changes until it has started
    public static async Task InstallAsync()
    {
        var s = _got ?? throw new InvalidOperationException("Download the update first.");
        await using var held = new FileStream(FileOf(s), FileMode.Open, FileAccess.Read, FileShare.Read);
        if (!await SameAsync(held, s)) { _got = null; throw new InvalidOperationException("The download has changed since it was checked, so Webby won’t run it. Download it again."); }
        var run = new ProcessStartInfo(FileOf(s)) { UseShellExecute = false, WorkingDirectory = Folder };
        foreach (var a in new[] { Quiet.Testing ? "/VERYSILENT" : "/SILENT", "/SUPPRESSMSGBOXES", "/NORESTART", $"/UPDATE={Environment.ProcessId}" }) run.ArgumentList.Add(a);
        using var started = Process.Start(run) ?? throw new InvalidOperationException("Couldn’t start the setup.");
    }

    private static async Task<bool> SameAsync(Stream file, Setup s)
    {
        if (file.Length != s.Size) return false;
        return CryptographicOperations.FixedTimeEquals(await SHA256.HashDataAsync(file), Convert.FromHexString(s.Sum));
    }

    // setup files from earlier updates aren't needed, but one waiting to be installed is
    public static void Leftovers() { if (_getting is null && _got is null) Clear(); }

    private static void Clear()
    {
        try { if (Directory.Exists(Folder)) foreach (var f in Directory.EnumerateFiles(Folder, "WebbySetup-*.exe")) File.Delete(f); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
}
