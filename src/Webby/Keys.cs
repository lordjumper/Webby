using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;

namespace Webby;

// tokens are encrypted with DPAPI for the current user
public static class Keys
{
    public sealed record Service(string Name, string Page, string Steps);
    public static readonly Dictionary<string, Service> Services = new()
    {
        ["vercel"] = new("Vercel", "https://vercel.com/account/settings/tokens", "Create a token on Vercel with an expiry date, then paste it here."),
        ["netlify"] = new("Netlify", "https://app.netlify.com/user/applications#personal-access-tokens", "Create a personal access token on Netlify with an expiry date, then paste it here."),
        ["figma"] = new("Figma", "https://www.figma.com/settings", "In Figma, open Settings, then Security, and generate a token. It only needs to read file content."),
    };
    private static readonly byte[] Purpose = Encoding.UTF8.GetBytes("Webby access token v1");
    private static string PathOf(string service) => Services.ContainsKey(service) ? Path.Combine(Bridge.DataDir, "keys", service + ".bin") : throw new InvalidOperationException("Unknown service.");

    public static bool Has(string service) => File.Exists(PathOf(service));

    public static string Get(string service)
    {
        try { return Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(PathOf(service)), Purpose, DataProtectionScope.CurrentUser)); }
        catch (Exception e) when (e is IOException or CryptographicException) { throw new InvalidOperationException($"Connect to {Services[service].Name} first."); }
    }

    public static void Set(string service, string token)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(PathOf(service))!);
        File.WriteAllBytes(PathOf(service), ProtectedData.Protect(Encoding.UTF8.GetBytes(token), Purpose, DataProtectionScope.CurrentUser));
    }

    public static void Forget(string service) { if (Has(service)) File.Delete(PathOf(service)); }

    public static string? Ask(Window owner, string service)
    {
        if (Environment.GetEnvironmentVariable("WEBBY_TEST") is not null) return Environment.GetEnvironmentVariable("WEBBY_TEST_TOKEN");
        var s = Services[service];
        var box = new PasswordBox { Padding = new Thickness(8, 7, 8, 7), Margin = new Thickness(0, 14, 0, 6), FontSize = 14 };
        System.Windows.Automation.AutomationProperties.SetName(box, $"{s.Name} token");
        var ok = new Button { Content = "Connect", IsDefault = true, IsEnabled = false, MinWidth = 92, Padding = new Thickness(12, 6, 12, 6) };
        var cancel = new Button { Content = "Cancel", IsCancel = true, MinWidth = 92, Padding = new Thickness(12, 6, 12, 6), Margin = new Thickness(0, 0, 8, 0) };
        var link = new Hyperlink(new Run($"Open {s.Name} to make one"));
        link.Click += (_, _) => Bridge.OpenUrl(s.Page);
        var win = new Window
        {
            Title = $"Connect to {s.Name}", Owner = owner, Width = 440, SizeToContent = SizeToContent.Height, ResizeMode = ResizeMode.NoResize, WindowStartupLocation = WindowStartupLocation.CenterOwner, ShowInTaskbar = false, FontSize = 14,
            Content = new StackPanel
            {
                Margin = new Thickness(22),
                Children =
                {
                    new TextBlock { Text = s.Steps, TextWrapping = TextWrapping.Wrap }, new TextBlock(link) { Margin = new Thickness(0, 8, 0, 0) }, box,
                    new TextBlock { Text = "Windows encrypts it on this PC. It never goes into your project or your site.", TextWrapping = TextWrapping.Wrap, Opacity = 0.7, FontSize = 12.5 },
                    new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right, Margin = new Thickness(0, 18, 0, 0), Children = { cancel, ok } },
                },
            },
        };
        box.PasswordChanged += (_, _) => ok.IsEnabled = box.Password.Trim().Length > 0;
        ok.Click += (_, _) => win.DialogResult = true;
        win.Loaded += (_, _) => box.Focus();
        return win.ShowDialog() == true ? box.Password.Trim() : null;
    }
}
