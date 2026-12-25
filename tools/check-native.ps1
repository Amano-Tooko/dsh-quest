$ErrorActionPreference='Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
 & "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:exe /main:TrayChecks /platform:x64 /optimize+ /out:qa/TrayChecks.exe /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Net.Http.dll /r:System.Web.Extensions.dll desktop\QuestTray.cs desktop\TrayClient.cs desktop\Connection.cs tools\TrayChecks.cs
 if ($LASTEXITCODE) { throw 'desktop test compiler error' }
 node tools/check-native.mjs
 if ($LASTEXITCODE) { throw 'desktop check failed' }
} finally { Pop-Location }
