# Builds an UNSIGNED submission package, not a sideloadable installer.
# Microsoft Store signs it after certification. Never install this output directly.
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$IdentityName,
  [Parameter(Mandatory)][string]$Publisher,
  [Parameter(Mandatory)][string]$PublisherDisplayName,
  [Parameter(Mandatory)][string]$DisplayName,
  [Parameter(Mandatory)][string]$Version,
  [Parameter(Mandatory)][string]$OutputPath,
  [string]$Executable = "src-tauri/target/release/omniai.exe"
)
$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$exe = (Resolve-Path $Executable).Path
$icon = Join-Path $root "src-tauri/icons/128x128.png"
if (-not (Test-Path -LiteralPath $icon -PathType Leaf)) { throw "Keybot icon is missing" }
$sdk = Join-Path ${env:ProgramFiles(x86)} "Windows Kits/10/bin"
$makeAppx = Get-ChildItem -LiteralPath $sdk -Recurse -Filter "makeappx.exe" -File |
  Where-Object { $_.Directory.Name -eq "x64" } |
  Sort-Object @{Expression={$_.Directory.Parent.Name -as [version]}; Descending=$true} |
  Select-Object -First 1
if (-not $makeAppx) { throw "Install the Windows SDK with MakeAppx" }
$stage = Join-Path ([System.IO.Path]::GetTempPath()) ("keybot-msix-" + [Guid]::NewGuid().ToString("N"))
$unpack = $stage + "-check"
$out = [System.IO.Path]::GetFullPath($OutputPath)
if ([System.IO.Path]::GetExtension($out) -ne ".msix") { throw "Output must end in .msix" }
if (Test-Path -LiteralPath $out) { throw "Refusing to overwrite an existing package" }
try {
  New-Item -ItemType Directory -Path (Join-Path $stage "Assets") -Force | Out-Null
  Copy-Item -LiteralPath $exe -Destination (Join-Path $stage "Keybot.exe")
  & node (Join-Path $root "scripts/store-manifest.mjs") (Join-Path $stage "AppxManifest.xml") $IdentityName $Publisher $PublisherDisplayName $DisplayName $Version
  if ($LASTEXITCODE -ne 0) { throw "Invalid Store metadata" }
  Add-Type -AssemblyName System.Drawing
  $source = [Drawing.Image]::FromFile($icon)
  try {
    foreach ($asset in @(@{Name="StoreLogo.png";Size=50},@{Name="Square150x150Logo.png";Size=150},@{Name="Square44x44Logo.png";Size=44})) {
      $size = $asset.Size
      $bitmap = [Drawing.Bitmap]::new($size,$size,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
      $graphics = [Drawing.Graphics]::FromImage($bitmap)
      try {
        $graphics.Clear([Drawing.Color]::Transparent)
        $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $graphics.DrawImage($source,0,0,$size,$size)
        $bitmap.Save((Join-Path (Join-Path $stage "Assets") $asset.Name),[Drawing.Imaging.ImageFormat]::Png)
      } finally { $graphics.Dispose(); $bitmap.Dispose() }
    }
  } finally { $source.Dispose() }
  New-Item -ItemType Directory -Path ([System.IO.Path]::GetDirectoryName($out)) -Force | Out-Null
  & $makeAppx.FullName pack /d $stage /p $out
  if ($LASTEXITCODE -ne 0) { throw "MakeAppx packaging or validation failed" }
  & $makeAppx.FullName unpack /p $out /d $unpack
  if ($LASTEXITCODE -ne 0) { throw "MSIX unpack verification failed" }
  if ((Get-FileHash -LiteralPath (Join-Path $unpack "Keybot.exe")).Hash -ne (Get-FileHash -LiteralPath $exe).Hash) {
    throw "Packaged executable differs from built executable"
  }
  [xml]$manifest = Get-Content -LiteralPath (Join-Path $unpack "AppxManifest.xml") -Raw
  $identity = $manifest.SelectSingleNode("/*[local-name()='Package']/*[local-name()='Identity']")
  if ($identity.GetAttribute("Name") -cne $IdentityName -or $identity.GetAttribute("Publisher") -cne $Publisher -or $identity.GetAttribute("Version") -cne $Version) {
    throw "Packaged identity does not match requested Store identity"
  }
  Get-FileHash -LiteralPath $out -Algorithm SHA256 | Format-List
  Write-Host "Verified unsigned Store submission package. Submit in Partner Center; do not sideload."
} finally {
  Remove-Item -LiteralPath $stage,$unpack -Recurse -Force -ErrorAction SilentlyContinue
}
