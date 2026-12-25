using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;

namespace Webby;

public static class SafeWeb
{
    private static readonly string LocalRule = Environment.GetEnvironmentVariable("WEBBY_TEST") is null ? "" : Environment.GetEnvironmentVariable("WEBBY_TEST_LOCAL_IMPORT") ?? "";
    public static bool AllowLocal => LocalRule == "1";
    private static bool TestPort(int port) => int.TryParse(LocalRule, out var p) && p > 1 && p == port;

    private static readonly HttpClient Http = new(new SocketsHttpHandler
    {
        AllowAutoRedirect = false, UseCookies = false, UseProxy = false, AutomaticDecompression = DecompressionMethods.All, ConnectTimeout = TimeSpan.FromSeconds(12),
        ConnectCallback = async (ctx, stop) => await ConnectAsync(ctx.DnsEndPoint.Host, ctx.DnsEndPoint.Port, stop),
    }) { Timeout = TimeSpan.FromSeconds(40) };

    public static bool PortAllowed(int port) => AllowLocal || TestPort(port) || port is 80 or 443;

    // connect to the IP we checked (DNS rebinding)
    public static async Task<NetworkStream> ConnectAsync(string host, int port, CancellationToken stop)
    {
        var all = IPAddress.TryParse(host, out var ip) ? [ip] : await Dns.GetHostAddressesAsync(host, stop);
        var good = all.Where(a => AllowLocal || TestPort(port) || IsPublic(a)).OrderBy(a => a.AddressFamily == AddressFamily.InterNetwork ? 0 : 1).Take(4).ToArray();
        if (good.Length == 0) throw new InvalidOperationException($"{host} is not on the public internet.");
        for (var i = 0; ; i++)
        {
            var s = new Socket(good[i].AddressFamily, SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
            using var soon = CancellationTokenSource.CreateLinkedTokenSource(stop);
            soon.CancelAfter(5000);
            try { await s.ConnectAsync(good[i], port, soon.Token); return new NetworkStream(s, true); }
            catch (Exception e) when (e is SocketException or OperationCanceledException && !stop.IsCancellationRequested && i < good.Length - 1) { s.Dispose(); }
            catch { s.Dispose(); throw; }
        }
    }

    public static bool IsPublic(IPAddress a)
    {
        if (a.IsIPv4MappedToIPv6) a = a.MapToIPv4();
        if (IPAddress.IsLoopback(a)) return false;
        var b = a.GetAddressBytes();
        if (a.AddressFamily == AddressFamily.InterNetwork)
            return !(b[0] is 0 or 10 or 127 or >= 224 || (b[0] == 100 && b[1] is >= 64 and < 128) || (b[0] == 169 && b[1] == 254) || (b[0] == 172 && b[1] is >= 16 and < 32)
                || (b[0] == 192 && (b[1] == 168 || (b[1] == 0 && b[2] is 0 or 2))) || (b[0] == 198 && b[1] is 18 or 19) || (b[0] == 198 && b[1] == 51 && b[2] == 100) || (b[0] == 203 && b[1] == 0 && b[2] == 113));
        // 2000::/3 minus IPv4-mapped and documentation ranges
        return (b[0] & 0xE0) == 0x20 && !(b[0] == 0x20 && b[1] == 0x02) && !(b[0] == 0x20 && b[1] == 0x01 && b[2] == 0 && b[3] == 0) && !(b[0] == 0x20 && b[1] == 0x01 && b[2] == 0x0D && b[3] == 0xB8);
    }

    public static async Task<(byte[] Data, string Type, Uri At)> GetAsync(string address, long cap, CancellationToken stop = default, string? from = null)
    {
        if (!Uri.TryCreate(address, UriKind.Absolute, out var u)) throw new InvalidOperationException("That address isn't valid.");
        for (var hop = 0; hop < 6; hop++)
        {
            if (u.Scheme is not ("http" or "https") || u.UserInfo != "" || !PortAllowed(u.Port)) throw new InvalidOperationException($"Webby can't open {u.Scheme}://{u.Authority}.");
            using var q = new HttpRequestMessage(HttpMethod.Get, u);
            q.Headers.TryAddWithoutValidation("User-Agent", "Mozilla/5.0 (compatible; site importer)");
            q.Headers.TryAddWithoutValidation("Accept", "text/html,text/css,image/webp,image/*,font/*,*/*;q=0.5");
            if (from is not null) q.Headers.TryAddWithoutValidation("Referer", from);
            HttpResponseMessage r;
            try { r = await Http.SendAsync(q, HttpCompletionOption.ResponseHeadersRead, stop); }
            catch (HttpRequestException e) { throw new InvalidOperationException(e.InnerException is InvalidOperationException x ? x.Message : $"{u.Host} didn't answer."); }
            catch (TaskCanceledException) { throw new InvalidOperationException($"{u.Host} took too long to answer."); }
            using (r)
            {
                if ((int)r.StatusCode is 301 or 302 or 303 or 307 or 308 && r.Headers.Location is { } to) { u = new Uri(u, to); continue; }
                if (!r.IsSuccessStatusCode) throw new InvalidOperationException($"{u.Host} answered with error {(int)r.StatusCode}.");
                if (r.Content.Headers.ContentLength > cap) throw new InvalidOperationException("That file is too large.");
                await using var s = await r.Content.ReadAsStreamAsync(stop);
                using var m = new MemoryStream();
                var buf = new byte[81920];
                for (int n; (n = await s.ReadAsync(buf, stop)) > 0;) { if (m.Length + n > cap) throw new InvalidOperationException("That file is too large."); m.Write(buf, 0, n); }
                return (m.ToArray(), r.Content.Headers.ContentType?.MediaType?.ToLowerInvariant() ?? "", u);
            }
        }
        throw new InvalidOperationException("That address keeps redirecting.");
    }

    public static string? ExtensionOf(byte[] d)
    {
        bool At(int i, string s) => d.Length >= i + s.Length && s.Select((c, k) => d[i + k] == c).All(x => x);
        if (d.Length < 12) return null;
        if (d[0] == 0x89 && At(1, "PNG")) return ".png";
        if (d[0] == 0xFF && d[1] == 0xD8) return ".jpg";
        if (At(0, "GIF8")) return ".gif";
        if (At(0, "RIFF") && At(8, "WEBP")) return ".webp";
        if (At(4, "ftypavif")) return ".avif";
        if (At(4, "ftyp")) return ".mp4";
        if (d[0] == 0x1A && d[1] == 0x45 && d[2] == 0xDF && d[3] == 0xA3) return ".webm";
        if (At(0, "wOF2")) return ".woff2";
        if (At(0, "wOFF")) return ".woff";
        if (At(0, "OTTO")) return ".otf";
        if (d[0] == 0 && d[1] == 1 && d[2] == 0 && d[3] == 0) return ".ttf";
        if (d[0] == 0 && d[1] == 0 && d[2] == 1 && d[3] == 0) return ".ico";
        var head = System.Text.Encoding.UTF8.GetString(d, 0, Math.Min(d.Length, 4000));
        return Regex.IsMatch(head, @"^\uFEFF?\s*(<\?xml|<!--|<!DOCTYPE svg|<svg)", RegexOptions.IgnoreCase) && head.Contains("<svg", StringComparison.OrdinalIgnoreCase) ? ".svg" : null;
    }

    private static readonly HashSet<string> SvgDrops = new(StringComparer.OrdinalIgnoreCase) { "script", "foreignObject", "iframe", "object", "embed", "handler", "listener", "audio", "video" };

    public static byte[]? CleanSvg(byte[] data)
    {
        try
        {
            using var r = XmlReader.Create(new MemoryStream(data), new XmlReaderSettings { DtdProcessing = DtdProcessing.Ignore, XmlResolver = null, MaxCharactersInDocument = 8_000_000 });
            var doc = XDocument.Load(r);
            if (!string.Equals(doc.Root?.Name.LocalName, "svg", StringComparison.OrdinalIgnoreCase)) return null;
            doc.Nodes().OfType<XProcessingInstruction>().ToList().ForEach(p => p.Remove());
            doc.Descendants().Where(e => SvgDrops.Contains(e.Name.LocalName)).ToList().ForEach(e => { if (e.Parent is not null) e.Remove(); });
            foreach (var e in doc.Descendants().ToList())
            {
                foreach (var a in e.Attributes().Where(a => !a.IsNamespaceDeclaration).ToList())
                {
                    var v = Regex.Replace(a.Value, @"[\s\x00-\x1f]+", "");
                    var bad = a.Name.LocalName.StartsWith("on", StringComparison.OrdinalIgnoreCase) || v.Contains("javascript:", StringComparison.OrdinalIgnoreCase)
                        || (a.Name.LocalName is "href" or "src" && !(v.StartsWith('#') || Regex.IsMatch(v, "^data:image/(png|jpe?g|gif|webp);", RegexOptions.IgnoreCase)))
                        || Regex.IsMatch(v, @"url\([""']?(?!#)", RegexOptions.IgnoreCase);
                    if (bad) a.Remove();
                }
                // SMIL can rewrite href
                if (e.Name.LocalName is "set" or "animate" && (e.Attribute("attributeName")?.Value.EndsWith("href", StringComparison.OrdinalIgnoreCase) ?? false) && e.Parent is not null) e.Remove();
                else if (e.Name.LocalName == "style" && Regex.IsMatch(e.Value, @"@import|url\(\s*[""']?(?!#)|javascript:|\\", RegexOptions.IgnoreCase)) e.Value = "";
            }
            return System.Text.Encoding.UTF8.GetBytes(doc.Root!.ToString(SaveOptions.DisableFormatting));
        }
        catch (XmlException) { return null; }
    }
}
