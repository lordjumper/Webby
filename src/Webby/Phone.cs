using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Webby;

// shows the preview on phones that were let in by hand, over a Cloudflare quick tunnel or plain Wi-Fi
public sealed partial class Phone : IDisposable
{
    private const string HelperVersion = "2026.12.2";
    private const long HelperSize = 56006800;
    private const string HelperHash = "6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264";
    private const string HelperUrl = $"https://github.com/cloudflare/cloudflared/releases/download/{HelperVersion}/cloudflared-windows-amd64.exe";
    private static readonly HttpClient Http = new() { Timeout = Timeout.InfiniteTimeSpan };

    private sealed class Guest { public required string Id, Ticket, Code, Name; public bool In; public DateTime Seen = DateTime.UtcNow; }

    private readonly TcpListener _listener;
    private readonly CancellationTokenSource _stop = new();
    private readonly SemaphoreSlim _room = new(64);
    private readonly List<Guest> _guests = [];
    private readonly string _key = Secret();
    // copied pages run in sealed frames that send no cookies, so their files are found by this instead
    private readonly string _path = Secret();
    private readonly Action<JsonObject> _tell;
    private readonly bool _secure;
    private string _host = "";
    private string _root = "";
    private int _version;
    private Process? _helper;
    private nint _job;
    private bool _gone;

    public string Url { get; private set; } = "";
    public string Project { get; }

