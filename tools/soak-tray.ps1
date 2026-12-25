$ErrorActionPreference='Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
 & "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /define:SOAK /platform:x64 /optimize+ /out:qa/TraySoak.exe /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Net.Http.dll /r:System.Web.Extensions.dll desktop\QuestTray.cs desktop\TrayClient.cs desktop\Connection.cs tools\TraySoak.cs
 if ($LASTEXITCODE) { throw 'soak compiler error' }
 python -X utf8 tools/soak-tray.py
 if ($LASTEXITCODE) { throw 'soak failed' }
} finally { Pop-Location }
