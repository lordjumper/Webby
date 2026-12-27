; iscc installer\webby.iss
#define Version GetStringFileInfo("..\dist\Webby\Webby.exe", "ProductVersion")
[Setup]
AppId={{6E0B7C1E-5B0E-4B6B-9C1B-2F6B8D2A7E41}
AppName=Webby
AppVersion={#Version}
AppPublisher=Webby
VersionInfoCompany=Webby
VersionInfoDescription=Webby Setup
VersionInfoVersion={#Version}
VersionInfoTextVersion={#Version}
VersionInfoProductTextVersion={#Version}
DefaultDirName={autopf}\Webby
PrivilegesRequired=lowest
DisableProgramGroupPage=yes
DisableDirPage=auto
DisableReadyPage=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
OutputDir=..\dist
OutputBaseFilename=WebbySetup
SetupIconFile=..\src\Webby\app.ico
UninstallDisplayIcon={app}\Webby.exe
UninstallDisplayName=Webby
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
CloseApplications=yes
RestartApplications=no

[Tasks]
Name: desktopicon; Description: "Add a shortcut to the desktop"

[InstallDelete]
Type: filesandordirs; Name: "{app}\ui"

; these hold nothing of the person's own
[UninstallDelete]
Type: filesandordirs; Name: "{app}\ui"
Type: filesandordirs; Name: "{localappdata}\Webby\WebView2"
Type: filesandordirs; Name: "{localappdata}\Webby\ImportBrowser"
Type: filesandordirs; Name: "{localappdata}\Webby\VideoBrowser"
Type: filesandordirs; Name: "{localappdata}\Webby\Preview"
Type: filesandordirs; Name: "{localappdata}\Webby\Phone"
Type: filesandordirs; Name: "{localappdata}\Webby\Publish"
Type: filesandordirs; Name: "{localappdata}\Webby\Import"
Type: filesandordirs; Name: "{localappdata}\Webby\Video"
Type: filesandordirs; Name: "{localappdata}\Webby\Packs"
Type: filesandordirs; Name: "{localappdata}\Webby\PluginIn"
Type: filesandordirs; Name: "{localappdata}\Webby\Update"
Type: filesandordirs; Name: "{localappdata}\Webby\Tools"
Type: files; Name: "{localappdata}\Webby\open.lock"
Type: dirifempty; Name: "{localappdata}\Webby"

[Files]
Source: "..\dist\Webby\*"; DestDir: "{app}"; Excludes: "*.pdb,*.xml"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{autoprograms}\Webby"; Filename: "{app}\Webby.exe"
Name: "{autodesktop}\Webby"; Filename: "{app}\Webby.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Webby.exe"; Description: "Open Webby"; Flags: nowait postinstall skipifsilent

[Code]
const
  // Webby starts the setup with its own process number when it updates itself
  Synchronize = $00100000;
  Client = 'Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';
  PageUrl = 'https://developer.microsoft.com/microsoft-edge/webview2/';

function OpenProcess(Access: DWORD; Inherit: BOOL; Id: DWORD): THandle; external 'OpenProcess@kernel32.dll stdcall';
function WaitForSingleObject(Handle: THandle; Ms: DWORD): DWORD; external 'WaitForSingleObject@kernel32.dll stdcall';
function CloseHandle(Handle: THandle): BOOL; external 'CloseHandle@kernel32.dll stdcall';

function Updating: Integer;
begin
  Result := StrToIntDef(ExpandConstant('{param:UPDATE|0}'), 0);
end;

var StillOpen: Boolean;

// let the open copy save and close first
function PrepareToInstall(var NeedsRestart: Boolean): String;
var Old: THandle;
begin
  Result := '';
  if Updating = 0 then exit;
  Old := OpenProcess(Synchronize, False, Updating);
  if Old = 0 then exit;
  StillOpen := WaitForSingleObject(Old, 60000) <> 0;
  if StillOpen then Result := 'Webby is still open.';
  CloseHandle(Old);
end;

// open Webby again, updated or not
procedure DeinitializeSetup;
var Code: Integer; App: String;
begin
  if (Updating = 0) or StillOpen then exit;
  try App := ExpandConstant('{app}\Webby.exe'); except exit; end;
  if FileExists(App) then Exec(App, '', '', SW_SHOWNORMAL, ewNoWait, Code);
end;

function HasVersion(Root: Integer; Key: String): Boolean;
var V: String;
begin
  Result := RegQueryStringValue(Root, Key, 'pv', V) and (V <> '') and (V <> '0.0.0.0');
end;

function HasWebView: Boolean;
begin
  Result := HasVersion(HKLM32, 'SOFTWARE\' + Client) or HasVersion(HKCU, 'Software\' + Client);
end;

procedure CurStepChanged(Step: TSetupStep);
var Code: Integer;
begin
  if (Step <> ssPostInstall) or HasWebView or WizardSilent then exit;
  if MsgBox('Webby needs a free Microsoft component called WebView2, which this PC does not have yet.' + #13#10#13#10 + 'Open Microsoft''s download page now? Choose "Evergreen Bootstrapper", run it, then start Webby.', mbConfirmation, MB_YESNO) = IDYES then
    ShellExec('open', PageUrl, '', '', SW_SHOWNORMAL, ewNoWait, Code);
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
begin
  if (Step <> usPostUninstall) or UninstallSilent or not DirExists(ExpandConstant('{localappdata}\Webby')) then exit;
  if MsgBox('Also delete your Webby library, plugins, settings and saved sign-ins?' + #13#10#13#10 + 'Your projects and exported sites stay either way.', mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
    DelTree(ExpandConstant('{localappdata}\Webby'), True, True, True);
end;
