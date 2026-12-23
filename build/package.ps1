# Builds release\VoxTidy-<version>-setup.exe and release\VoxTidy-<version>-portable.zip.
param([Parameter(Mandatory)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$release = Join-Path $root 'release'
$portable = Join-Path $release 'portable\VoxTidy'
$target = Join-Path $root 'src-tauri\target'
$bundle = Join-Path $target 'release\bundle\nsis'
Set-Location $root
foreach ($folder in $release, $bundle) { if (Test-Path $folder) { Remove-Item $folder -Recurse -Force } }
New-Item -ItemType Directory $portable, $target -Force | Out-Null

node build/notices.cjs "$target\THIRD-PARTY-NOTICES.txt"
if ($LASTEXITCODE) { throw 'Could not write the license notices' }

$config = Join-Path $target 'version.json'
$json = @{
    version = $Version
    bundle  = @{ resources = @{ 'target/THIRD-PARTY-NOTICES.txt' = 'THIRD-PARTY-NOTICES.txt'; '../LICENSE' = 'LICENSE.txt' } }
} | ConvertTo-Json -Depth 5
[IO.File]::WriteAllText($config, $json)
npx tauri build --config $config
if ($LASTEXITCODE) { throw 'tauri build failed' }
Move-Item "$bundle\*-setup.exe" (Join-Path $release "VoxTidy-$Version-setup.exe")

Copy-Item "$target\release\VoxTidy.exe", "$target\THIRD-PARTY-NOTICES.txt" $portable
Copy-Item LICENSE (Join-Path $portable 'LICENSE.txt')
Set-Content (Join-Path $portable 'portable.txt') 'This file makes VoxTidy keep its settings in this folder.' -Encoding Ascii
Compress-Archive $portable (Join-Path $release "VoxTidy-$Version-portable.zip")
Get-ChildItem $release -File | ForEach-Object { '{0} ({1:N1} MB)' -f $_.Name, ($_.Length / 1MB) }
