param(
    [string]$GithubUser = "<YOUR_GITHUB_USERNAME>",
    [string]$RepoName = "mornye-instrumental-cleanup",
    [string]$Branch = "main"
)

$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Dist = Join-Path $Root "dist"
$ExtensionsDir = Join-Path $Root "extensions"

if (!(Test-Path $Dist)) {
    New-Item -ItemType Directory -Path $Dist | Out-Null
}
if (!(Test-Path $ExtensionsDir)) {
    New-Item -ItemType Directory -Path $ExtensionsDir | Out-Null
}

$Manifest = Get-Content (Join-Path $Root "manifest.json") -Raw | ConvertFrom-Json
$ZipPath = Join-Path $Dist "$($Manifest.name).zip"
$SflxPath = Join-Path $ExtensionsDir "$($Manifest.name).sflx"
$SpotiflacPath = Join-Path $Dist "$($Manifest.name).spotiflac-ext"

Remove-Item $ZipPath, $SflxPath, $SpotiflacPath -ErrorAction SilentlyContinue

Compress-Archive -Path (Join-Path $Root "manifest.json"), (Join-Path $Root "index.js") -DestinationPath $ZipPath -Force
Copy-Item $ZipPath $SflxPath -Force
Copy-Item $ZipPath $SpotiflacPath -Force
Remove-Item $ZipPath -Force

$Sha256 = (Get-FileHash -Path $SflxPath -Algorithm SHA256).Hash.ToLower()
$Timestamp = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")

$RegistryPath = Join-Path $Root "registry.json"
if ($GithubUser -eq "<YOUR_GITHUB_USERNAME>" -and (Test-Path $RegistryPath)) {
    try {
        $ExistingRegistry = Get-Content $RegistryPath -Raw | ConvertFrom-Json
        $ExistingUrl = $ExistingRegistry.extensions[0].download_url
        if ($ExistingUrl -match "raw\.githubusercontent\.com/([^/]+)/([^/]+)/([^/]+)/") {
            if ($Matches[1] -ne "<YOUR_GITHUB_USERNAME>") {
                $GithubUser = $Matches[1]
                $RepoName = $Matches[2]
                $Branch = $Matches[3]
            }
        }
    } catch {
        # Fallback to parameters if existing registry.json cannot be parsed.
    }
}

$DownloadUrl = "https://raw.githubusercontent.com/$GithubUser/$RepoName/$Branch/extensions/$($Manifest.name).sflx"

$Registry = [ordered]@{
    version = 1
    updated_at = $Timestamp
    extensions = @(
        [ordered]@{
            id = $Manifest.name
            name = $Manifest.name
            display_name = $Manifest.displayName
            version = $Manifest.version
            description = $Manifest.description
            download_url = $DownloadUrl
            sha256 = $Sha256
            category = "utility"
            tags = @("instrumental", "off-vocal", "karaoke", "cleanup")
            downloads = 0
            updated_at = $Timestamp
            min_app_version = "4.3.0"
        }
    )
}

$JsonText = ($Registry | ConvertTo-Json -Depth 6).Replace('\u0026', '&').Replace('\u003c', '<').Replace('\u003e', '>')
[System.IO.File]::WriteAllText($RegistryPath, $JsonText + "`n", (New-Object System.Text.UTF8Encoding($false)))

Write-Host "Packaged:"
Write-Host " - $SflxPath"
Write-Host " - $SpotiflacPath"
Write-Host "Updated registry.json (sha256: $Sha256)"
