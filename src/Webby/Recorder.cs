using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Windows;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace Webby;

// a hidden page whose clock only moves when told to, so every frame of a video is exact
public sealed class Recorder : IDisposable
{
    private readonly WebView2 _web = new() { DefaultBackgroundColor = System.Drawing.Color.White };
    private readonly Window _window;
    private int _wide, _tall;
    private bool _gone;

    private Recorder(Window owner)
    {
        _window = new Window { Owner = owner, Title = "Making a video", Content = _web, Width = 900, Height = 700, ShowInTaskbar = false, ShowActivated = false, WindowStyle = WindowStyle.None, ResizeMode = ResizeMode.NoResize, WindowStartupLocation = WindowStartupLocation.Manual };
        _window.Closing += (_, e) => e.Cancel = !_gone;
        Quiet.NoFocus(_window, true, 0x80);
        (_window.Left, _window.Top) = (SystemParameters.VirtualScreenLeft - 4000, SystemParameters.VirtualScreenTop);
    }

    public static async Task<Recorder> StartAsync(Window owner, string site, string page, int wide, int tall, double scale)
    {
        var r = new Recorder(owner) { _wide = wide, _tall = tall };
        try { await r.InitAsync(site, page, scale); return r; } catch { r.Dispose(); throw; }
    }

    private async Task InitAsync(string site, string page, double scale)
    {
        // this variable would replace the arguments below
        const string over = "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS";
        var was = Environment.GetEnvironmentVariable(over);
        Environment.SetEnvironmentVariable(over, null);
        try
        {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Bridge.DataDir, "VideoBrowser"), new CoreWebView2EnvironmentOptions(
                "--mute-audio --autoplay-policy=no-user-gesture-required --disable-features=CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling"));
            _window.Show();
            var o = env.CreateCoreWebView2ControllerOptions();
            o.IsInPrivateModeEnabled = true;
            await _web.EnsureCoreWebView2Async(env, o);
        }
        finally { Environment.SetEnvironmentVariable(over, was); }
        var core = _web.CoreWebView2;
        var s = core.Settings;
        s.IsWebMessageEnabled = s.AreHostObjectsAllowed = s.AreDefaultScriptDialogsEnabled = s.AreDefaultContextMenusEnabled = false;
        core.IsMuted = true;
        core.PermissionRequested += (_, e) => { e.State = CoreWebView2PermissionState.Deny; e.Handled = true; };
        core.DownloadStarting += (_, e) => { e.Cancel = true; e.Handled = true; };
        core.NewWindowRequested += (_, e) => e.Handled = true;
        core.LaunchingExternalUriScheme += (_, e) => e.Cancel = true;
        core.NavigationStarting += (_, e) => { if (!e.Uri.StartsWith($"https://{MainWindow.PreviewHost}/")) e.Cancel = true; };
        core.SetVirtualHostNameToFolderMapping(MainWindow.PreviewHost, site, CoreWebView2HostResourceAccessKind.Allow);
        await core.AddScriptToExecuteOnDocumentCreatedAsync(await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "ui", "runtime", "webby-clock.js")));
        await Tools("Emulation.setDeviceMetricsOverride", new JsonObject { ["width"] = _wide, ["height"] = _tall, ["deviceScaleFactor"] = scale, ["mobile"] = false });
        await Tools("Emulation.setScrollbarsHidden", new JsonObject { ["hidden"] = true });
        await Tools("Emulation.setEmulatedMedia", new JsonObject { ["features"] = new JsonArray(new JsonObject { ["name"] = "prefers-reduced-motion", ["value"] = "no-preference" }, new JsonObject { ["name"] = "prefers-color-scheme", ["value"] = "light" }) });
        var loaded = new TaskCompletionSource<bool>();
        core.NavigationCompleted += (_, e) => loaded.TrySetResult(e.IsSuccess);
        core.Navigate($"https://{MainWindow.PreviewHost}/{page}");
        if (await Task.WhenAny(loaded.Task, Task.Delay(45000)) != loaded.Task || !await loaded.Task) throw new InvalidOperationException("The page didn't open for recording.");
        await Run("webbyClock.ready()");
    }

    private Task<string> Tools(string method, JsonObject args) => _web.CoreWebView2.CallDevToolsProtocolMethodAsync(method, args.ToJsonString());

    private async Task<JsonNode?> Run(string code)
    {
        var call = Tools("Runtime.evaluate", new JsonObject { ["expression"] = code, ["awaitPromise"] = true, ["returnByValue"] = true });
        if (await Task.WhenAny(call, Task.Delay(30000)) != call) throw new InvalidOperationException("The page stopped answering.");
        var r = JsonNode.Parse(await call);
        if (r?["exceptionDetails"] is { } bad) throw new InvalidOperationException(bad["exception"]?["description"]?.ToString() ?? "The page had a problem.");
        return r?["result"]?["value"]?.DeepClone();
    }

    public async Task<int> HeightAsync() => (await Run("Math.max(0, document.documentElement.scrollHeight - innerHeight)"))?.GetValue<int>() ?? 0;

    // how far to scroll so an element sits in the middle
    public async Task<int> SpotAsync(string id) => (await Run($"(()=>{{const e=document.getElementById({JsonSerializer.Serialize(id)})||document.getElementsByClassName({JsonSerializer.Serialize(id)})[0];if(!e)return 0;const r=e.getBoundingClientRect(),y=r.top+scrollY-Math.max(0,(innerHeight-r.height)/2);return Math.round(Math.max(0,Math.min(y,document.documentElement.scrollHeight-innerHeight)))}})()"))?.GetValue<int>() ?? 0;

    // moves the clock on, and gives back the picture as a jpeg in base64
    public async Task<string> FrameAsync(double ms, double? scroll)
    {
        await Run($"webbyClock.step({JsonSerializer.Serialize(ms)}, {(scroll is { } y ? JsonSerializer.Serialize(y) : "null")})");
        var shot = JsonNode.Parse(await Tools("Page.captureScreenshot", new JsonObject { ["format"] = "jpeg", ["quality"] = 95, ["optimizeForSpeed"] = true }));
        return shot!["data"]!.GetValue<string>();
    }

    public void Dispose()
    {
        if (_gone) return;
        _gone = true;
        _web.Dispose();
        _window.Close();
    }
}
