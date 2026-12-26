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

[Files]
Source: "..\dist\Webby\*"; DestDir: "{app}"; Excludes: "*.pdb,*.xml"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{autoprograms}\Webby"; Filename: "{app}\Webby.exe"
Name: "{autodesktop}\Webby"; Filename: "{app}\Webby.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Webby.exe"; Description: "Open Webby"; Flags: nowait postinstall skipifsilent

[Code]
const
  Client = 'Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';
  PageUrl = 'https://developer.microsoft.com/microsoft-edge/webview2/';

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
