using System.IO;
using System.Net;
using System.Net.Sockets;

namespace Webby;

public sealed class StaticServer : IDisposable
{
    private static readonly Dictionary<string, string> Types = new(StringComparer.OrdinalIgnoreCase)
    {
        [".html"] = "text/html; charset=utf-8", [".css"] = "text/css; charset=utf-8", [".js"] = "text/javascript; charset=utf-8", [".mjs"] = "text/javascript; charset=utf-8", [".wasm"] = "application/wasm",
        [".json"] = "application/json", [".svg"] = "image/svg+xml", [".png"] = "image/png", [".jpg"] = "image/jpeg", [".jpeg"] = "image/jpeg",
        [".gif"] = "image/gif", [".webp"] = "image/webp", [".avif"] = "image/avif", [".ico"] = "image/x-icon", [".mp4"] = "video/mp4",
        [".webm"] = "video/webm", [".mp3"] = "audio/mpeg", [".wav"] = "audio/wav", [".ogg"] = "audio/ogg", [".woff"] = "font/woff", [".woff2"] = "font/woff2", [".ttf"] = "font/ttf",
        [".otf"] = "font/otf", [".glb"] = "model/gltf-binary", [".gltf"] = "model/gltf+json", [".txt"] = "text/plain", [".xml"] = "application/xml",
    };

    public const string LivePolicy = "sandbox allow-scripts allow-pointer-lock";
    public static string TypeOf(string file) => Types.GetValueOrDefault(Path.GetExtension(file), "application/octet-stream");

    public static (long Start, long End)? ParseRange(string? range, long length)
    {
        if (range?.StartsWith("bytes=") != true || range.Contains(',')) return null;
        var p = range[6..].Split('-');
        if (p.Length != 2) return null;
        long start, end = length - 1;
        if (long.TryParse(p[0], out start)) { if (long.TryParse(p[1], out var e)) end = Math.Min(e, end); }
        else if (long.TryParse(p[1], out var tail)) start = Math.Max(0, length - tail);
        else return null;
        return start <= end ? (start, end) : null;
    }

    private readonly HttpListener _listener = new();
    private volatile string _root;
    public string Url { get; }

    public StaticServer(string root)
    {
        _root = Path.GetFullPath(root);
        var probe = new TcpListener(IPAddress.Loopback, 0);
        probe.Start();
        var port = ((IPEndPoint)probe.LocalEndpoint).Port;
        probe.Stop();
        Url = $"http://localhost:{port}/";
        _listener.Prefixes.Add(Url);
        _listener.Start();
        _ = Task.Run(LoopAsync);
    }

    public void SetRoot(string root) => _root = Path.GetFullPath(root);

    private async Task LoopAsync()
    {
        while (_listener.IsListening)
        {
            HttpListenerContext ctx;
            try { ctx = await _listener.GetContextAsync(); }
            catch { return; }
            _ = Task.Run(() => ServeAsync(ctx));
        }
    }

    private async Task ServeAsync(HttpListenerContext ctx)
    {
        var res = ctx.Response;
        try
        {
            var root = _root;
            var rel = Uri.UnescapeDataString(ctx.Request.Url!.AbsolutePath).TrimStart('/');
            if (rel == "" || rel.EndsWith('/')) rel += "index.html";
            var file = Path.GetFullPath(Path.Combine(root, rel));
            if (!file.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) || !File.Exists(file))
            {
                res.StatusCode = 404;
                file = Path.Combine(root, "404.html");
                if (!File.Exists(file)) return;
            }
            await using var fs = File.OpenRead(file);
            long start = 0, end = fs.Length - 1;
            res.ContentType = TypeOf(file);
            res.Headers["Cache-Control"] = "no-store";
            if (file.StartsWith(Path.Combine(root, "live") + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) 
            {
                // sealed frames have no origin of their own
                res.Headers["Access-Control-Allow-Origin"] = "*";
                res.Headers["Content-Security-Policy"] = LivePolicy;
            }
            res.Headers["Accept-Ranges"] = "bytes";
            if (res.StatusCode != 404 && ParseRange(ctx.Request.Headers["Range"], fs.Length) is var (s, en))
            {
                (start, end) = (s, en);
                res.StatusCode = 206;
                res.Headers["Content-Range"] = $"bytes {start}-{end}/{fs.Length}";
            }
            res.ContentLength64 = end - start + 1;
            if (ctx.Request.HttpMethod == "HEAD") return;
            fs.Position = start;
            var buf = new byte[81920];
            for (var left = res.ContentLength64; left > 0;)
            {
                var n = await fs.ReadAsync(buf.AsMemory(0, (int)Math.Min(buf.Length, left)));
                if (n == 0) break;
                await res.OutputStream.WriteAsync(buf.AsMemory(0, n));
                left -= n;
            }
        }
        catch { }
        finally { try { res.Close(); } catch { } }
    }

    public void Dispose() => _listener.Close();
}
