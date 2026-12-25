# Run only from the GUI-installed quest-tray directory. Keep preferences and Quest home.
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $PSScriptRoot).Path
if ((Split-Path $root -Leaf) -ne 'quest-tray') {throw 'Run the installed copy only.'}
$manifest = Join-Path $root 'files.json'
$files = Get-Content -LiteralPath $manifest -Raw | ConvertFrom-Json
$allowed = @('bin/QuestTray.exe','workbench/index.html','workbench/app.js','workbench/style.css','workbench/demo.js')
foreach ($sub in @($root,(Join-Path $root 'bin'),(Join-Path $root 'workbench'))) {
  if ((Get-Item -LiteralPath $sub).Attributes -band [IO.FileAttributes]::ReparsePoint) {throw 'Refusing redirected directory.'}
}
foreach ($rel in $allowed) {
  $file = Join-Path $root $rel
  if ((Get-Item -LiteralPath $file).Attributes -band [IO.FileAttributes]::ReparsePoint) {throw 'Refusing redirected file.'}
  $hash = [Security.Cryptography.SHA256]::Create()
  try { $digest = [BitConverter]::ToString($hash.ComputeHash([IO.File]::ReadAllBytes($file))).Replace('-','') }
  finally { $hash.Dispose() }
  if ($digest -ne $files.$rel) {throw "Modified file retained: $rel"}
}
foreach ($rel in $allowed) { Remove-Item -LiteralPath (Join-Path $root $rel) }
Remove-Item -LiteralPath $manifest
foreach ($sub in @('bin','workbench')) {
  $folder = Join-Path $root $sub
  if (-not (Get-ChildItem -LiteralPath $folder -Force)) {[IO.Directory]::Delete($folder,$false)}
}
Write-Output 'Tray removed. Core service, tasks, startup settings and preferences untouched.'
Remove-Item -LiteralPath $PSCommandPath
if (-not (Get-ChildItem -LiteralPath $root -Force)) {[IO.Directory]::Delete($root,$false)}
