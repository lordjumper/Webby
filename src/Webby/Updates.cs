using System.IO;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Text.Json.Nodes;

namespace Webby;

// looks for a newer version on GitHub. It never downloads or runs anything: the button opens the download page
public static class Updates
{
    private const string Project = "lordjumper/Webby";
    public const string Page = $"https://github.com/{Project}/releases/latest";
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(20), MaxResponseContentBufferSize = 1 << 20 };

    public sealed record News(string Version, string[] Notes);

    private static string? Feed => Quiet.Testing ? Environment.GetEnvironmentVariable("WEBBY_UPDATE_FEED") : $"https://api.github.com/repos/{Project}/releases/latest";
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
        var notes = (o["body"]?.GetValue<string>() ?? "").Split('\n').Select(l => l.Trim()).Where(l => l.StartsWith("- ") || l.StartsWith("* ")).Select(l => l[2..].Trim()).Where(l => l != "").Take(12);
        return new News(Clean(found).ToString(), [.. notes.Select(l => l.Length > 200 ? l[..200] + "…" : l)]);
    }
}
