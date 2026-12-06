param(
    [string]$GithubUser = "sigma36727",
    [string]$RepoName = "wowzzer",
    [string]$Branch = "main"
)

$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$SrcRoot = Join-Path $Root "src"
$Dist = Join-Path $Root "dist"
$ExtensionsDir = Join-Path $Root "extensions"

if (!(Test-Path $Dist)) { New-Item -ItemType Directory -Path $Dist | Out-Null }
if (!(Test-Path $ExtensionsDir)) { New-Item -ItemType Directory -Path $ExtensionsDir | Out-Null }

$TagsById = @{
    "instrumental-cleanup" = @("instrumental", "off-vocal", "karaoke", "cleanup")
    "download-webhook"     = @("webhook", "discord", "ntfy", "home-assistant", "notifications")
}

$Timestamp = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
$Entries = @()

$ExtDirs = Get-ChildItem -Path $SrcRoot -Directory | Sort-Object Name
foreach ($Dir in $ExtDirs) {
    $ManifestPath = Join-Path $Dir.FullName "manifest.json"
    $IndexPath = Join-Path $Dir.FullName "index.js"
    if (!(Test-Path $ManifestPath) -or !(Test-Path $IndexPath)) {
        continue
    }

    $Manifest = Get-Content $ManifestPath -Raw | ConvertFrom-Json
    $ExtName = $Manifest.name

    $ZipPath = Join-Path $Dist "$ExtName.zip"
    $SflxPath = Join-Path $ExtensionsDir "$ExtName.sflx"
    $SpotiflacPath = Join-Path $Dist "$ExtName.spotiflac-ext"

    Remove-Item $ZipPath, $SflxPath, $SpotiflacPath -ErrorAction SilentlyContinue

    Compress-Archive -Path $ManifestPath, $IndexPath -DestinationPath $ZipPath -Force
    Copy-Item $ZipPath $SflxPath -Force
    Copy-Item $ZipPath $SpotiflacPath -Force
    Remove-Item $ZipPath -Force

    $Sha256 = (Get-FileHash -Path $SflxPath -Algorithm SHA256).Hash.ToLower()
    $DownloadUrl = "https://raw.githubusercontent.com/$GithubUser/$RepoName/$Branch/extensions/$ExtName.sflx"
    $Tags = if ($TagsById.ContainsKey($ExtName)) { $TagsById[$ExtName] } else { @("utility") }

    $Entries += [ordered]@{
        id              = $ExtName
        name            = $ExtName
        display_name    = $Manifest.displayName
        version         = $Manifest.version
        description     = $Manifest.description
        download_url    = $DownloadUrl
        sha256          = $Sha256
        category        = "utility"
        tags            = $Tags
        downloads       = 0
        updated_at      = $Timestamp
        min_app_version = "4.3.0"
    }

    Write-Host "Packaged $ExtName v$($Manifest.version) -> extensions/$ExtName.sflx (sha256: $Sha256)"
}

$RegistryPath = Join-Path $Root "registry.json"
$Registry = [ordered]@{
    version    = 1
    updated_at = $Timestamp
    extensions = $Entries
}

$JsonText = ($Registry | ConvertTo-Json -Depth 6).Replace('\u0026', '&').Replace('\u003c', '<').Replace('\u003e', '>')
[System.IO.File]::WriteAllText($RegistryPath, $JsonText + "`n", (New-Object System.Text.UTF8Encoding($false)))

Write-Host "Updated registry.json with $($Entries.Count) extensions."
