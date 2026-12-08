# BetterTerm for Windows — one-line installer.
#   irm https://raw.githubusercontent.com/andymerritt07/betterterm-windows/main/install.ps1 | iex
# Downloads the newest installer from GitHub Releases and installs it for the current user
# (no admin rights needed). After that, BetterTerm keeps itself up to date.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

Write-Host 'Finding the latest BetterTerm release...'
$release = Invoke-RestMethod -Uri 'https://api.github.com/repos/andymerritt07/betterterm-windows/releases/latest' -Headers @{ 'User-Agent' = 'BetterTerm-installer' }
$asset = $release.assets | Where-Object { $_.name -like 'BetterTerm-Setup-*.exe' } | Select-Object -First 1
if (-not $asset) { throw 'No installer found in the latest release.' }

$file = Join-Path $env:TEMP $asset.name
Write-Host "Downloading $($asset.name)..."
Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $file -UseBasicParsing
Unblock-File -Path $file

Write-Host 'Installing...'
Start-Process -FilePath $file -ArgumentList '/S' -Wait
Remove-Item $file -ErrorAction SilentlyContinue

$exe = Join-Path $env:LOCALAPPDATA 'Programs\BetterTerm\BetterTerm.exe'
if (Test-Path $exe) {
  Write-Host "BetterTerm $($release.tag_name) is installed. Starting it..."
  Start-Process -FilePath $exe
} else {
  Write-Host 'BetterTerm is installed. Find it in the Start menu.'
}
