using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace Webby;

// opens a stranger's page with its scripts running, in a private profile with nothing of the user's in it
public sealed class SafeBrowser : IDisposable
{
    public const string ShotHost = "capture.invalid";
    private const int Wide = 1440, Tall = 900;
    private const long CacheLimit = 300_000_000;

    private readonly SafeProxy _proxy = new();
    private readonly WebView2 _web = new() { DefaultBackgroundColor = System.Drawing.Color.White };
    private readonly Window _window;
    private readonly Border _bar;
    private readonly string _home = Path.Combine(Bridge.DataDir, "ImportBrowser");
    private readonly Dictionary<string, (byte[] Data, string Type)> _files = [];
    private readonly Dictionary<string, string> _moved = [];
    private readonly Dictionary<string, (byte[] Data, string Type)> _rest = []; // scripts and data, only kept for running copies
    private readonly HashSet<string> _parts = [];
    private long _cached;
    private int _shots;
    private int _world;
    private bool _gone;
    private string _main = "";
    private int _status;
    private TaskCompletionSource<bool>? _use;

    private SafeBrowser(Window owner)
    {
        var use = new Button { Content = "Use this page", Padding = new Thickness(16, 6, 16, 6), Margin = new Thickness(12, 0, 0, 0), IsDefault = false };
        use.Click += (_, _) => _use?.TrySetResult(true);
        var row = new DockPanel { Margin = new Thickness(14, 10, 14, 10), LastChildFill = true };
        DockPanel.SetDock(use, Dock.Right);
        row.Children.Add(use);
        row.Children.Add(new TextBlock { Text = "Get the page looking the way you want it: close any messages and let the intro finish. Then choose Use this page.", VerticalAlignment = VerticalAlignment.Center, TextWrapping = TextWrapping.Wrap });
        _bar = new Border { Child = row, Background = Brushes.WhiteSmoke, Visibility = Visibility.Collapsed };
        var dock = new DockPanel();
        DockPanel.SetDock(_bar, Dock.Top);
        dock.Children.Add(_bar);
        dock.Children.Add(_web);
        _window = new Window { Owner = owner, Title = "Bring in a site", Content = dock, ShowInTaskbar = false, ShowActivated = false, WindowStyle = WindowStyle.None, ResizeMode = ResizeMode.NoResize, WindowStartupLocation = WindowStartupLocation.Manual };
        _window.Closing += (_, e) => { if (_gone) return; e.Cancel = true; _use?.TrySetResult(false); };
        Hide();
    }

    private void Hide()
    {
        Quiet.NoFocus(_window, true);
        _bar.Visibility = Visibility.Collapsed;
        _window.WindowState = WindowState.Normal;
        _window.WindowStyle = WindowStyle.None;
        (_window.Width, _window.Height) = (Wide, Tall);
        (_window.Left, _window.Top) = (SystemParameters.VirtualScreenLeft - Wide - 2000, SystemParameters.VirtualScreenTop);
    }

    public static async Task<SafeBrowser> StartAsync(Window owner)
    {
        var b = new SafeBrowser(owner);
        try { await b.InitAsync(); return b; } catch { b.Dispose(); throw; }
    }

