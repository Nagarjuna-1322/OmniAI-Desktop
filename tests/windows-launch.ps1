# Native process and frontend-to-Rust IPC check on a Windows CI runner.
[CmdletBinding()]
param([string]$Executable = "src-tauri/target/release/omniai.exe")
$ErrorActionPreference = "Stop"
$exe = (Resolve-Path $Executable).Path
$marker = Join-Path ([System.IO.Path]::GetTempPath()) ("keybot-ready-" + [guid]::NewGuid().ToString("N") + ".txt")
$process = $null
$env:KEYBOT_CI_SMOKE_FILE = $marker
try {
  $process = Start-Process -FilePath $exe -ArgumentList "--ci-smoke" -PassThru
  $deadline = (Get-Date).AddSeconds(45)
  do {
    Start-Sleep -Milliseconds 500
    $process.Refresh()
    if ($process.HasExited) { throw "Keybot exited before its frontend called native layout (exit $($process.ExitCode))" }
    if (Test-Path -LiteralPath $marker) {
      if ((Get-Content -LiteralPath $marker -Raw) -eq "keybot-native-layout-ready") {
        Write-Host "Native Windows launch and frontend-to-Rust layout passed. No microphone/provider data used."
        return
      }
    }
  } while ((Get-Date) -lt $deadline)
  throw "Keybot did not complete native startup in 45 seconds"
} finally {
  Remove-Item Env:KEYBOT_CI_SMOKE_FILE -ErrorAction SilentlyContinue
  if ($process -and -not $process.HasExited) { Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue }
  Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
}
