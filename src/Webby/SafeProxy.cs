using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;

namespace Webby;

// the import browser's only way out: every connection goes through SafeWeb.ConnectAsync
public sealed class SafeProxy : IDisposable
{
    public const string CheckHost = "webby-check.invalid";
    public string Nonce { get; } = Guid.NewGuid().ToString("N");
    public int Port { get; }

    private readonly TcpListener _listener = new(IPAddress.Loopback, 0);
    private readonly CancellationTokenSource _stop = new();

    public SafeProxy()
    {
        _listener.Start();
        Port = ((IPEndPoint)_listener.LocalEndpoint).Port;
        _ = Task.Run(async () =>
        {
            while (!_stop.IsCancellationRequested)
            {
                try { var c = await _listener.AcceptTcpClientAsync(_stop.Token); _ = Task.Run(() => ServeAsync(c)); }
                catch (Exception e) when (e is OperationCanceledException or SocketException or ObjectDisposedException) { return; }
            }
        });
    }

    private async Task ServeAsync(TcpClient client)
    {
        using (client)
        {
            try
            {
                client.NoDelay = true;
                var near = client.GetStream();
                var (head, rest) = await HeadAsync(near);
                if (head is null) return;
                var lines = head.Split("\r\n");
                var first = lines[0].Split(' ');
                if (first.Length != 3) return;
                if (first[0] == "CONNECT")
                {
                    if (!Uri.TryCreate("https://" + first[1], UriKind.Absolute, out var to) || !SafeWeb.PortAllowed(to.Port)) { await SayAsync(near, "403 Forbidden", ""); return; }
                    NetworkStream far;
                    try { far = await SafeWeb.ConnectAsync(to.DnsSafeHost, to.Port, _stop.Token); }
                    catch (Exception e) when (e is InvalidOperationException or SocketException or OperationCanceledException) { await SayAsync(near, "502 Bad Gateway", ""); return; }
                    await using (far)
                    {
                        await near.WriteAsync("HTTP/1.1 200 OK\r\n\r\n"u8.ToArray(), _stop.Token);
                        await JoinAsync(near, far, rest);
                    }
                    return;
                }
                if (!Uri.TryCreate(first[1], UriKind.Absolute, out var u) || u.Scheme != "http") { await SayAsync(near, "400 Bad Request", ""); return; }
                if (u.Host == CheckHost) { await SayAsync(near, "200 OK", Nonce); return; }
                if (!SafeWeb.PortAllowed(u.Port)) return;
                NetworkStream server;
                try { server = await SafeWeb.ConnectAsync(u.DnsSafeHost, u.Port, _stop.Token); }
                catch (Exception e) when (e is InvalidOperationException or SocketException or OperationCanceledException) { return; } // no answer, so it shows up as a failed page
                await using (server)
                {
                    // one request per connection, so a second one can't ride along to the wrong host
                    var keep = lines.Skip(1).Where(l => l != "" && !l.StartsWith("Proxy-", StringComparison.OrdinalIgnoreCase) && !l.StartsWith("Connection:", StringComparison.OrdinalIgnoreCase));
                    var ask = $"{first[0]} {u.PathAndQuery} HTTP/1.1\r\n{string.Join("\r\n", keep)}\r\nConnection: close\r\n\r\n";
                    await server.WriteAsync(Encoding.Latin1.GetBytes(ask), _stop.Token);
                    await JoinAsync(near, server, rest);
                }
            }
            catch (Exception e) when (e is IOException or SocketException or OperationCanceledException or ObjectDisposedException) { }
        }
    }

    private static async Task SayAsync(NetworkStream s, string status, string body) =>
        await s.WriteAsync(Encoding.ASCII.GetBytes($"HTTP/1.1 {status}\r\nContent-Type: text/plain\r\nContent-Length: {body.Length}\r\nConnection: close\r\n\r\n{body}"));

    private async Task<(string? Head, byte[] More)> HeadAsync(NetworkStream s)
    {
        var buf = new byte[65536];
        var n = 0;
        while (n < buf.Length)
        {
            var got = await s.ReadAsync(buf.AsMemory(n), _stop.Token);
            if (got == 0) return (null, []);
            n += got;
            var end = buf.AsSpan(0, n).IndexOf("\r\n\r\n"u8);
            if (end >= 0) return (Encoding.Latin1.GetString(buf, 0, end), buf[(end + 4)..n]);
        }
        return (null, []);
    }

    private async Task JoinAsync(NetworkStream near, NetworkStream far, byte[] rest)
    {
        if (rest.Length > 0) await far.WriteAsync(rest, _stop.Token);
        var down = far.CopyToAsync(near, _stop.Token);
        await Task.WhenAny(near.CopyToAsync(far, _stop.Token), down);
        if (!down.IsCompleted) await Task.WhenAny(down, Task.Delay(1000));
    }

    public void Dispose()
    {
        _stop.Cancel();
        _listener.Stop();
    }
}