    private async Task InitAsync()
    {
        try { if (Directory.Exists(_home)) Directory.Delete(_home, true); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        // this variable would replace the arguments below
        const string over = "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS";
        var was = Environment.GetEnvironmentVariable(over);
        Environment.SetEnvironmentVariable(over, null);
        try
        {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(_home, Guid.NewGuid().ToString("N")), new CoreWebView2EnvironmentOptions(
                $"--proxy-server=http://127.0.0.1:{_proxy.Port} --proxy-bypass-list=<-loopback> --force-webrtc-ip-handling-policy=disable_non_proxied_udp --disable-quic --mute-audio "
                + "--autoplay-policy=no-user-gesture-required --disable-features=CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling"));
            _window.Show();
            var o = env.CreateCoreWebView2ControllerOptions();
            o.IsInPrivateModeEnabled = true;
            await _web.EnsureCoreWebView2Async(env, o);
        }
        finally { Environment.SetEnvironmentVariable(over, was); }

        var core = _web.CoreWebView2;
        var s = core.Settings;
        s.IsWebMessageEnabled = s.AreHostObjectsAllowed = s.AreDefaultScriptDialogsEnabled = s.AreDevToolsEnabled = s.AreDefaultContextMenusEnabled = false;
        s.IsPasswordAutosaveEnabled = s.IsGeneralAutofillEnabled = s.IsStatusBarEnabled = s.AreBrowserAcceleratorKeysEnabled = false;
        core.IsMuted = true;
        core.Profile.PreferredColorScheme = CoreWebView2PreferredColorScheme.Light;
        core.PermissionRequested += (_, e) => { e.State = CoreWebView2PermissionState.Deny; e.Handled = true; };
        core.DownloadStarting += (_, e) => { e.Cancel = true; e.Handled = true; };
        core.NewWindowRequested += (_, e) => e.Handled = true;
        core.LaunchingExternalUriScheme += (_, e) => e.Cancel = true;
        core.BasicAuthenticationRequested += (_, e) => e.Cancel = true;
        core.ClientCertificateRequested += (_, e) => { e.Cancel = true; e.Handled = true; };
        core.ServerCertificateErrorDetected += (_, e) => e.Action = CoreWebView2ServerCertificateErrorAction.Cancel;
        core.NavigationStarting += (_, e) => { if (!Web(e.Uri)) e.Cancel = true; };
        core.FrameNavigationStarting += (_, e) => { if (!Web(e.Uri) && !e.Uri.StartsWith("about:")) e.Cancel = true; };
        core.WebResourceResponseReceived += KeepFile;
        await core.AddScriptToExecuteOnDocumentCreatedAsync("{const a=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){return a.call(this,{...o,mode:'open'})}}");

        // refuse to go on unless traffic really runs through the proxy
        await GoAsync($"http://{SafeProxy.CheckHost}/", 15);
        if (JsonSerializer.Deserialize<string>(await core.ExecuteScriptAsync("document.body.innerText"))?.Trim() != _proxy.Nonce) throw new InvalidOperationException("The import browser couldn't start safely.");
    }

    private static bool Web(string uri) => Uri.TryCreate(uri, UriKind.Absolute, out var u) && u.Scheme is "http" or "https" && u.UserInfo == "";

    private async void KeepFile(object? sender, CoreWebView2WebResourceResponseReceivedEventArgs e)
    {
        try
        {
            var url = e.Request.Uri;
            var code = e.Response.StatusCode;
            if (url == _main) _status = code;
            var h = e.Response.Headers;
            if (code is 301 or 302 or 303 or 307 or 308 && h.Contains("Location")) { if (Uri.TryCreate(new Uri(url), h.GetHeader("Location"), out var to)) lock (_files) _moved[url] = to.AbsoluteUri; if (url == _main && _moved.TryGetValue(url, out var m)) _main = m; return; }
            if (e.Request.Method != "GET") return;
            if (code == 206) { lock (_files) _parts.Add(url); return; }
            if (code != 200 || _files.ContainsKey(url) || _rest.ContainsKey(url)) return;
            var type = (h.Contains("Content-Type") ? h.GetHeader("Content-Type") : "").Split(';')[0].Trim().ToLowerInvariant();
            var plain = (type.StartsWith("image/") || type.StartsWith("font/") || type.Contains("font") || type == "text/css" || type.StartsWith("video/") || type is "application/octet-stream" or "binary/octet-stream");
            if (h.Contains("Content-Length") && long.TryParse(h.GetHeader("Content-Length"), out var size) && size > 40_000_000) return;
            using var body = await e.Response.GetContentAsync();
            if (body is null || _gone) return;
            using var m2 = new MemoryStream();
            await body.CopyToAsync(m2);
            if (m2.Length == 0 || m2.Length > 60_000_000 || _cached + m2.Length > CacheLimit) return;
            _cached += m2.Length;
            lock (_files) (plain ? _files : _rest)[url] = (m2.ToArray(), type);
        }
        catch (Exception x) when (x is System.Runtime.InteropServices.COMException or IOException or InvalidOperationException or UriFormatException or ArgumentException) { }
    }

    public List<(string Url, byte[] Data, string Type)> Everything()
    {
        lock (_files) return [.. _files.Concat(_rest).Where(f => !f.Key.StartsWith($"https://{ShotHost}/")).Select(f => (f.Key, f.Value.Data, f.Value.Type))];
    }

    // carries on from a browser that a bad page brought down
    public void Take(SafeBrowser old)
    {
        lock (_files) lock (old._files)
        {
            foreach (var (k, v) in old._files) _files.TryAdd(k, v);
            foreach (var (k, v) in old._rest) _rest.TryAdd(k, v);
            foreach (var (k, v) in old._moved) _moved.TryAdd(k, v);
            _parts.UnionWith(old._parts);
            _shots = old._shots;
        }
    }

    public List<string> Parts() { lock (_files) return [.. _parts.Where(u => !_files.ContainsKey(u) && !_rest.ContainsKey(u))]; }