    private static string Secret() => Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(24));
    private static string Helper => (Quiet.Testing ? Environment.GetEnvironmentVariable("WEBBY_TUNNEL") : null) ?? Path.Combine(Bridge.DataDir, "Tools", $"cloudflared-{HelperVersion}.exe");
    public static object HelperInfo => new { ready = File.Exists(Helper), name = "cloudflared-windows-amd64.exe", size = HelperSize, version = HelperVersion };

    private Phone(string project, bool secure, Action<JsonObject> tell)
    {
        (Project, _secure, _tell) = (project, secure, tell);
        // test runs stay on this PC, so Windows never asks about the network
        _listener = new TcpListener(secure || Quiet.Testing ? IPAddress.Loopback : HomeAddress(), 0);
    }

    public static async Task<Phone> StartAsync(string project, string root, bool secure, Action<JsonObject> tell)
    {
        var p = new Phone(project, secure, tell) { _root = root };
        try
        {
            p._listener.Start();
            var at = (IPEndPoint)p._listener.LocalEndpoint;
            p._host = secure ? await p.TunnelAsync(at.Port) : at.ToString();
            p.Url = $"{(secure ? "https" : "http")}://{p._host}/~join/{p._key}";
            _ = p.ListenAsync();
            return p;
        }
        catch { p.Dispose(); throw; }
    }

    private static IPAddress HomeAddress() => NetworkInterface.GetAllNetworkInterfaces()
        .Where(n => n.OperationalStatus == OperationalStatus.Up && n.NetworkInterfaceType is NetworkInterfaceType.Wireless80211 or NetworkInterfaceType.Ethernet && n.GetIPProperties().GatewayAddresses.Any(g => g.Address.AddressFamily == AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any)))
        .OrderByDescending(n => n.NetworkInterfaceType == NetworkInterfaceType.Wireless80211)
        .SelectMany(n => n.GetIPProperties().UnicastAddresses).Select(a => a.Address).FirstOrDefault(a => a.AddressFamily == AddressFamily.InterNetwork)
        ?? throw new InvalidOperationException("This PC isn't on a home network.");

    // ---- the Cloudflare helper

    public static async Task GetHelperAsync(Action<double> progress)
    {
        if (File.Exists(Helper)) return;
        Directory.CreateDirectory(Path.GetDirectoryName(Helper)!);
        var part = Helper + ".part";
        using var stop = new CancellationTokenSource(TimeSpan.FromMinutes(20));
        try
        {
            using var ask = new HttpRequestMessage(HttpMethod.Get, HelperUrl);
            ask.Headers.UserAgent.ParseAdd("Webby");
            using var res = await Http.SendAsync(ask, HttpCompletionOption.ResponseHeadersRead, stop.Token);
            res.EnsureSuccessStatusCode();
            await using (var from = await res.Content.ReadAsStreamAsync(stop.Token))
            await using (var to = File.Create(part))
            {
                var buf = new byte[1 << 17];
                long done = 0, told = 0;
                for (int n; (n = await from.ReadAsync(buf, stop.Token)) > 0;)
                {
                    if ((done += n) > HelperSize) throw new InvalidOperationException("The download is bigger than it should be.");
                    await to.WriteAsync(buf.AsMemory(0, n), stop.Token);
                    if (done - told > HelperSize / 100) { told = done; progress((double)done / HelperSize); }
                }
            }
            if (!await GenuineAsync(part)) throw new InvalidOperationException("The download wasn't the file Webby expected, so it was thrown away.");
            File.Move(part, Helper, true);
        }
        finally { try { File.Delete(part); } catch (IOException) { } }
    }

    private static async Task<bool> GenuineAsync(string file)
    {
        await using var f = File.OpenRead(file);
        return f.Length == HelperSize && Convert.ToHexStringLower(await SHA256.HashDataAsync(f)) == HelperHash;
    }

    private async Task<string> TunnelAsync(int port)
    {
        if (!File.Exists(Helper)) throw new InvalidOperationException("The Cloudflare helper isn't here yet.");
        if (!Quiet.Testing && !await GenuineAsync(Helper)) { File.Delete(Helper); throw new InvalidOperationException("The Cloudflare helper was damaged, so it was removed. Try again to get a fresh copy."); }
        // an empty settings file, so a tunnel the person set up themselves is never touched
        var empty = Path.Combine(Path.GetDirectoryName(Helper)!, "empty.yml");
        await File.WriteAllTextAsync(empty, "");
        var info = new ProcessStartInfo(Helper) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardError = true, RedirectStandardOutput = true };
        foreach (var x in new[] { "tunnel", "--no-autoupdate", "--config", empty, "--url", $"http://127.0.0.1:{port}" }) info.ArgumentList.Add(x);
        var found = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
        void Hear(string? line) { if (line is not null && QuickHost().Match(line) is { Success: true } m) found.TrySetResult(m.Groups[1].Value); }
        _helper = new Process { StartInfo = info, EnableRaisingEvents = true };
        _helper.ErrorDataReceived += (_, e) => Hear(e.Data);
        _helper.OutputDataReceived += (_, e) => Hear(e.Data);
        _helper.Exited += (_, _) => { if (!found.TrySetException(new InvalidOperationException("Cloudflare didn't give out a link. Try again, or use Wi-Fi.")) && !_gone) _tell(new JsonObject { ["event"] = "phone", ["ended"] = true }); };
        _helper.Start();
        _job = Tie(_helper);
        _helper.BeginErrorReadLine();
        _helper.BeginOutputReadLine();
        if (await Task.WhenAny(found.Task, Task.Delay(30000)) != found.Task) throw new InvalidOperationException("Cloudflare took too long to answer. Try again, or use Wi-Fi.");
        return await found.Task;
    }

    [GeneratedRegex(@"https://((?!api\.)[a-z0-9-]+\.trycloudflare\.com)")] private static partial Regex QuickHost();

    // ends the helper with Webby, even if Webby crashes
    [StructLayout(LayoutKind.Sequential)]
    private struct Limits { public long A, B; public uint Flags; public nuint C, D; public uint E; public nuint F; public uint G, H; public ulong I, J, K, L, M, N; public nuint O, P, Q, R; }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern nint CreateJobObjectW(nint security, string? name);
    [DllImport("kernel32.dll")] private static extern bool SetInformationJobObject(nint job, int kind, ref Limits info, int size);
    [DllImport("kernel32.dll")] private static extern bool AssignProcessToJobObject(nint job, nint process);
    [DllImport("kernel32.dll")] private static extern bool CloseHandle(nint handle);
    private static nint Tie(Process p)
    {
        var job = CreateJobObjectW(0, null);
        var limits = new Limits { Flags = 0x2000 };
        SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf<Limits>());
        AssignProcessToJobObject(job, p.Handle);
        return job;
    }

    // ---- who's in

    public void Show(string root) { _root = root; Interlocked.Increment(ref _version); }

    public JsonObject State()
    {
        lock (_guests)
            return new JsonObject
            {
                ["event"] = "phone", ["url"] = Url,
                ["guests"] = new JsonArray([.. _guests.Select(g => (JsonNode)new JsonObject { ["id"] = g.Id, ["code"] = g.Code, ["name"] = g.Name, ["in"] = g.In })]),
            };
    }

    public void Allow(string id) { lock (_guests) if (_guests.Find(g => g.Id == id) is { } g) g.In = true; _tell(State()); }
    public void Refuse(string id) { lock (_guests) _guests.RemoveAll(g => g.Id == id); _tell(State()); }

    // ---- the server

    private async Task ListenAsync()
    {
        try
        {
            while (!_stop.IsCancellationRequested)
            {
                var c = await _listener.AcceptTcpClientAsync(_stop.Token);
                await _room.WaitAsync(_stop.Token);
                _ = Task.Run(async () =>
                {
                    try { using (c) await AnswerAsync(c); }
                    catch (Exception e) when (e is IOException or SocketException or OperationCanceledException or ObjectDisposedException or UnauthorizedAccessException) { }
                    finally { _room.Release(); }
                });
            }
        }
        catch (Exception e) when (e is OperationCanceledException or SocketException or ObjectDisposedException) { }
    }

    private static bool Same(string a, string b) => CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(a), Encoding.UTF8.GetBytes(b));

    private async Task AnswerAsync(TcpClient client)
    {
        client.NoDelay = true;
        await using var s = client.GetStream();
        using var slow = CancellationTokenSource.CreateLinkedTokenSource(_stop.Token);
        slow.CancelAfter(10000);
        var buf = new byte[16384];
        int n = 0, end;
        while ((end = buf.AsSpan(0, n).IndexOf("\r\n\r\n"u8)) < 0)
        {
            if (n == buf.Length) return;
            var got = await s.ReadAsync(buf.AsMemory(n), slow.Token);
            if (got == 0) return;
            n += got;
        }
        slow.CancelAfter(TimeSpan.FromMinutes(10));
        var lines = Encoding.Latin1.GetString(buf, 0, end).Split("\r\n");
        var first = lines[0].Split(' ');
        var heads = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var l in lines.Skip(1)) if (l.IndexOf(':') is > 0 and var k) heads[l[..k]] = l[(k + 1)..].Trim();

        async Task Send(int code, string type, byte[] body, string more = "")
        {
            var why = code switch { 200 => "OK", 206 => "Partial Content", 302 => "Found", 403 => "Forbidden", 404 => "Not Found", _ => "Bad Request" };
            await s.WriteAsync(Encoding.Latin1.GetBytes($"HTTP/1.1 {code} {why}\r\nContent-Type: {type}\r\nContent-Length: {body.Length}\r\n{Common}{more}\r\n"), slow.Token);
            if (first[0] != "HEAD") await s.WriteAsync(body, slow.Token);
        }
        Task Say(int code, string title, string text, string more = "", string script = "") => Send(code, "text/html; charset=utf-8", Encoding.UTF8.GetBytes(Page(title, text, script)), more);

        if (first.Length != 3 || first[0] is not ("GET" or "HEAD")) { await Say(400, "Not here", "Webby only shows pages."); return; }
        // the address has to be the one that was given out, so another site can't point its own name at this
        if (!heads.TryGetValue("Host", out var host) || !host.Equals(_host, StringComparison.OrdinalIgnoreCase)) { await Say(403, "Not here", "Scan the code in Webby again."); return; }
        var path = Uri.UnescapeDataString(first[1].Split('?', '#')[0]);
        var ticket = heads.TryGetValue("Cookie", out var jar) ? jar.Split(';').Select(x => x.Trim()).FirstOrDefault(x => x.StartsWith("webby="))?[6..] ?? "" : "";
        Guest? guest;
        lock (_guests) { guest = _guests.Find(g => Same(g.Ticket, ticket)); if (guest is not null) guest.Seen = DateTime.UtcNow; }

        if (path.StartsWith("/~join/"))
        {
            if (!Same(path[7..].TrimEnd('/'), _key)) { await Say(403, "That code has ended", "Scan the new one in Webby."); return; }
            if (guest?.In == true) { await Send(302, "text/plain", [], $"Location: /{_path}/\r\n"); return; }
            var cookie = "";
            if (guest is null)
            {
                lock (_guests)
                {
                    _guests.RemoveAll(g => !g.In && DateTime.UtcNow - g.Seen > TimeSpan.FromSeconds(20));
                    if (_guests.Count(g => !g.In) < 4 && first[0] == "GET")
                        _guests.Add(guest = new Guest { Id = Secret(), Ticket = Secret(), Code = RandomNumberGenerator.GetInt32(1000, 10000).ToString(), Name = NameOf(heads.GetValueOrDefault("User-Agent", "")) });
                }
                if (guest is null) { await Say(403, "One moment", "Too many phones are waiting. Try again shortly."); return; }
                cookie = $"Set-Cookie: webby={guest.Ticket}; Path=/; HttpOnly; SameSite=Lax{(_secure ? "; Secure" : "")}\r\n";
                _tell(State());
            }
            await Say(200, guest.Code, "Check that Webby on your PC shows the same number, then choose Let in.", cookie, "setInterval(async()=>{try{const r=await fetch('/~wait',{cache:'no-store'}),t=await r.text();if(t[0]==='/')location.replace(t);else if(r.status===403)document.body.innerHTML='<h1>Not let in</h1><p>Scan the code again if that was a mistake.</p>'}catch{document.querySelector('p').textContent='The preview has ended.'}},1200)");
            return;
        }
        if (path == "/~wait") { await Send(guest is null ? 403 : 200, "text/plain", Encoding.ASCII.GetBytes(guest?.In == true ? $"/{_path}/" : "wait")); return; }

        var parts = path.TrimStart('/').Split('/', 2);
        if (parts.Length != 2 || !Same(parts[0], _path)) { await Say(403, "Not here", "Scan the code in Webby to see the preview."); return; }
        var rel = parts[1];
        var copied = rel.StartsWith("live/");
        if (guest?.In != true && !copied) { await Say(403, "Not let in", "Scan the code in Webby to ask again."); return; }
        if (rel == "~now") { await Send(200, "text/plain", Encoding.ASCII.GetBytes(_version.ToString())); return; }

        string? file = null;
        try { file = Bridge.Inside(_root, rel == "" || rel.EndsWith('/') ? rel + "index.html" : rel); } catch (Exception e) when (e is InvalidOperationException or ArgumentException) { }
        if (file is null || !File.Exists(file)) { await Say(404, "Nothing here", "This page isn't in the preview."); return; }
        var type = StaticServer.TypeOf(file);
        var extra = copied ? $"Access-Control-Allow-Origin: *\r\nContent-Security-Policy: {StaticServer.LivePolicy}\r\n" : "";
        if (!copied && Path.GetExtension(file) == ".html")
        {
            var html = await File.ReadAllTextAsync(file, slow.Token);
            await Send(200, type, Encoding.UTF8.GetBytes(html + $"<script>{Fresh(_version)}</script>"), extra);
            return;
        }
        await using var fs = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        long from = 0, left = fs.Length;
        var part = StaticServer.ParseRange(heads.GetValueOrDefault("Range"), fs.Length) is var (a, b);
        if (part) { (from, left) = StaticServer.ParseRange(heads["Range"], fs.Length) is var (x, y) ? (x, y - x + 1) : (0, fs.Length); extra += $"Content-Range: bytes {from}-{from + left - 1}/{fs.Length}\r\n"; }
        await s.WriteAsync(Encoding.Latin1.GetBytes($"HTTP/1.1 {(part ? "206 Partial Content" : "200 OK")}\r\nContent-Type: {type}\r\nContent-Length: {left}\r\nAccept-Ranges: bytes\r\n{Common}{extra}\r\n"), slow.Token);
        if (first[0] == "HEAD") return;
        fs.Position = from;
        var chunk = new byte[1 << 16];
        while (left > 0 && await fs.ReadAsync(chunk.AsMemory(0, (int)Math.Min(chunk.Length, left)), slow.Token) is > 0 and var k2) { await s.WriteAsync(chunk.AsMemory(0, k2), slow.Token); left -= k2; }
    }

    private const string Common = "Cache-Control: no-store\r\nConnection: close\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\nX-Robots-Tag: noindex\r\n";

    // reloads when something was edited, and says so when Webby stops sharing
    private string Fresh(int now) => """
        (()=>{let miss=0;const say=()=>{if(document.getElementById('webby-over'))return;const d=document.createElement('div');d.id='webby-over';d.textContent='The preview has ended';d.style.cssText='position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:2147483647;padding:10px 16px;border-radius:99px;background:#18191a;color:#fff;font:14px system-ui';document.body.append(d)};
        setInterval(async()=>{if(document.hidden)return;try{const r=await fetch('/PATH/~now',{cache:'no-store'});if(!r.ok)throw 0;miss=0;if(await r.text()!=='NOW')location.reload()}catch{if(++miss>3)say()}},1500)})()
        """.Replace("PATH", _path).Replace("NOW", now.ToString());

    private static string Page(string title, string text, string script) => $"<!DOCTYPE html><html lang=\"en\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\"><title>Webby</title><style>body{{margin:0;min-height:100vh;display:grid;align-content:center;justify-items:center;gap:10px;padding:24px;box-sizing:border-box;text-align:center;background:#18191a;color:#f2f2f2;font:17px/1.5 system-ui}}h1{{margin:0;font-size:52px}}p{{margin:0;max-width:22em;color:#b5b6b8}}</style><h1>{title}</h1><p>{text}</p>{(script == "" ? "" : $"<script>{script}</script>")}</html>";

    private static string NameOf(string agent) => agent.Contains("iPhone") ? "iPhone" : agent.Contains("iPad") ? "iPad" : agent.Contains("Android") ? "Android phone" : "Another device";

    public void Dispose()
    {
        if (_gone) return;
        _gone = true;
        _stop.Cancel();
        _listener.Stop();
        try { _helper?.Kill(true); } catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { }
        if (_job != 0) CloseHandle(_job);
    }
}
