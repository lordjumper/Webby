using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Webby;

public sealed class Publisher(Action<string, double> progress)
{
    // test override, loopback only
    private static readonly string? Stand = Environment.GetEnvironmentVariable("WEBBY_TEST") is not null
        && Uri.TryCreate(Environment.GetEnvironmentVariable("WEBBY_TEST_API"), UriKind.Absolute, out var u) && u.IsLoopback ? u.GetLeftPart(UriPartial.Authority) : null;
    private static string Base(string host) => Stand is not null ? $"{Stand}/{host}" : host switch { "vercel" => "https://api.vercel.com", "netlify" => "https://api.netlify.com/api/v1", _ => "https://api.figma.com" };

    // no redirects, the token must not reach another host
    private static readonly HttpClient Http = new(new SocketsHttpHandler { AllowAutoRedirect = false, UseCookies = false }) { Timeout = TimeSpan.FromMinutes(5) };

    private sealed class ApiError(HttpStatusCode status, string message) : InvalidOperationException(message) { public HttpStatusCode Status => status; }

    private static async Task<JsonNode?> AskAsync(string host, HttpMethod method, string path, HttpContent? body = null, long cap = 20_000_000)
    {
        using var q = new HttpRequestMessage(method, Base(host) + path) { Content = body };
        var token = Keys.Get(host);
        if (host == "figma") q.Headers.TryAddWithoutValidation("X-Figma-Token", token); else q.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        q.Headers.TryAddWithoutValidation("User-Agent", "Webby");
        var name = Keys.Services[host].Name;
        HttpResponseMessage r;
        try { r = await Http.SendAsync(q, HttpCompletionOption.ResponseHeadersRead); }
        catch (HttpRequestException) { throw new InvalidOperationException($"Couldn't reach {name}. Check your internet connection."); }
        catch (TaskCanceledException) { throw new InvalidOperationException($"{name} took too long to answer."); }
        using (r)
        {
            await using var s = await r.Content.ReadAsStreamAsync();
            using var m = new MemoryStream();
            var buf = new byte[81920];
            for (int n; (n = await s.ReadAsync(buf)) > 0;) { if (m.Length + n > cap) throw new InvalidOperationException($"{name} sent back more than Webby can handle. Try a smaller part of the file."); m.Write(buf, 0, n); }
            JsonNode? json = null;
            try { if (m.Length > 0) json = JsonNode.Parse(m.ToArray()); } catch (JsonException) { }
            if (r.IsSuccessStatusCode) return json;
            var why = Text(json is JsonObject o ? o["error"] is JsonObject e ? e["message"] : o["message"] ?? o["err"] : null) ?? $"error {(int)r.StatusCode}";
            throw new ApiError(r.StatusCode, r.StatusCode switch
            {
                HttpStatusCode.Unauthorized => $"{name} didn't accept the token. Disconnect, then connect with a new one.",
                HttpStatusCode.Forbidden => $"{name} refused this: {why} The token may not have access.",
                HttpStatusCode.TooManyRequests => $"{name} says you've made too many requests. {(r.Headers.RetryAfter?.Delta is { } d ? $"Try again in {Wait(d)}." : "Try again later.")}",
                _ => $"{name} said: {why}",
            });
        }
    }
    private static string Wait(TimeSpan t) => t.TotalMinutes < 2 ? $"{Math.Ceiling(t.TotalSeconds)} seconds" : t.TotalHours < 2 ? $"{Math.Ceiling(t.TotalMinutes)} minutes" : t.TotalDays < 2 ? $"{Math.Ceiling(t.TotalHours)} hours" : $"{Math.Ceiling(t.TotalDays)} days";
    private static string? Text(JsonNode? n) => n is JsonValue v && v.TryGetValue<string>(out var s) && s != "" ? s : null;
    private static Task<JsonNode?> GetAsync(string host, string path) => AskAsync(host, HttpMethod.Get, path);
    private static Task<JsonNode?> PostAsync(string host, string path, JsonNode body) => AskAsync(host, HttpMethod.Post, path, JsonContent.Create(body));
    private static async Task<JsonNode?> FindAsync(string host, string path) { try { return await GetAsync(host, path); } catch (ApiError e) when (e.Status == HttpStatusCode.NotFound) { return null; } }

    public static async Task<string> WhoAsync(string host)
    {
        var r = await GetAsync(host, host switch { "vercel" => "/v2/user", "netlify" => "/user", _ => "/v1/me" });
        var u = r?["user"] ?? r;
        return Text(u?["username"]) ?? Text(u?["handle"]) ?? Text(u?["full_name"]) ?? Text(u?["email"]) ?? "Connected";
    }

    public static async Task<string> CheckAsync(string host)
    {
        try { return await WhoAsync(host); }
        catch (ApiError e) when (host == "figma" && e.Status == HttpStatusCode.Forbidden && !e.Message.Contains("Invalid token", StringComparison.OrdinalIgnoreCase)) { return "Connected"; }
    }