    public void Add(string url, byte[] data, string type) { lock (_files) { _rest[url] = (data, type); _parts.Remove(url); } }

    public (byte[] Data, string Type)? Any(string url) { if (File(url) is { } f) return f; lock (_files) return _rest.TryGetValue(url, out var r) ? r : null; }

    public (byte[] Data, string Type)? File(string url)
    {
        lock (_files)
        {
            for (var i = 0; i < 6; i++) { if (_files.TryGetValue(url, out var f)) return f; if (!_moved.TryGetValue(url, out var to)) return null; url = to; }
            return null;
        }
    }

    private async Task GoAsync(string url, int seconds)
    {
        var core = _web.CoreWebView2;
        var done = new TaskCompletionSource<CoreWebView2WebErrorStatus>();
        ulong id = 0;
        void Start(object? s, CoreWebView2NavigationStartingEventArgs e) => id = e.NavigationId;
        void Ready(object? s, CoreWebView2DOMContentLoadedEventArgs e) { if (e.NavigationId == id) done.TrySetResult(CoreWebView2WebErrorStatus.Unknown); }
        void End(object? s, CoreWebView2NavigationCompletedEventArgs e) { if (e.NavigationId == id && !e.IsSuccess && e.HttpStatusCode == 0) done.TrySetResult(e.WebErrorStatus); else if (e.NavigationId == id) done.TrySetResult(CoreWebView2WebErrorStatus.Unknown); }
        core.NavigationStarting += Start; core.DOMContentLoaded += Ready; core.NavigationCompleted += End;
        try
        {
            (_main, _status) = (new Uri(url).AbsoluteUri, 0);
            core.Navigate(url);
            if (await Task.WhenAny(done.Task, Task.Delay(seconds * 1000)) != done.Task) throw new InvalidOperationException($"{new Uri(url).Host} took too long to answer.");
            if (await done.Task is not (CoreWebView2WebErrorStatus.Unknown or CoreWebView2WebErrorStatus.OperationCanceled)) throw new InvalidOperationException($"{new Uri(url).Host} couldn't be opened.");
            var at = core.ExecuteScriptAsync("location.protocol");
            if (await Task.WhenAny(at, Task.Delay(8000)) == at && (await at).Contains("chrome-error")) throw new InvalidOperationException($"{new Uri(url).Host} couldn't be opened.");
        }
        finally { core.NavigationStarting -= Start; core.DOMContentLoaded -= Ready; core.NavigationCompleted -= End; }
    }

    private async Task<JsonNode?> AskAsync(string method, object args, int seconds = 20)
    {
        var t = _web.CoreWebView2.CallDevToolsProtocolMethodAsync(method, JsonSerializer.Serialize(args));
        if (await Task.WhenAny(t, Task.Delay(seconds * 1000)) != t) throw new InvalidOperationException("That page keeps the browser too busy to read it.");
        return JsonNode.Parse(await t);
    }

