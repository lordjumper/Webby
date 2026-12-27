using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using Microsoft.Web.WebView2.Core;

namespace Webby;

public partial class MainWindow : Window
{
    public const string AppHost = "app.webby.example";
    public const string ProjectHost = "project.webby.example";
    public const string PreviewHost = "preview.webby.example";

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

    private readonly Bridge _bridge;
    private bool _readyToClose;

    public MainWindow()
    {
        InitializeComponent();
        if (Quiet.Testing) Quiet.Away(this);
        Tidy.Start();
        Updates.Leftovers();
        _bridge = new Bridge(this);
        SourceInitialized += (_, _) => ApplyTheme(_bridge.IsDark());
        Loaded += async (_, _) => await InitAsync();
        Closing += OnClosing;
        StateChanged += (_, _) => Rest(WindowState == WindowState.Minimized);
    }

    // minimised, it stops drawing and gives back what memory it can
    private void Rest(bool on)
    {
        if (Web.CoreWebView2 is not { } core) return;
        Web.Visibility = on ? Visibility.Hidden : Visibility.Visible;
        core.MemoryUsageTargetLevel = on ? CoreWebView2MemoryUsageTargetLevel.Low : CoreWebView2MemoryUsageTargetLevel.Normal;
        if (!on && IsActive) Web.Focus();
    }

