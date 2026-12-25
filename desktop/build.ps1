$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
if (!(Test-Path -LiteralPath ../qa)) {New-Item -ItemType Directory -Path ../qa | Out-Null}
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (!(Test-Path $compiler)) {throw 'Requires Windows .NET Framework 4.8 (x64)'}
& $compiler /nologo /target:winexe /platform:x64 /optimize+ /out:../qa/QuestTray.exe /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Net.Http.dll /r:System.Web.Extensions.dll QuestTray.cs TrayClient.cs Connection.cs
if ($LASTEXITCODE) {throw 'Compilation failed'}
$version = (Get-Content -LiteralPath ../package.json -Raw -Encoding UTF8 | ConvertFrom-Json).version
$actual = (Get-Item -LiteralPath ../qa/QuestTray.exe).VersionInfo.ProductVersion
if ($version -cne $actual) {throw "QuestTray ProductVersion $actual does not match package version $version"}
$hash = [Security.Cryptography.SHA256]::Create()
try {
  [BitConverter]::ToString($hash.ComputeHash([IO.File]::ReadAllBytes((Resolve-Path ../qa/QuestTray.exe).Path))).Replace('-','').ToLowerInvariant() | Set-Content -Encoding ascii ../install/tray.sha256
} finally { $hash.Dispose() }
} finally { Pop-Location }
