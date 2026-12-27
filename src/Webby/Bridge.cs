using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.VisualBasic.FileIO;
using Microsoft.Win32;

namespace Webby;

public sealed class Bridge(MainWindow window) : IDisposable
{
    private const string OldName = "site.webby"; // what every project was called before 1.4.0
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    public static string DataDir => Environment.GetEnvironmentVariable("WEBBY_DATA_DIR") is { Length: > 0 } d
        ? d : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Webby");
    public static string PreviewDir => Path.Combine(DataDir, "Preview");
    private static string SettingsPath => Path.Combine(DataDir, "settings.json");
    private static string DefaultProjectsDir => Folders.Projects;

    private static readonly Dictionary<string, string[]> Kinds = new()
    {
        ["images"] = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".svg", ".ico"],
        ["video"] = [".mp4", ".webm", ".mov"],
        ["audio"] = [".mp3", ".wav", ".ogg"],
        ["models"] = [".fbx", ".obj", ".glb", ".gltf", ".stl"],
        ["lottie"] = [".json"],
        ["fonts"] = [".woff2", ".woff", ".ttf", ".otf"],
    };

    private JsonObject? _settings;
    private string? _project;
    private readonly HashSet<string> _opened = new(StringComparer.OrdinalIgnoreCase);
    private StaticServer? _server;
    private Recorder? _recorder;
    private Phone? _phone;
    private string? _movie, _pack;
    private Plugins? _plugins;
    public Plugins Plugins => _plugins ??= new Plugins(() => Settings, SaveSettings, window.Tell);

    private JsonObject Settings
    {
        get
        {
            if (_settings is not null) return _settings;
            try { _settings = JsonNode.Parse(File.ReadAllText(SettingsPath)) as JsonObject; } catch { }
            return _settings ??= new JsonObject { ["theme"] = "system" };
        }
    }

    private void SaveSettings()
    {
        Directory.CreateDirectory(DataDir);
        Updates.Clear();
        WriteAtomic(SettingsPath, Settings.ToJsonString(new JsonSerializerOptions { WriteIndented = true }));
    }

    public bool IsDark()
    {
        var t = Settings["theme"]?.GetValue<string>() ?? "system";
        if (t != "system") return t == "dark";
        return Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1) is 0;
    }

    private void Remember(string dir, string name)
    {
        var list = (Settings["recent"] as JsonArray ?? [])
            .Where(r => !string.Equals(r?["path"]?.GetValue<string>(), dir, StringComparison.OrdinalIgnoreCase))
            .Select(r => r!.DeepClone()).Take(23).ToList();
        list.Insert(0, new JsonObject { ["path"] = dir, ["name"] = name, ["at"] = DateTimeOffset.Now.ToUnixTimeMilliseconds() });
        Settings["recent"] = new JsonArray([.. list]);
        Settings["hidden"] = new JsonArray([.. Hidden().Where(p => !SamePath(p, dir)).Select(p => (JsonNode)p)]);
        SaveSettings();
    }

    private static bool SamePath(string? a, string? b) => string.Equals(a, b, StringComparison.OrdinalIgnoreCase);
    private IEnumerable<string> Hidden() => (Settings["hidden"] as JsonArray ?? []).Select(p => p!.GetValue<string>());

    private JsonNode[] KnownProjects()
    {
        var list = (Settings["recent"] as JsonArray ?? []).Where(r => FileIn(r!["path"]!.GetValue<string>()) is not null).Select(r => r!.DeepClone()).ToList();
        try
        {
            var skip = list.Select(r => r["path"]!.GetValue<string>()).Concat(Hidden()).ToHashSet(StringComparer.OrdinalIgnoreCase);
            foreach (var folder in Folders.ProjectFolders)
                foreach (var dir in Directory.EnumerateDirectories(folder).Where(d => !skip.Contains(d)))
                {
                    if (FileIn(dir) is { } found && new FileInfo(found) is var file) list.Add(new JsonObject { ["path"] = dir, ["name"] = ProjectName(file.FullName) ?? Path.GetFileName(dir), ["at"] = new DateTimeOffset(file.LastWriteTimeUtc).ToUnixTimeMilliseconds() });
                }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        return [.. list.OrderByDescending(r => r["at"]?.GetValue<long>() ?? 0)];
    }

    // ---- a project's file is named after it, such as My shop.webby
    private readonly Dictionary<string, string> _files = new(StringComparer.OrdinalIgnoreCase);

    private static string SafeFile(string name)
    {
        var s = SafeName(name.Length > 100 ? name[..100] : name);
        // Windows keeps a few names for itself
        return (Regex.IsMatch(s, @"^(con|prn|aux|nul|com\d|lpt\d)(\.|$)", RegexOptions.IgnoreCase) ? "_" + s : s) + ".webby";
    }

    private static string? FileName(string json)
    {
        try { return JsonNode.Parse(json)?["name"]?.GetValue<string>() is { } n && n.Trim() != "" ? SafeFile(n) : null; }
        catch (Exception e) when (e is JsonException or InvalidOperationException) { return null; }
    }

    // the newest, if someone keeps copies side by side
    private static string? FileIn(string dir)
    {
        try { return !Directory.Exists(dir) ? null : new DirectoryInfo(dir).EnumerateFiles("*.webby").Where(f => f.Name.Length > 6).OrderByDescending(f => f.LastWriteTimeUtc).FirstOrDefault()?.FullName; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
    }

    // where to save. The file follows when the project is renamed, but never takes the place of another one
    private async Task<string> NamedAsync(string dir, string json)
    {
        await _saveLock.WaitAsync();
        try
        {
            var now = _files.TryGetValue(dir, out var f) && File.Exists(f) ? f : FileIn(dir);
            var want = Path.Combine(dir, FileName(json) ?? (now is null ? OldName : Path.GetFileName(now)));
            if (now is null) return _files[dir] = want;
            if (string.Equals(now, want, StringComparison.Ordinal)) return _files[dir] = now;
            if (!SamePath(now, want) && File.Exists(want)) return _files[dir] = now;
            try { File.Move(now, want); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return _files[dir] = now; }
            return _files[dir] = want;
        }
        finally { _saveLock.Release(); }
    }

    private static string? ProjectName(string file)
    {
        try
        {
            using var r = new StreamReader(file);
            var buf = new char[600];
            var m = Regex.Match(new string(buf, 0, r.ReadBlock(buf)), "^\\s*\\{\\s*\"version\"\\s*:\\s*\\d+\\s*,\\s*\"name\"\\s*:\\s*(\"(?:[^\"\\\\]|\\\\.)*\")");
            return m.Success ? JsonSerializer.Deserialize<string>(m.Groups[1].Value) : null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException) { return null; }
    }

    public async Task<object?> CallAsync(string method, JsonObject a, List<string> dropped)
    {
        string? S(string k) => a[k]?.GetValue<string>();
        switch (method)
        {
            case "app.info":
                var recent = KnownProjects();
                var arg = Environment.GetCommandLineArgs().Skip(1).FirstOrDefault(x => !x.StartsWith('-'));
                return new JsonObject
                {
                    ["theme"] = Settings["theme"]?.DeepClone(), ["dark"] = IsDark(), ["recent"] = new JsonArray(recent),
                    ["projectsDir"] = DefaultProjectsDir, ["exportsDir"] = Folders.Exports, ["home"] = Folders.Home, ["oldFolders"] = Folders.HasOld && Settings["folders"] is null, ["open"] = arg, ["prefs"] = Settings["prefs"]?.DeepClone(),
                    ["version"] = Updates.Current.ToString(3), ["test"] = Quiet.Testing && Environment.GetEnvironmentVariable("WEBBY_TEST_GUIDE") is null,
                };
            case "folders.keep": Settings["folders"] = "keep"; SaveSettings(); return true;
            case "folders.move":
                if (_project is not null || _opened.Count > 0) throw new InvalidOperationException("Restart Webby first, so none of your projects are open.");
                var (moved, left) = Folders.Move(Settings); Settings["folders"] = "moved"; SaveSettings();
                return new { moved, left };
            case "app.theme":
                Settings["theme"] = S("theme"); SaveSettings(); window.ApplyTheme(IsDark());
                return new { dark = IsDark() };
            case "app.prefs":
                Settings["prefs"] = a["prefs"]?.DeepClone(); SaveSettings();
                return true;
            case "update.check": return await Updates.CheckAsync();
            case "update.get":
                await Updates.GetAsync(p => window.Tell(new JsonObject { ["event"] = "update", ["done"] = p }));
                return true;
            case "update.stop": Updates.Stop(); return true;
            // the setup waits for this copy to close, then opens the new one
            case "update.install":
                await Updates.InstallAsync();
                _ = window.Dispatcher.BeginInvoke(window.Close);
                return true;
            case "update.page":
                if (!Quiet.Testing) OpenUrl(Updates.Page);
                return Updates.Page;
            case "recent.remove":
                Settings["hidden"] = new JsonArray([.. Hidden().Where(p => !SamePath(p, S("path"))).Append(S("path")!).Select(p => (JsonNode)p)]);
                Settings["recent"] = new JsonArray([.. (Settings["recent"] as JsonArray ?? []).Where(r => r!["path"]!.GetValue<string>() != S("path")).Select(r => r!.DeepClone())]);
                SaveSettings();
                return true;

            case "project.create": return Create(S("name")!, S("dir") ?? DefaultProjectsDir, S("json")!, S("starter"));
            case "project.open": return Open(S("path"));
            case "project.save":
                // a save that arrives after switching tabs still belongs to the project it came from
                var home = S("path") is { } p0 ? _opened.FirstOrDefault(x => SamePath(x, p0)) ?? throw new InvalidOperationException("That project isn't open.") : Project;
                var saveJson = S("json")!;
                var saveTo = await NamedAsync(home, saveJson);
                try { new History(home).BeforeSave(saveTo); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
                await WriteAtomicAsync(saveTo, saveJson);
                return true;
            case "history.list": return new History(Project).List();
            case "history.keep": return new History(Project).Keep(S("json")!, S("name"));
            case "history.read": return JsonNode.Parse(new History(Project).Read(S("id")!));
            case "history.rename": new History(Project).Rename(S("id")!, S("name")); return true;

            case "assets.list": return ListAssets();
            case "assets.bring":
                var other = _opened.FirstOrDefault(x => SamePath(x, S("from"))) ?? throw new InvalidOperationException("That project isn't open.");
                return new { map = Library.Bring(a["files"]!.AsArray().Select(x => x!.GetValue<string>()), other, Project, Path.GetFileName(other)), assets = ListAssets() };
            case "library.list": return Library.List();
            case "library.save": return Library.Save(S("name")!, a["item"]!.DeepClone().AsObject(), a["files"]!.AsArray().Select(x => x!.GetValue<string>()), ProjectAsset);
            case "library.saveMany": return Library.SaveMany(a["items"]!.AsArray(), a["replace"]!.AsArray().Select(x => x!.GetValue<string>()), ProjectAsset);
            case "library.move": return Library.Move(a["ids"]!.AsArray().Select(x => x!.GetValue<string>()), S("group") ?? "");
            case "library.removeMany": return Library.RemoveMany(a["ids"]!.AsArray().Select(x => x!.GetValue<string>()));
            case "library.use": return new { map = Library.Use(S("id")!, Project), assets = ListAssets() };
            case "library.rename": return Library.Rename(S("id")!, S("name")!);
            case "library.remove": return Library.Remove(S("id")!);
            case "library.starter": return JsonValue.Create(Library.Starter(S("id")!));
            case "pack.make":
                var packTo = Quiet.Testing ? Path.Combine(DataDir, SafeName(S("name")!) + Packs.Ending) : null;
                if (packTo is null)
                {
                    var where = new SaveFileDialog { Title = "Save the pack", FileName = SafeName(S("name")!) + Packs.Ending, DefaultExt = Packs.Ending, Filter = "Webby pack|*" + Packs.Ending };
                    if (where.ShowDialog(window) != true) return null;
                    packTo = where.FileName;
                }
                var chosen = a["ids"]!.AsArray().Select(x => x!.GetValue<string>()).ToList();
                await Task.Run(() => Packs.Make(packTo, chosen, S("name")!, S("by") ?? "", S("about") ?? ""));
                return _pack = packTo;
            case "pack.reveal":
                if (_pack is not null && File.Exists(_pack) && !Quiet.Testing) Process.Start("explorer.exe", $"/select,\"{_pack}\"");
                return true;
            case "pack.open":
                var packFrom = dropped.FirstOrDefault(Packs.Is) ?? (Quiet.Testing ? S("path") : null);
                if (packFrom is null)
                {
                    var find = new OpenFileDialog { Title = "Choose a Webby pack", Filter = "Webby pack|*" + Packs.Ending };
                    if (find.ShowDialog(window) != true) return null;
                    packFrom = find.FileName;
                }
                return await Task.Run(() => Packs.Open(packFrom));
            case "pack.install": return Packs.Install(S("token")!, a["keep"]!.AsArray().Select(x => x!.GetValue<int>()), S("group") ?? "", a["replace"]!.AsArray().Select(x => x!.GetValue<string>()));
            case "pack.cancel": Packs.Cancel(); return true;
            case "plugin.list": return Plugins.List();
            case "plugin.add":
                var addFrom = dropped.FirstOrDefault(x => x.EndsWith(Webby.Plugins.Ending, StringComparison.OrdinalIgnoreCase)) ?? (Quiet.Testing ? S("path") : null);
                if (addFrom is null && S("how") == "folder")
                {
                    var folderDialog = new OpenFolderDialog { Title = "Choose a plugin's folder", InitialDirectory = Directory.Exists(Webby.Plugins.Workshop) ? Path.GetFullPath(Webby.Plugins.Workshop) : null };
                    addFrom = folderDialog.ShowDialog(window) == true ? folderDialog.FolderName : null;
                }
                else if (addFrom is null)
                {
                    var fileDialog = new OpenFileDialog { Title = "Choose a Webby plugin", Filter = "Webby plugin|*" + Webby.Plugins.Ending };
                    addFrom = fileDialog.ShowDialog(window) == true ? fileDialog.FileName : null;
                }
                return addFrom is null ? null : JsonValue.Create(Plugins.Add(addFrom));
            case "plugin.new": return JsonValue.Create(Plugins.New(S("name")!));
            case "plugin.switch": Plugins.Switch(S("id")!, a["on"]!.GetValue<bool>(), S("asks")); return true;
            case "plugin.off": Plugins.Off(S("id")!); return true;
            case "plugin.remove": Plugins.Remove(S("id")!); return true;
            case "plugin.data": return Plugins.Data(S("id")!);
            case "plugin.keep": Plugins.Keep(S("id")!, S("text")!); return true;
            case "plugin.pack":
                var pluginTo = Quiet.Testing ? Path.Combine(DataDir, S("id")! + Webby.Plugins.Ending) : null;
                if (pluginTo is null)
                {
                    var asked = new SaveFileDialog { Title = "Save the plugin", FileName = S("id")! + Webby.Plugins.Ending, DefaultExt = Webby.Plugins.Ending, Filter = "Webby plugin|*" + Webby.Plugins.Ending };
                    if (asked.ShowDialog(window) != true) return null;
                    pluginTo = asked.FileName;
                }
                return JsonValue.Create(Plugins.Pack(S("id")!, pluginTo));
            case "assets.import": return ImportDialog(S("kind"), a["multi"]?.GetValue<bool>() ?? true);
            case "assets.drop": return Import(dropped);
            case "assets.importPaths": return Import(a["paths"]!.AsArray().Select(p => p!.GetValue<string>()));
            case "assets.delete":
                FileSystem.DeleteFile(Inside(Project, S("path")!), UIOption.OnlyErrorDialogs, RecycleOption.SendToRecycleBin);
                return true;

            case "preview.write": return await PreviewAsync(a);
            case "preview.browser":
                Serve(Path.Combine(PreviewDir, S("name")!));
                return _server!.Url;
            case "video.pick":
                var ext = S("kind") == "gif" ? "gif" : "mp4";
                if (Quiet.Testing) { _movie = Path.Combine(DataDir, "movie." + ext); return _movie; }
                var save = new SaveFileDialog { Title = "Save the video", FileName = SafeName(S("name")!) + "." + ext, DefaultExt = ext, Filter = ext == "gif" ? "GIF|*.gif" : "MP4 video|*.mp4", InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.MyVideos) };
                _movie = save.ShowDialog(window) == true ? save.FileName : null;
                return _movie;
            case "video.start":
                _recorder?.Dispose();
                _recorder = null;
                var made = Path.Combine(DataDir, "Video");
                if (Directory.Exists(made)) Directory.Delete(made, true);
                await WriteSiteAsync(made, a["site"]!.AsObject());
                _recorder = await Recorder.StartAsync(window, made, S("page")!, a["wide"]!.GetValue<int>(), a["tall"]!.GetValue<int>(), a["scale"]!.GetValue<double>());
                return new { height = await _recorder.HeightAsync(), spot = S("spot") is { } spot ? await _recorder.SpotAsync(spot) : 0 };
            case "video.frame": return await (_recorder ?? throw new InvalidOperationException("The recording has stopped.")).FrameAsync(a["ms"]!.GetValue<double>(), a["y"]?.GetValue<double>());
            case "video.write":
                var movie = _movie ?? throw new InvalidOperationException("Choose where to save first.");
                await using (var o = new FileStream(movie + ".part", a["first"]!.GetValue<bool>() ? FileMode.Create : FileMode.Append)) await o.WriteAsync(Convert.FromBase64String(S("data")!));
                if (a["last"]!.GetValue<bool>()) File.Move(movie + ".part", movie, true);
                return true;
            case "video.stop":
                _recorder?.Dispose();
                _recorder = null;
                if (_movie is not null) File.Delete(_movie + ".part");
                try { Directory.Delete(Path.Combine(DataDir, "Video"), true); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
                return true;
            case "video.reveal":
                if (_movie is not null && File.Exists(_movie) && !Quiet.Testing) Process.Start("explorer.exe", $"/select,\"{_movie}\"");
                return true;

            case "phone.info": return new { helper = Phone.HelperInfo, state = _phone?.State() };
            case "phone.helper":
                await Phone.GetHelperAsync(p => window.Tell(new JsonObject { ["event"] = "phoneHelper", ["done"] = p }));
                return true;
            case "phone.start":
                _phone?.Dispose();
                _phone = null;
                _phone = await Phone.StartAsync(Project, await PhoneSiteAsync(a["site"]!.AsObject()), a["secure"]!.GetValue<bool>(), window.Tell);
                return _phone.State();
            case "phone.show":
                // another project must never reach the phone
                if (_phone is null || !SamePath(_phone.Project, S("path")) || !SamePath(_project, S("path"))) return false;
                var fresh = await PhoneSiteAsync(a["site"]!.AsObject());
                _phone?.Show(fresh);
                return true;
            case "phone.allow": _phone?.Allow(S("id")!); return true;
            case "phone.refuse": _phone?.Refuse(S("id")!); return true;
            case "phone.stop":
                _phone?.Dispose();
                _phone = null;
                return true;

            case "export.pick":
                var pick = new OpenFolderDialog { Title = "Choose where the exported site folder goes" };
                return pick.ShowDialog(window) == true ? pick.FolderName : null;
            case "export.check":
                var target = Path.Combine(S("dir")!, S("name")!);
                return new { path = target, exists = Directory.Exists(target) && Directory.EnumerateFileSystemEntries(target).Any(), ours = PreviousExport(target) is not null };
            case "export.run": return await ExportAsync(a);
            case "export.serve":
                Serve(S("path")!);
                return _server!.Url;

            case "publish.info": return PublishInfo();
            case "key.connect": return await ConnectAsync(S("service")!);
            case "key.forget": Keys.Forget(S("service")!); return PublishInfo();
            case "publish.unlink": RememberSite(S("host")!, null); return PublishInfo();
            case "publish.run": return await PublishAsync(a);

            case "import.page": return await ImportPageAsync(S("url")!, a["show"]?.GetValue<bool>() ?? false);
            case "import.done": _browser?.Dispose(); _browser = _spent = null; return true;
            case "import.pick": return ImportPick(a["folder"]?.GetValue<bool>() ?? false);
            case "import.open": return OpenImport(S("path")!);
            case "import.live": return await LiveFilesAsync();
            case "import.liveMore": return new { files = await LiveMoreAsync(a["urls"]!.AsArray().Select(x => x!.GetValue<string>())) };
            case "import.liveKeep": return await LiveKeepAsync(S("dir")!, a["files"]!.AsArray());
            case "live.files":
                var at = LiveDir(S("dir")!);
                return Directory.EnumerateFiles(at, "*", System.IO.SearchOption.AllDirectories).Select(f => (Path: Path.GetRelativePath(at, f).Replace('\\', '/'), Size: new FileInfo(f).Length)).Where(f => LiveText(f.Path)).OrderBy(f => f.Path).Select(f => new { path = f.Path, size = f.Size, changed = File.Exists(LiveOriginal(S("dir")!, f.Path)) }).ToList();
            case "live.read":
                if (!LiveText(S("path")!)) throw new InvalidOperationException("That file can't be edited.");
                var first = LiveOriginal(S("dir")!, S("path")!);
                return new { text = await File.ReadAllTextAsync(a["original"]?.GetValue<bool>() == true && File.Exists(first) ? first : Inside(LiveDir(S("dir")!), Path.Combine(LiveDir(S("dir")!), S("path")!))) };
            case "live.write":
                if (!LiveText(S("path")!)) throw new InvalidOperationException("That file can't be edited.");
                var into = Inside(LiveDir(S("dir")!), Path.Combine(LiveDir(S("dir")!), S("path")!));
                var spare = LiveOriginal(S("dir")!, S("path")!);
                if (!File.Exists(into)) throw new InvalidOperationException("That file is gone.");
                if (!File.Exists(spare)) { Directory.CreateDirectory(Path.GetDirectoryName(spare)!); File.Copy(into, spare); }
                await File.WriteAllTextAsync(into, S("text")!);
                return true;
            case "live.shape":
                var shape = Path.Combine(LiveDir(S("dir")!), "own", $"shape-{Guid.NewGuid().ToString("N")[..8]}.bin");
                Directory.CreateDirectory(Path.GetDirectoryName(shape)!);
                await File.WriteAllBytesAsync(shape, Convert.FromBase64String(S("data")!));
                return new { path = "own/" + Path.GetFileName(shape) };
            case "live.pic":
                var pic = Inside(Path.Combine(Project, "assets"), Path.Combine(Project, S("from")!));
                var own = Path.Combine(Inside(Path.Combine(Project, "live"), Path.Combine(Project, "live", S("dir")!)), "own");
                if (KindOf(pic) != (a["video"]?.GetValue<bool>() == true ? "video" : "images")) throw new InvalidOperationException("Choose a file of the same kind.");
                Directory.CreateDirectory(own);
                File.Copy(pic, Path.Combine(own, Path.GetFileName(pic)), true);
                return new { path = "own/" + Path.GetFileName(pic) };
            case "import.files": return await ImportFilesAsync([.. a["urls"]!.AsArray().Select(x => x!.GetValue<string>())]);
            case "figma.file": return await Publisher.FigmaFileAsync(S("key")!, S("node"));
            case "figma.fills": return await Publisher.FigmaFillsAsync(S("key")!);
            case "figma.draw": return await Publisher.FigmaDrawAsync(S("key")!, a["ids"]!.AsArray().Select(x => x!.GetValue<string>()));

            case "schema.save":
                var schemas = Directory.CreateDirectory(Path.Combine(Project, "schema")).FullName;
                var schemaFile = Inside(schemas, Path.GetFileName(S("name")!));
                await File.WriteAllTextAsync(schemaFile, S("text")!);
                return schemas;
            case "shell.folder":
                var folder = S("path") ?? Project;
                if (Directory.Exists(folder) && !Quiet.Testing) Process.Start("explorer.exe", $"\"{folder}\"");
                return true;
            case "shell.url": OpenUrl(S("url")!); return true;
            default: throw new InvalidOperationException($"Unknown method {method}");
        }
    }

    private string Project => _project ?? throw new InvalidOperationException("No project is open.");

    public static void OpenUrl(string url)
    {
        if (Uri.TryCreate(url, UriKind.Absolute, out var u) && u.Scheme is "http" or "https" or "mailto" && !u!.Host.EndsWith("webby.example"))
            Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true });
    }

    public static string Inside(string root, string rel)
    {
        var full = Path.GetFullPath(Path.Combine(root, rel));
        if (!full.StartsWith(Path.GetFullPath(root).TrimEnd('\\') + '\\', StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException($"Path is outside the folder: {rel}");
        return full;
    }

    private static string FrameScript => Path.Combine(AppContext.BaseDirectory, "ui", "runtime", "live-frame.js");

    public string? ProjectAsset(string urlPath)
    {
        if (_project is null) return null;
        var rel = Regex.Replace(urlPath, "^/~[0-9]+/", "").TrimStart('/');
        if (Regex.IsMatch(rel, @"^live/[\w.-]+/webby-live\.js$") && File.Exists(Path.Combine(_project, rel))) return FrameScript;
        try { var f = Inside(Path.Combine(_project, rel.StartsWith("live/") ? "live" : "assets"), Path.Combine(_project, rel)); return File.Exists(f) ? f : null; }
        catch (InvalidOperationException) { return null; }
    }

    private static string SafeName(string name)
    {
        var s = string.Concat(name.Select(c => Path.GetInvalidFileNameChars().Contains(c) ? '-' : c)).Trim(' ', '.');
        return s == "" ? "Untitled" : s;
    }

    private static void WriteAtomic(string path, string text)
    {
        File.WriteAllText(path + ".tmp", text);
        File.Move(path + ".tmp", path, true);
    }

    private readonly SemaphoreSlim _saveLock = new(1, 1);
    private async Task WriteAtomicAsync(string path, string text)
    {
        await _saveLock.WaitAsync();
        try { await File.WriteAllTextAsync(path + ".tmp", text); File.Move(path + ".tmp", path, true); }
        finally { _saveLock.Release(); }
    }

    private object Create(string name, string parent, string json, string? starter)
    {
        var baseName = SafeName(name);
        var dir = Path.Combine(parent, baseName);
        for (var i = 2; Directory.Exists(dir); i++) dir = Path.Combine(parent, $"{baseName} {i}");
        Directory.CreateDirectory(Path.Combine(dir, "assets"));
        if (starter is not null) Library.Use(starter, dir);
        WriteAtomic(Path.Combine(dir, FileName(json) ?? SafeFile(name)), json);
        return Open(dir)!;
    }

    private object? Open(string? path)
    {
        if (path is null)
        {
            var dlg = new OpenFileDialog { Title = "Open a Webby project", Filter = "Webby project|*.webby", InitialDirectory = Directory.Exists(DefaultProjectsDir) ? DefaultProjectsDir : null };
            if (dlg.ShowDialog(window) != true) return null;
            path = dlg.FileName;
        }
        var dir = File.Exists(path) ? Path.GetDirectoryName(Path.GetFullPath(path))! : Path.GetFullPath(path);
        var file = File.Exists(path) ? Path.GetFullPath(path) : FileIn(dir) ?? throw new FileNotFoundException("There's no Webby project in that folder.");
        var json = JsonNode.Parse(File.ReadAllText(file))!;
        _files[dir] = file;
        _project = dir;
        _opened.Add(dir);
        Remember(dir, json["name"]?.GetValue<string>() ?? Path.GetFileName(dir));
        return new JsonObject { ["path"] = dir, ["project"] = json, ["assets"] = JsonSerializer.SerializeToNode(ListAssets(), Json) };
    }

    public static string? KindOf(string file)
    {
        var ext = Path.GetExtension(file).ToLowerInvariant();
        return Kinds.FirstOrDefault(k => k.Value.Contains(ext)).Key;
    }

    private List<object> ListAssets()
    {
        var root = Path.Combine(Project, "assets");
        if (!Directory.Exists(root)) return [];
        return [.. new DirectoryInfo(root).EnumerateFiles("*", System.IO.SearchOption.AllDirectories).OrderBy(f => f.FullName).Select(f => (object)new
        {
            path = Path.GetRelativePath(Project, f.FullName).Replace('\\', '/'), name = f.Name, size = f.Length, at = f.LastWriteTimeUtc.Ticks,
            kind = Path.GetRelativePath(root, f.FullName).StartsWith("models") && KindOf(f.Name) != "models" ? "support" : KindOf(f.Name) ?? "other",
        })];
    }

    private object ImportDialog(string? kind, bool multi)
    {
        string Pat(IEnumerable<string> e) => string.Join(";", e.Select(x => "*" + x));
        var dlg = new OpenFileDialog
        {
            Multiselect = multi, Title = "Import files",
            Filter = kind is not null && Kinds.TryGetValue(kind, out var exts) ? $"{kind}|{Pat(exts)}" : $"All supported files|{Pat(Kinds.Values.SelectMany(v => v))}",
        };
        return dlg.ShowDialog(window) == true ? Import(dlg.FileNames) : Import([]);
    }

    private object Import(IEnumerable<string> paths)
    {
        var added = new List<string>();
        var skipped = new List<string>();
        foreach (var src in paths.OrderBy(p => p, NaturalOrder.Instance))
        {
            var kind = KindOf(src);
            if (kind is null || !File.Exists(src)) { skipped.Add(Path.GetFileName(src)); continue; }
            var stem = Regex.Replace(Path.GetFileNameWithoutExtension(src).ToLowerInvariant(), "[^a-z0-9]+", "-").Trim('-');
            if (stem == "") stem = "file";
            var ext = Path.GetExtension(src).ToLowerInvariant();
            var dir = Path.Combine(Project, "assets", kind);
            string dest;
            if (kind == "models")
            {
                var folder = Path.Combine(dir, stem);
                for (var i = 2; Directory.Exists(folder); i++) folder = Path.Combine(dir, $"{stem}-{i}");
                Directory.CreateDirectory(folder);
                dest = Path.Combine(folder, stem + ext);
                File.Copy(src, dest);
                CopyModelCompanions(src, folder);
            }
            else
            {
                Directory.CreateDirectory(dir);
                dest = Path.Combine(dir, stem + ext);
                for (var i = 2; File.Exists(dest); i++) dest = Path.Combine(dir, $"{stem}-{i}{ext}");
                File.Copy(src, dest);
            }
            added.Add(Path.GetRelativePath(Project, dest).Replace('\\', '/'));
        }
        return new { added, skipped, assets = ListAssets() };
    }

    private static void CopyModelCompanions(string src, string folder)
    {
        var srcDir = Path.GetDirectoryName(Path.GetFullPath(src))!;
        void Bring(string reference)
        {
            reference = reference.Trim().Trim('"').Replace('/', '\\');
            var name = Path.GetFileName(reference);
            if (name == "") return;
            foreach (var (from, to) in new[] { (reference, reference), (name, name), ("textures\\" + name, name) })
            {
                if (Path.IsPathRooted(from) || from.Contains("..")) continue;
                var f = Path.Combine(srcDir, from);
                if (!File.Exists(f)) continue;
                var d = Inside(folder, to);
                Directory.CreateDirectory(Path.GetDirectoryName(d)!);
                File.Copy(f, d, true);
                return;
            }
        }
        switch (Path.GetExtension(src).ToLowerInvariant())
        {
            case ".obj":
                foreach (var line in File.ReadLines(src).Where(l => l.StartsWith("mtllib ")).Take(8).ToList())
                {
                    var mtl = line[7..].Trim();
                    Bring(mtl);
                    var m = Path.Combine(srcDir, mtl);
                    if (!File.Exists(m)) continue;
                    foreach (var t in File.ReadLines(m).Select(l => l.Trim()).Where(l => Regex.IsMatch(l, @"^(map_|bump|disp|norm|refl)", RegexOptions.IgnoreCase)))
                        Bring(Regex.Replace(t, @"^\S+\s+(-\w+\s+([-\d.]+\s+)*)*", ""));
                }
                break;
            case ".gltf":
                foreach (Match m in Regex.Matches(File.ReadAllText(src), "\"uri\"\\s*:\\s*\"(?!data:)([^\"]+)\"")) Bring(Uri.UnescapeDataString(m.Groups[1].Value));
                break;
            case ".fbx":
                var raw = Encoding.Latin1.GetString(File.ReadAllBytes(src));
                var dirs = new[] { srcDir, Path.Combine(srcDir, "textures"), Path.ChangeExtension(src, ".fbm") }.Where(Directory.Exists);
                foreach (var img in dirs.SelectMany(Directory.EnumerateFiles).Where(f => KindOf(f) == "images" || f.EndsWith(".tga", StringComparison.OrdinalIgnoreCase)))
                    if (raw.Contains(Path.GetFileName(img), StringComparison.OrdinalIgnoreCase)) File.Copy(img, Path.Combine(folder, Path.GetFileName(img)), true);
                break;
        }
    }

    private async Task<List<string>> WriteSiteAsync(string dir, JsonObject a)
    {
        var written = new List<string>();
        string Dest(string rel)
        {
            var d = Inside(dir, rel);
            Directory.CreateDirectory(Path.GetDirectoryName(d)!);
            written.Add(rel);
            return d;
        }
        string Web(string rel) => a["assetRoot"]?.GetValue<string>() is { Length: > 0 } web ? $"{web}/{rel}" : rel;
        foreach (var f in a["files"]!.AsArray()) await File.WriteAllTextAsync(Dest(f!["path"]!.GetValue<string>()), f["text"]!.GetValue<string>());
        foreach (var r in a["runtime"]!.AsArray())
            File.Copy(Inside(Path.Combine(AppContext.BaseDirectory, "ui", "runtime"), r!["from"]!.GetValue<string>()), Dest(r["to"]!.GetValue<string>()), true);
        foreach (var l in a["live"] as JsonArray ?? [])
        {
            var from = Inside(Path.Combine(Project, "live"), Path.Combine(Project, "live", l!.GetValue<string>()));
            if (Directory.Exists(from)) foreach (var f in Directory.EnumerateFiles(from, "*", System.IO.SearchOption.AllDirectories)) File.Copy(Path.GetFileName(f) == "webby-live.js" ? FrameScript : f, Dest(Web(Path.GetRelativePath(Project, f).Replace('\\', '/'))), true);
        }
        foreach (var c in a["assets"]!.AsArray())
        {
            if (c is JsonObject made) { await File.WriteAllBytesAsync(Dest(Web(made["path"]!.GetValue<string>())), Convert.FromBase64String(made["data"]!.GetValue<string>())); continue; }
            var rel = c!.GetValue<string>();
            var src = Inside(Project, rel);
            if (!File.Exists(src)) continue;
            var d = Dest(Web(rel));
            await using var i = File.OpenRead(src);
            await using var o = File.Create(d);
            await i.CopyToAsync(o);
        }
        return written;
    }

    private async Task<object> PreviewAsync(JsonObject a)
    {
        // new folder per run, avoids stale caches
        foreach (var old in new DirectoryInfo(PreviewDir).EnumerateDirectories().OrderByDescending(d => d.CreationTimeUtc).Skip(1))
            try { old.Delete(true); } catch { }
        var name = DateTime.Now.Ticks.ToString();
        await WriteSiteAsync(Path.Combine(PreviewDir, name), a);
        return new { name, url = $"https://{MainWindow.PreviewHost}/{name}/" };
    }

    private async Task<string> PhoneSiteAsync(JsonObject site)
    {
        var all = Directory.CreateDirectory(Path.Combine(DataDir, "Phone"));
        foreach (var old in all.EnumerateDirectories().OrderByDescending(d => d.Name).Skip(1))
            try { old.Delete(true); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        var dir = Path.Combine(all.FullName, DateTime.UtcNow.Ticks.ToString());
        await WriteSiteAsync(dir, site);
        return dir;
    }

    private void Serve(string dir)
    {
        if (_server is null) _server = new StaticServer(dir); else _server.SetRoot(dir);
        if (Environment.GetEnvironmentVariable("WEBBY_TEST") is null) Process.Start(new ProcessStartInfo(_server.Url) { UseShellExecute = true });
    }

    private string ManifestPath => Path.Combine(Project, ".webby", "exports.json");

    private JsonObject Manifest()
    {
        try { return JsonNode.Parse(File.ReadAllText(ManifestPath)) as JsonObject ?? []; } catch { return []; }
    }

    private List<string>? PreviousExport(string dir) => (Manifest()[dir] as JsonArray)?.Select(x => x!.GetValue<string>()).ToList();

    private async Task<object> ExportAsync(JsonObject a)
    {
        var dir = Path.Combine(a["dir"]!.GetValue<string>(), SafeName(a["name"]!.GetValue<string>()));
        var before = PreviousExport(dir);
        Directory.CreateDirectory(dir);
        var written = await WriteSiteAsync(dir, a);
        // only remove files listed in the previous export
        foreach (var stale in (before ?? []).Except(written, StringComparer.OrdinalIgnoreCase))
        {
            var f = Inside(dir, stale);
            if (File.Exists(f)) File.Delete(f);
            for (var d = Path.GetDirectoryName(f)!; d.Length > dir.Length && Directory.Exists(d) && !Directory.EnumerateFileSystemEntries(d).Any(); d = Path.GetDirectoryName(d)!)
                Directory.Delete(d);
        }
        var m = Manifest();
        m[dir] = new JsonArray([.. written.Select(w => (JsonNode)w)]);
        Directory.CreateDirectory(Path.GetDirectoryName(ManifestPath)!);
        WriteAtomic(ManifestPath, m.ToJsonString());

        string? zip = null;
        if (a["zip"]?.GetValue<bool>() == true)
        {
            zip = dir + ".zip";
            using var z = new ZipArchive(File.Create(zip), ZipArchiveMode.Create);
            foreach (var w in written.Distinct()) z.CreateEntryFromFile(Inside(dir, w), w);
        }
        return new { path = dir, zip, count = written.Distinct().Count(), bytes = written.Distinct().Sum(w => new FileInfo(Inside(dir, w)).Length) };
    }

    private JsonObject? SiteOf(string host) => Settings["sites"]?[Project.ToLowerInvariant()]?[host] as JsonObject;

    // stored in app settings so a shared project can't publish to your sites
    private void RememberSite(string host, JsonObject? site)
    {
        var all = Settings["sites"] as JsonObject; if (all is null) Settings["sites"] = all = [];
        var mine = all[Project.ToLowerInvariant()] as JsonObject; if (mine is null) all[Project.ToLowerInvariant()] = mine = [];
        if (site is null) mine.Remove(host); else mine[host] = site.DeepClone();
        SaveSettings();
    }

    private JsonObject PublishInfo()
    {
        var o = new JsonObject();
        foreach (var k in Keys.Services.Keys) o[k] = new JsonObject { ["connected"] = Keys.Has(k), ["account"] = Keys.Has(k) ? Settings["accounts"]?[k]?.DeepClone() : null, ["site"] = _project is null || k == "figma" ? null : SiteOf(k)?.DeepClone() };
        return o;
    }

    private async Task<object> ConnectAsync(string service)
    {
        var token = Keys.Ask(window, service);
        if (string.IsNullOrEmpty(token)) return PublishInfo();
        if (token.Length > 1000 || token.Any(c => c < 33 || c > 126)) throw new InvalidOperationException("That doesn't look like a token.");
        Keys.Set(service, token);
        try
        {
            var who = await Publisher.CheckAsync(service);
            if (Settings["accounts"] is not JsonObject acc) Settings["accounts"] = acc = [];
            acc[service] = who; SaveSettings();
        }
        catch { Keys.Forget(service); throw; }
        return PublishInfo();
    }

    private static readonly HashSet<string> Private = new(StringComparer.OrdinalIgnoreCase) { "SETUP.md", ".env.example", ".gitignore", "database.sql" };
    private bool _publishing;

    private async Task<object> PublishAsync(JsonObject a)
    {
        if (_publishing) throw new InvalidOperationException("Webby is already publishing.");
        _publishing = true;
        var host = a["host"]!.GetValue<string>();
        var dir = Path.Combine(DataDir, "Publish", DateTime.Now.Ticks.ToString());
        try
        {
            Directory.CreateDirectory(dir);
            var files = (await WriteSiteAsync(dir, a)).Distinct().Where(f => !Private.Contains(f)).ToList();
            var p = new Publisher((step, part) => window.Tell(new JsonObject { ["event"] = "publish", ["step"] = step, ["part"] = part }));
            return await p.PublishAsync(host, a["name"]!.GetValue<string>(), dir, files, SiteOf(host), a["replace"]?.GetValue<bool>() ?? false,
                a["assetRoot"]?.GetValue<string>() is { Length: > 0 }, [.. (a["needs"] as JsonArray ?? []).Select(n => n!.GetValue<string>())], s => RememberSite(host, s));
        }
        finally
        {
            _publishing = false;
            try { Directory.Delete(dir, true); } catch (IOException) { }
        }
    }

    private const string LocalHost = "files.invalid";
    private const int MaxFiles = 800;
    private const long MaxTotal = 400_000_000;
    private string? _importRoot;

    private static string Decode(byte[] d, string? charset = null)
    {
        if (d.Length > 2 && d[0] == 0xEF && d[1] == 0xBB) return Encoding.UTF8.GetString(d, 3, d.Length - 3);
        charset ??= Regex.Match(Encoding.Latin1.GetString(d, 0, Math.Min(d.Length, 2048)), @"charset\s*=\s*[""']?([\w-]+)", RegexOptions.IgnoreCase) is { Success: true } m ? m.Groups[1].Value : null;
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        try { return Encoding.GetEncoding(charset ?? "utf-8").GetString(d); } catch (ArgumentException) { return Encoding.UTF8.GetString(d); }
    }

    private SafeBrowser? _browser, _spent;
    private SafeBrowser? Recorded => _browser ?? _spent;
    private string? _importFrom;

    private async Task<object> ImportPageAsync(string url, bool show)
    {
        if (Local(url) is { } file) return new { html = Decode(await File.ReadAllBytesAsync(file)), url };
        try
        {
            if (_browser is null)
            {
                _browser = await SafeBrowser.StartAsync(window);
                if (_spent is not null) _browser.Take(_spent);
                _spent = null;
            }
            var page = await _browser.OpenAsync(url, show);
            _importFrom = new Uri(page["url"]!.GetValue<string>()).GetLeftPart(UriPartial.Authority) + "/";
            return page;
        }
        catch (Exception e) when (e is InvalidOperationException or System.Runtime.InteropServices.COMException or IOException or JsonException or ArgumentException)
        {
            _browser?.Dispose();
            _spent = Recorded;
            _browser = null;
            if (show) throw;
            try { return await PlainPageAsync(url, e.Message); } catch (InvalidOperationException plain) { throw e is InvalidOperationException && !e.Message.EndsWith("couldn't be opened.") ? e : plain; }
        }
    }

    private static async Task<object> PlainPageAsync(string url, string why)
    {
        var (data, type, at) = await SafeWeb.GetAsync(url, 8_000_000);
        if (type != "" && !type.Contains("html")) throw new InvalidOperationException("That address isn't a web page.");
        return new { html = Decode(data), url = at.AbsoluteUri, plain = why };
    }

    private string? Local(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var u) || u.Host != LocalHost) return null;
        var root = _importRoot ?? throw new InvalidOperationException("Choose a folder to import first.");
        var f = Inside(root, Uri.UnescapeDataString(u.AbsolutePath).TrimStart('/'));
        if (!File.Exists(f)) throw new InvalidOperationException("File not found.");
        if (new FileInfo(f).Length > 100_000_000) throw new InvalidOperationException("That file is too large.");
        return f;
    }

    private object? ImportPick(bool folder)
    {
        if (folder)
        {
            var d = new OpenFolderDialog { Title = "Choose the folder with the site" };
            return d.ShowDialog(window) == true ? OpenImport(d.FolderName) : null;
        }
        var f = new OpenFileDialog { Title = "Choose a page or a zipped site", Filter = "Web page or zip|*.html;*.htm;*.zip" };
        return f.ShowDialog(window) == true ? OpenImport(f.FileName) : null;
    }

    private object OpenImport(string path)
    {
        string? only = null;
        if (path.EndsWith(".zip", StringComparison.OrdinalIgnoreCase)) _importRoot = Unzip(path);
        else if (File.Exists(path)) { _importRoot = Path.GetDirectoryName(Path.GetFullPath(path))!; only = Path.GetFileName(path); }
        else if (Directory.Exists(path)) _importRoot = Path.GetFullPath(path);
        else throw new InvalidOperationException("That file isn't there any more.");
        var look = new EnumerationOptions { RecurseSubdirectories = true, MaxRecursionDepth = 6, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.ReparsePoint | FileAttributes.Hidden | FileAttributes.System };
        var pages = Directory.EnumerateFiles(_importRoot, "*.htm*", look).Where(f => Path.GetExtension(f).ToLowerInvariant() is ".html" or ".htm" && !f.Contains("node_modules"))
            .Select(f => Path.GetRelativePath(_importRoot, f).Replace('\\', '/')).Take(200).OrderBy(f => f.Count(c => c == '/')).ThenBy(f => !f.EndsWith("index.html")).ThenBy(f => f).ToList();
        if (pages.Count == 0) throw new InvalidOperationException("There are no web pages in there.");
        return new { only, name = Path.GetFileNameWithoutExtension(path), pages = pages.Select(p => new { path = p, url = $"https://{LocalHost}/{string.Join('/', p.Split('/').Select(Uri.EscapeDataString))}" }) };
    }

    private static string Unzip(string zip)
    {
        var home = Path.Combine(DataDir, "Import");
        if (Directory.Exists(home)) try { Directory.Delete(home, true); } catch (IOException) { }
        var dir = Directory.CreateDirectory(Path.Combine(home, DateTime.Now.Ticks.ToString())).FullName;
        using var z = ZipFile.OpenRead(zip);
        if (z.Entries.Count > 10_000) throw new InvalidOperationException("That zip has too many files in it.");
        long total = 0;
        var buf = new byte[81920];
        foreach (var e in z.Entries.Where(e => e.Name != ""))
        {
            string to;
            try { to = Inside(dir, e.FullName); } catch (Exception x) when (x is InvalidOperationException or ArgumentException) { throw new InvalidOperationException("That zip tries to write outside its own folder, so Webby won't open it."); }
            Directory.CreateDirectory(Path.GetDirectoryName(to)!);
            using var i = e.Open();
            using var o = File.Create(to);
            // zip headers can lie about size
            for (int n; (n = i.Read(buf)) > 0;) { if ((total += n) > MaxTotal) throw new InvalidOperationException("That zip is too large to import."); o.Write(buf, 0, n); }
        }
        return dir;
    }

    private string LiveDir(string name) => Regex.IsMatch(name, @"^[\w-][\w.-]{0,90}$") && Directory.Exists(Path.Combine(Project, "live", name)) ? Path.Combine(Project, "live", name) : throw new InvalidOperationException("That copy is gone.");

    // the untouched version stays outside the copy, so it is never published
    private string LiveOriginal(string dir, string path) => Inside(Path.Combine(Project, "live-original"), Path.Combine(Project, "live-original", dir, path));

    private static bool LiveText(string path) => LiveSafe(path) && Regex.IsMatch(path, @"\.(js|mjs|css|json|html|glsl|frag|vert)$", RegexOptions.IgnoreCase);

    private object LiveFile(string url, byte[] data, string type) => new { url, type, size = data.Length, text = Regex.IsMatch(type, "javascript|ecmascript|css|html|json") && data.Length < 20_000_000 ? Decode(data) : null };

    private async Task<object> LiveFilesAsync()
    {
        var b = Recorded ?? throw new InvalidOperationException("Open the page again first.");
        await LiveMoreAsync(b.Parts());
        return new { files = b.Everything().Select(f => LiveFile(f.Url, f.Data, f.Type)).ToList() };
    }

    private async Task<List<object>> LiveMoreAsync(IEnumerable<string> urls)
    {
        var b = Recorded ?? throw new InvalidOperationException("Open the page again first.");
        var got = new System.Collections.Concurrent.ConcurrentBag<object>();
        long total = 0;
        await Parallel.ForEachAsync(urls.Distinct().Take(300), new ParallelOptions { MaxDegreeOfParallelism = 8 }, async (url, stop) =>
        {
            try
            {
                if (Interlocked.Read(ref total) > 200_000_000) return;
                var (data, type, _) = await SafeWeb.GetAsync(url, 60_000_000, stop, _importFrom);
                Interlocked.Add(ref total, data.Length);
                if (type.Contains("html") && !url.EndsWith(".html")) return; // a "not found" page
                b.Add(url, data, type);
                got.Add(LiveFile(url, data, type));
            }
            catch (Exception e) when (e is InvalidOperationException or IOException or System.Net.Http.HttpRequestException or OperationCanceledException or ArgumentException or UriFormatException) { }
        });
        return [.. got];
    }

    // these end up on someone's web server: nothing it could run, no settings files, and pages only at the top
    public static bool LiveSafe(string path)
    {
        var parts = path.Split('/');
        if (parts.Any(p => p.Length == 0 || p[0] == '.' || !Regex.IsMatch(p, @"^[\w.@~+-]+$"))) return false;
        if (Regex.IsMatch(path, @"\.(php\d?|pht\w*|phar|cgi|pl|py|rb|sh|asp\w*|ashx|asmx|jsp\w*|cfm|shtml?|stm|config|ini|htaccess)(\.|/|$)", RegexOptions.IgnoreCase)) return false;
        if (Regex.IsMatch(path, @"^[a-z0-9-]+\.html$")) return true;
        return parts[0] == "s" && Regex.IsMatch(path, @"\.(js|mjs|css|json|png|jpe?g|webp|avif|gif|svg|ico|mp4|webm|mov|m4v|mp3|m4a|aac|ogg|oga|wav|flac|vtt|srt|glb|gltf|bin|hdr|exr|ktx2?|basis|wasm|drc|fbx|obj|mtl|stl|ply|splat|woff2?|ttf|otf|eot|riv|lottie|splinecode|buf|dat|data|pack|atlas|fnt|frag|vert|glsl|wgsl|cube|txt|csv|map)$", RegexOptions.IgnoreCase);
    }

    private async Task<object> LiveKeepAsync(string name, JsonArray files)
    {
        var b = Recorded ?? throw new InvalidOperationException("Open the page again first.");
        if (!Regex.IsMatch(name, "^[a-z0-9-]{1,80}$")) name = "site";
        var root = Path.Combine(Project, "live");
        var dir = name;
        for (var i = 2; Directory.Exists(Path.Combine(root, dir)); i++) dir = $"{name}-{i}";
        var home = Path.Combine(root, dir);
        var lost = 0;
        long total = 0;
        Directory.CreateDirectory(home);
        try
        {
            foreach (var f in files)
            {
                var path = f!["path"]!.GetValue<string>();
                var to = Inside(home, path);
                if (!LiveSafe(path)) { lost++; continue; }
                Directory.CreateDirectory(Path.GetDirectoryName(to)!);
                if (f["text"]?.GetValue<string>() is { } text) { await File.WriteAllTextAsync(to, text); continue; }
                if (b.Any(f["url"]!.GetValue<string>()) is not { } had) { lost++; continue; }
                if (path.EndsWith(".svg", StringComparison.OrdinalIgnoreCase)) { if (SafeWeb.CleanSvg(had.Data) is { } drawn) await File.WriteAllBytesAsync(to, drawn); else lost++; continue; }
                if ((total += had.Data.Length) > MaxTotal) throw new InvalidOperationException("That site is too large to copy.");
                await File.WriteAllBytesAsync(to, had.Data);
            }
            File.Copy(Path.Combine(AppContext.BaseDirectory, "ui", "runtime", "live-frame.js"), Path.Combine(home, "webby-live.js"), true);
        }
        catch { Directory.Delete(home, true); throw; }
        return new { dir, lost };
    }

    private async Task<object> ImportFilesAsync(List<string> urls)
    {
        var results = new JsonObject();
        var gate = new object();
        long total = 0;
        await Parallel.ForEachAsync(urls.Distinct().Take(MaxFiles), new ParallelOptions { MaxDegreeOfParallelism = 8 }, async (url, stop) =>
        {
            JsonObject r;
            try
            {
                byte[] data; var type = "";
                if (Local(url) is { } file) data = await File.ReadAllBytesAsync(file, stop); else if (Recorded?.File(url) is { } had) (data, type) = had; else (data, type, _) = await SafeWeb.GetAsync(url, 60_000_000, stop, _importFrom);
                if (Interlocked.Add(ref total, data.Length) > MaxTotal) throw new InvalidOperationException("The site is too large.");
                var ext = SafeWeb.ExtensionOf(data);
                if (ext == ".svg") data = SafeWeb.CleanSvg(data) ?? throw new InvalidOperationException("Broken drawing.");
                if (ext is null)
                {
                    var name = Uri.TryCreate(url, UriKind.Absolute, out var u) ? u.AbsolutePath : "";
                    if (type != "text/css" && !name.EndsWith(".css", StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("Not a kind of file Webby brings in.");
                    r = new JsonObject { ["text"] = Decode(data) };
                }
                else
                {
                    var kind = KindOf("x" + ext)!;
                    var stem = Regex.Replace(Path.GetFileNameWithoutExtension(Uri.UnescapeDataString(new Uri(url).AbsolutePath)).ToLowerInvariant(), "[^a-z0-9]+", "-").Trim('-');
                    if (stem.Length > 60) stem = stem[..60].Trim('-');
                    if (stem == "") stem = "file";
                    var dir = Directory.CreateDirectory(Path.Combine(Project, "assets", kind)).FullName;
                    string dest;
                    lock (gate)
                    {
                        dest = Path.Combine(dir, stem + ext);
                        for (var i = 2; File.Exists(dest); i++) dest = Path.Combine(dir, $"{stem}-{i}{ext}");
                        File.WriteAllBytes(dest, data);
                    }
                    r = new JsonObject { ["path"] = Path.GetRelativePath(Project, dest).Replace('\\', '/') };
                }
            }
            catch (Exception e) when (e is InvalidOperationException or IOException or UnauthorizedAccessException or ArgumentException or UriFormatException) { r = new JsonObject { ["error"] = e.Message }; }
            lock (gate) results[url] = r;
        });
        return new JsonObject { ["files"] = results, ["assets"] = JsonSerializer.SerializeToNode(ListAssets(), Json) };
    }

    public void Dispose() { _plugins?.Dispose(); _server?.Dispose(); _browser?.Dispose(); _recorder?.Dispose(); _phone?.Dispose(); }

    private sealed class NaturalOrder : IComparer<string>
    {
        public static readonly NaturalOrder Instance = new();
        private static string Key(string s) => Regex.Replace(Path.GetFileName(s).ToLowerInvariant(), @"\d+", m => m.Value.PadLeft(12, '0'));
        public int Compare(string? x, string? y) => string.CompareOrdinal(Key(x ?? ""), Key(y ?? ""));
    }
}