    // its own world, so the page can't tamper with the functions the capture relies on
    private async Task<JsonNode?> RunAsync(string code, int seconds)
    {
        for (var again = 0; ; again++)
        {
            try
            {
                if (_world == 0)
                {
                    var frame = (await AskAsync("Page.getFrameTree", new { }))!["frameTree"]!["frame"]!["id"]!.GetValue<string>();
                    _world = (await AskAsync("Page.createIsolatedWorld", new { frameId = frame, worldName = "webby" }))!["executionContextId"]!.GetValue<int>();
                    var js = await System.IO.File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "ui", "js", "capture.js"));
                    await AskAsync("Runtime.evaluate", new { expression = js, contextId = _world });
                }
                var r = await AskAsync("Runtime.evaluate", new { expression = code, contextId = _world, awaitPromise = true, returnByValue = true }, seconds);
                if (r!["exceptionDetails"] is { } bad) throw new InvalidOperationException("Reading the page failed: " + (bad["exception"]?["description"]?.GetValue<string>().Split('\n')[0] ?? "unknown error"));
                return r["result"]?["value"];
            }
            catch (System.Runtime.InteropServices.COMException) when (again < 2) { _world = 0; await Task.Delay(800); } // the page moved on by itself
            catch (ArgumentException) when (again < 2) { _world = 0; await Task.Delay(800); }
        }
    }

    public async Task<JsonObject> OpenAsync(string url, bool show)
    {
        if (!Web(url)) throw new InvalidOperationException("That address isn't valid.");
        _world = 0;
        var size = new { width = Wide, height = Tall, deviceScaleFactor = 1, mobile = false };
        if (show && Quiet.Testing) { await GoAsync(url, 40); await AskAsync("Emulation.setDeviceMetricsOverride", size); }
        else if (show)
        {
            _use = new TaskCompletionSource<bool>();
            await AskAsync("Emulation.clearDeviceMetricsOverride", new { });
            var area = SystemParameters.WorkArea;
            _window.WindowStyle = WindowStyle.SingleBorderWindow;
            _bar.Visibility = Visibility.Visible;
            (_window.Width, _window.Height) = (Math.Min(1300, area.Width - 60), Math.Min(860, area.Height - 60));
            (_window.Left, _window.Top) = (area.Left + (area.Width - _window.Width) / 2, area.Top + (area.Height - _window.Height) / 2);
            Quiet.NoFocus(_window, false);
            _window.Activate();
            try { await GoAsync(url, 40); } catch (InvalidOperationException) { Hide(); throw; }
            var ok = await _use.Task;
            Hide();
            _world = 0;
            if (!ok) throw new InvalidOperationException("Nothing was brought in.");
            await AskAsync("Emulation.setDeviceMetricsOverride", size);
        }
        else
        {
            await AskAsync("Emulation.setDeviceMetricsOverride", size);
            await GoAsync(url, 40);
        }
        if (!show && (_status == 404 || _status >= 500)) throw new InvalidOperationException($"{new Uri(url).Host} answered with error {_status}.");
        await RunAsync("webbyCapture.settle()", 40);
        var still = (await AskAsync("Page.captureScreenshot", new { format = "webp", quality = 82 }))?["data"]?.GetValue<string>();
        var shots = await RunAsync("webbyCapture.prepare()", 60) as JsonArray ?? [];
        var names = new JsonObject();
        var scenes = (await RunAsync("webbyCapture.plan()", 70))?.GetValue<int>() ?? 0;
        for (var n = 0; n < scenes; n++)
        {
            if (await RunAsync($"webbyCapture.scene({n})", 20) is null) break;
            var pic = (await AskAsync("Page.captureScreenshot", new { format = "webp", quality = 88 }))?["data"]?.GetValue<string>();
            if (pic is not null) names[$"s{n}"] = Keep(Convert.FromBase64String(pic), "image/webp");
        }
        foreach (var n in shots.Select(x => x!.GetValue<int>()).Take(scenes > 2 ? 0 : 16))
        {
            if (await RunAsync($"webbyCapture.frame({n})", 10) is not JsonObject r) continue;
            double At(string k) => r[k]!.GetValue<double>();
            await AskAsync("Emulation.setDefaultBackgroundColorOverride", new { color = new { r = 0, g = 0, b = 0, a = 0 } });
            var pic = (await AskAsync("Page.captureScreenshot", new { format = "png", clip = new { x = At("x"), y = At("y"), width = At("w"), height = At("h"), scale = 1 } }))?["data"]?.GetValue<string>();
            await AskAsync("Emulation.setDefaultBackgroundColorOverride", new { });
            if (pic is not null) names[n.ToString()] = Keep(Convert.FromBase64String(pic), "image/png");
        }
        var json = (await RunAsync($"webbyCapture.snapshot({names.ToJsonString()})", 40))?.GetValue<string>() ?? throw new InvalidOperationException("The page came back empty.");
        if (json.Length > 40_000_000) throw new InvalidOperationException("That page is too large to bring in.");
        var page = JsonNode.Parse(json)!.AsObject();
        var data = new JsonObject();
        foreach (var (k, v) in page["data"] as JsonObject ?? [])
        {
            var text = v!.GetValue<string>();
            var cut = text.IndexOf(',');
            try { data[k] = Keep(text[..cut].Contains(";base64") ? Convert.FromBase64String(text[(cut + 1)..]) : Encoding.UTF8.GetBytes(Uri.UnescapeDataString(text[(cut + 1)..])), ""); } catch (Exception e) when (e is FormatException or ArgumentOutOfRangeException) { }
        }
        page["data"] = data;
        page["status"] = _status;
        page["main"] = _main;
        if (still is not null) page["still"] = Keep(Convert.FromBase64String(still), "image/webp");
        return page;
    }

    private string Keep(byte[] data, string type)
    {
        var url = $"https://{ShotHost}/picture-{++_shots}";
        lock (_files) _files[url] = (data, type);
        return url;
    }

    public void Dispose()
    {
        if (_gone) return;
        _gone = true;
        _use?.TrySetResult(false);
        _web.Dispose();
        _window.Close();
        _proxy.Dispose();
    }
}