    public async Task<JsonObject> PublishAsync(string host, string name, string dir, List<string> files, JsonObject? link, bool replace, bool built, List<string> needs, Action<JsonObject> remember)
    {
        if (!Regex.IsMatch(name, "^[a-z0-9](?:[a-z0-9-]{0,50}[a-z0-9])?$")) throw new InvalidOperationException("Use small letters, numbers and dashes for the site name.");
        return host == "vercel" ? await VercelAsync(name, dir, [.. files.Where(f => f is not ("_headers" or "_redirects"))], link, replace, needs, remember)
            : host == "netlify" ? await NetlifyAsync(name, dir, [.. files.Where(f => built || f != "vercel.json")], link, replace, built, needs, remember)
            : throw new InvalidOperationException("Unknown host.");
    }

    private static string Site(string? url, string fallback) => Uri.TryCreate(url?.Contains("://") == true ? url.Replace("http://", "https://") : $"https://{url}", UriKind.Absolute, out var u) && u.Host.Contains('.') ? u.GetLeftPart(UriPartial.Authority) : fallback;

    private async Task<JsonObject> VercelAsync(string name, string dir, List<string> files, JsonObject? link, bool replace, List<string> needs, Action<JsonObject> remember)
    {
        progress("Checking the site name", 0);
        var found = await FindAsync("vercel", $"/v9/projects/{Uri.EscapeDataString(Text(link?["id"]) ?? name)}");
        if (found is not null && link is null && !replace) return new JsonObject { ["exists"] = true };
        if (found is not null) name = Text(found["name"]) ?? name;

        var list = new JsonArray();
        var done = 0;
        var sums = files.Select(f => { var d = File.ReadAllBytes(Path.Combine(dir, f)); return (File: f, Size: d.Length, Sha: Convert.ToHexStringLower(SHA1.HashData(d))); }).ToList();
        foreach (var s in sums) list.Add(new JsonObject { ["file"] = s.File.Replace('\\', '/'), ["sha"] = s.Sha, ["size"] = s.Size });
        var once = sums.DistinctBy(s => s.Sha).ToList();
        await Parallel.ForEachAsync(once, new ParallelOptions { MaxDegreeOfParallelism = 6 }, async (s, _) =>
        {
            var body = new ByteArrayContent(await File.ReadAllBytesAsync(Path.Combine(dir, s.File), CancellationToken.None));
            body.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
            body.Headers.TryAddWithoutValidation("x-vercel-digest", s.Sha);
            await AskAsync("vercel", HttpMethod.Post, "/v2/files", body);
            progress("Uploading", (double)Interlocked.Increment(ref done) / once.Count);
        });

        progress("Putting it online", 1);
        var order = new JsonObject { ["name"] = name, ["files"] = list, ["target"] = "production", ["projectSettings"] = new JsonObject { ["framework"] = null } };
        if (Text(found?["id"]) is { } id) order["project"] = id;
        var r = await PostAsync("vercel", "/v13/deployments?skipAutoDetectionConfirmation=1", order) ?? throw new InvalidOperationException("Vercel sent an empty answer.");
        var deploy = Text(r["id"]) ?? throw new InvalidOperationException("Vercel didn't start the deployment.");
        var parts = (Text(r["inspectorUrl"]) ?? "").Split('/');
        var admin = parts.Length > 4 && parts[2] == "vercel.com" ? $"https://vercel.com/{parts[3]}/{parts[4]}" : "https://vercel.com/dashboard";
        var project = Text(r["projectId"]) ?? Text(r["project"]?["id"]) ?? name;
        var saved = new JsonObject { ["id"] = project, ["name"] = name, ["admin"] = admin, ["url"] = Text(link?["url"]) };
        remember(saved);

        for (var i = 0; i < 200; i++)
        {
            switch (Text(r!["readyState"]))
            {
                case "READY":
                    var addresses = (r["alias"] as JsonArray ?? []).Select(Text).OfType<string>().OrderBy(a => a.Length).ToList();
                    saved["url"] = Site(addresses.FirstOrDefault(), Site(Text(r["url"]), $"https://{name}.vercel.app"));
                    remember(saved);
                    return new JsonObject { ["url"] = saved["url"]!.DeepClone(), ["admin"] = admin, ["settings"] = admin.EndsWith("dashboard") ? admin : $"{admin}/settings/environment-variables", ["missing"] = await MissingAsync(needs, async () => ((await GetAsync("vercel", $"/v10/projects/{Uri.EscapeDataString(project)}/env"))?["envs"] as JsonArray)) };
                case "ERROR" or "CANCELED" or "BLOCKED":
                    throw new InvalidOperationException($"Vercel couldn't finish: {Text(r["errorMessage"]) ?? "the deployment failed."} The full log is on Vercel.");
            }
            await Task.Delay(Stand is null ? 2500 : 60);
            r = await GetAsync("vercel", $"/v13/deployments/{Uri.EscapeDataString(deploy)}");
        }
        throw new InvalidOperationException("Vercel is still working on it. Check your dashboard in a few minutes.");
    }