    private async Task InitAsync()
    {
        try
        {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Bridge.DataDir, "WebView2"), new CoreWebView2EnvironmentOptions($"--disk-cache-size={Tidy.CacheLimit}"));
            await Web.EnsureCoreWebView2Async(env);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            MessageBox.Show(this, "Webby needs the Microsoft Edge WebView2 Runtime, which is missing on this PC.\n\nInstall it from https://developer.microsoft.com/microsoft-edge/webview2 and start Webby again.", "Webby");
            _readyToClose = true;
            Close();
            return;
        }

        var core = Web.CoreWebView2;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsZoomControlEnabled = false;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.Settings.IsPasswordAutosaveEnabled = false;
        core.Settings.IsGeneralAutofillEnabled = false;
        core.SetVirtualHostNameToFolderMapping(AppHost, Path.Combine(AppContext.BaseDirectory, "ui"), CoreWebView2HostResourceAccessKind.Allow);
        Directory.CreateDirectory(Bridge.PreviewDir);
        core.SetVirtualHostNameToFolderMapping(PreviewHost, Bridge.PreviewDir, CoreWebView2HostResourceAccessKind.Allow);

        // virtual host mappings don't apply to pages that are already loaded
        core.AddWebResourceRequestedFilter($"https://{ProjectHost}/*", CoreWebView2WebResourceContext.All, CoreWebView2WebResourceRequestSourceKinds.All);
        core.AddWebResourceRequestedFilter($"https://{Plugins.Host}/*", CoreWebView2WebResourceContext.All, CoreWebView2WebResourceRequestSourceKinds.All);
        core.WebResourceRequested += ServeProjectFile;

        core.WebMessageReceived += OnMessage;
        core.NavigationStarting += (_, e) =>
        {
            if (!e.Uri.StartsWith($"https://{AppHost}/")) { e.Cancel = true; Bridge.OpenUrl(e.Uri); }
        };
        core.NewWindowRequested += (_, e) => { e.Handled = true; Bridge.OpenUrl(e.Uri); };
        core.FrameCreated += (_, e) => Watch(e.Frame);
        core.ProcessFailed += (_, e) =>
        {
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) core.Reload();
        };
        core.Navigate($"https://{AppHost}/index.html");
    }

    // a second lock on copied pages and plugins; the first is the policy in live.html and plugin.html, which stops requests before they are made
    private static void Watch(CoreWebView2Frame frame)
    {
        var copied = false;
        frame.FrameCreated += (_, e) => Watch(e.Frame);
        frame.PermissionRequested += (_, e) => { if (copied) { e.State = CoreWebView2PermissionState.Deny; e.Handled = true; } };
        frame.NavigationStarting += (_, e) =>
        {
            var live = Uri.TryCreate(e.Uri, UriKind.Absolute, out var u) && u.Host == ProjectHost && System.Text.RegularExpressions.Regex.IsMatch(u.AbsolutePath, "^/(~[0-9]+/)?live/");
            if (live || (u?.Host == Plugins.Host && !copied)) copied = true;
            else if (copied && e.Uri != "about:blank") e.Cancel = true;
        };
    }

    private void ServeProjectFile(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        var env = Web.CoreWebView2.Environment;
        const string cors = "Access-Control-Allow-Origin: *\r\nCache-Control: no-store\r\n";
        if (Uri.TryCreate(e.Request.Uri, UriKind.Absolute, out var asked) && asked.Host == Plugins.Host)
        {
            var (body, rules) = _bridge.Plugins.Serve(Uri.UnescapeDataString(asked.AbsolutePath));
            e.Response = env.CreateWebResourceResponse(body, body is null ? 404 : 200, body is null ? "Not Found" : "OK", rules);
            return;
        }
        try
        {
            var file = _bridge.ProjectAsset(Uri.UnescapeDataString(new Uri(e.Request.Uri).AbsolutePath));
            if (file is null) { e.Response = env.CreateWebResourceResponse(null, 404, "Not Found", cors); return; }
            var fs = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            var head = $"{cors}Content-Type: {StaticServer.TypeOf(file)}\r\nAccept-Ranges: bytes";
            var range = e.Request.Headers.Contains("Range") ? e.Request.Headers.GetHeader("Range") : null;
            if (StaticServer.ParseRange(range, fs.Length) is not var (start, end)) { e.Response = env.CreateWebResourceResponse(fs, 200, "OK", head); return; }
            // range requests for video
            end = Math.Min(end, start + 4 * 1024 * 1024 - 1);
            var buf = new byte[end - start + 1];
            using (fs) { fs.Position = start; fs.ReadExactly(buf); e.Response = env.CreateWebResourceResponse(new MemoryStream(buf), 206, "Partial Content", $"{head}\r\nContent-Range: bytes {start}-{end}/{fs.Length}"); }
        }
        catch (IOException) { e.Response = env.CreateWebResourceResponse(null, 404, "Not Found", cors); }
    }

    private async void OnMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        // ignore messages from anything but the editor
        if (!e.Source.StartsWith($"https://{AppHost}/")) return;
        var msg = JsonNode.Parse(e.WebMessageAsJson)!;
        var id = msg["id"]?.GetValue<int>() ?? 0;
        var reply = new JsonObject { ["id"] = id };
        try
        {
            var dropped = e.AdditionalObjects?.OfType<CoreWebView2File>().Select(f => f.Path).ToList() ?? [];
            var result = await _bridge.CallAsync(msg["method"]!.GetValue<string>(), msg["args"] as JsonObject ?? [], dropped);
            reply["result"] = result is JsonNode n ? n : JsonSerializer.SerializeToNode(result, Bridge.Json);
        }
        catch (Exception ex)
        {
            reply["error"] = ex.Message;
        }
        Web.CoreWebView2?.PostWebMessageAsJson(reply.ToJsonString());
    }

    public void Tell(JsonObject message) => Dispatcher.BeginInvoke(() => Web.CoreWebView2?.PostWebMessageAsJson(message.ToJsonString()));

    private async void OnClosing(object? sender, CancelEventArgs e)
    {
        if (_readyToClose || Web.CoreWebView2 is null) return;
        e.Cancel = true;
        try
        {
            var flush = Web.CoreWebView2.CallDevToolsProtocolMethodAsync("Runtime.evaluate",
                """{"expression":"window.webbyFlush ? window.webbyFlush() : true","awaitPromise":true,"returnByValue":true}""");
            if (await Task.WhenAny(flush, Task.Delay(4000)) == flush)
            {
                var res = JsonNode.Parse(await flush);
                if (res?["exceptionDetails"] is not null &&
                    MessageBox.Show(this, "Your latest changes could not be saved. Close anyway?", "Webby", MessageBoxButton.YesNo, MessageBoxImage.Warning) != MessageBoxResult.Yes)
                    return;
            }
        }
        catch { }
        _readyToClose = true;
        _bridge.Dispose();
        Tidy.Finish();
        _ = Dispatcher.BeginInvoke(Close);
    }

    public void ApplyTheme(bool dark)
    {
        var hwnd = new WindowInteropHelper(this).Handle;
        if (hwnd == IntPtr.Zero) return;
        int d = dark ? 1 : 0;
        int caption = dark ? 0x001A1918 : 0x00FFFFFF; // COLORREF is BGR
        DwmSetWindowAttribute(hwnd, 20, ref d, 4);
        DwmSetWindowAttribute(hwnd, 35, ref caption, 4);
        var c = dark ? Color.FromRgb(0x18, 0x19, 0x1A) : Colors.White;
        Background = new SolidColorBrush(c);
        Web.DefaultBackgroundColor = System.Drawing.Color.FromArgb(c.R, c.G, c.B);
    }
}
