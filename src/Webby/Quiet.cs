using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;

namespace Webby;

// windows that must not take focus: the hidden import browser, and test runs
public static class Quiet
{
    public static readonly bool Testing = Environment.GetEnvironmentVariable("WEBBY_TEST") is not null;

    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] private static extern nint Get(nint window, int index);
    [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] private static extern nint Set(nint window, int index, nint value);

    public static void NoFocus(Window w, bool on, nint also = 0)
    {
        const int extended = -20;
        var style = 0x08000000 | also;
        var h = new WindowInteropHelper(w).EnsureHandle();
        Set(h, extended, on ? Get(h, extended) | style : Get(h, extended) & ~style);
    }

    public static void Away(Window w)
    {
        w.ShowActivated = false;
        w.WindowStartupLocation = WindowStartupLocation.Manual;
        (w.Left, w.Top) = (SystemParameters.VirtualScreenLeft - 4000, SystemParameters.VirtualScreenTop);
        // a tool window stays out of the taskbar and can still be asked to close
        NoFocus(w, true, 0x80);
    }
}