    private async Task<JsonObject> NetlifyAsync(string name, string dir, List<string> files, JsonObject? link, bool replace, bool built, List<string> needs, Action<JsonObject> remember)
    {
        progress("Checking the site name", 0);
        JsonNode? site = null;
        if (Text(link?["id"]) is { } known) site = await FindAsync("netlify", $"/sites/{Uri.EscapeDataString(known)}");
        site ??= (await GetAsync("netlify", $"/sites?filter=all&name={Uri.EscapeDataString(name)}") as JsonArray)?.FirstOrDefault(s => Text(s?["name"]) == name);
        if (site is not null && link is null && !replace) return new JsonObject { ["exists"] = true };
        if (site is null)
        {
            try { site = await PostAsync("netlify", "/sites", new JsonObject { ["name"] = name }); }
            catch (ApiError e) when (e.Status == HttpStatusCode.UnprocessableEntity) { throw new InvalidOperationException($"Someone already uses “{name}” on Netlify. Pick another name."); }
        }
        var id = Text(site?["id"]) ?? throw new InvalidOperationException("Netlify didn't create the site.");
        var admin = Text(site!["admin_url"]) is { } au && au.StartsWith("https://app.netlify.com/") ? au : "https://app.netlify.com";
        var saved = new JsonObject { ["id"] = id, ["name"] = Text(site["name"]) ?? name, ["admin"] = admin, ["url"] = Site(Text(site["ssl_url"]) ?? Text(site["url"]), $"https://{name}.netlify.app") };
        remember(saved);

        progress("Uploading", 0.3);
        using var m = new MemoryStream();
        using (var z = new ZipArchive(m, ZipArchiveMode.Create, true)) foreach (var f in files) z.CreateEntryFromFile(Path.Combine(dir, f), f.Replace('\\', '/'));
        var zip = new ByteArrayContent(m.ToArray());
        zip.Headers.ContentType = new MediaTypeHeaderValue("application/zip");
        JsonNode? r;
        if (built)
        {
            using var form = new MultipartFormDataContent { { new StringContent("Published from Webby"), "title" }, { zip, "zip", "site.zip" } };
            r = await AskAsync("netlify", HttpMethod.Post, $"/sites/{id}/builds", form);
        }
        else r = await AskAsync("netlify", HttpMethod.Post, $"/sites/{id}/deploys", zip);
        var deploy = Text(r?["deploy_id"]) ?? Text(r?["id"]) ?? throw new InvalidOperationException("Netlify didn't start the deploy.");

        progress("Putting it online", 1);
        for (var i = 0; i < 200; i++)
        {
            var d = await GetAsync("netlify", $"/deploys/{Uri.EscapeDataString(deploy)}");
            var state = Text(d?["state"]);
            if (state == "ready") return new JsonObject { ["url"] = saved["url"]!.DeepClone(), ["admin"] = admin, ["settings"] = $"{admin}/configuration/env", ["missing"] = await MissingAsync(needs, async () => await GetAsync("netlify", $"/accounts/{Uri.EscapeDataString(Text(site["account_slug"]) ?? Text(site["account_id"]) ?? "")}/env?site_id={id}") as JsonArray) };
            if (state is "error" or "rejected") throw new InvalidOperationException($"Netlify couldn't finish: {Text(d?["error_message"]) ?? "the deploy failed."} The full log is on Netlify.");
            await Task.Delay(Stand is null ? 2500 : 60);
        }
        throw new InvalidOperationException("Netlify is still working on it. Check your dashboard in a few minutes.");
    }

    private static async Task<JsonArray> MissingAsync(List<string> needs, Func<Task<JsonArray?>> list)
    {
        if (needs.Count == 0) return [];
        HashSet<string> have = [];
        try { have = (await list() ?? []).Select(e => Text(e?["key"])).OfType<string>().ToHashSet(); } catch (InvalidOperationException) { }
        return new JsonArray([.. needs.Where(n => !have.Contains(n)).Select(n => (JsonNode)n)]);
    }

    private static string Key(string key) => Regex.IsMatch(key, "^[A-Za-z0-9]{10,128}$") ? key : throw new InvalidOperationException("That isn't a Figma file address.");
    private static string Ids(IEnumerable<string> ids) => string.Join(',', ids.Where(i => Regex.IsMatch(i, @"^[A-Za-z0-9:;\-]{1,300}$")).Select(Uri.EscapeDataString));
    public static Task<JsonNode?> FigmaFileAsync(string key, string? node) => AskAsync("figma", HttpMethod.Get, node is null ? $"/v1/files/{Key(key)}" : $"/v1/files/{Key(key)}/nodes?ids={Ids([node])}", null, 150_000_000);
    public static Task<JsonNode?> FigmaFillsAsync(string key) => GetAsync("figma", $"/v1/files/{Key(key)}/images");
    public static Task<JsonNode?> FigmaDrawAsync(string key, IEnumerable<string> ids) => GetAsync("figma", $"/v1/images/{Key(key)}?format=svg&ids={Ids(ids)}");
}
