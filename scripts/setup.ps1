# SPDX-License-Identifier: GPL-3.0-or-later
<#
.SYNOPSIS
  Prepares a Windows machine to develop HerreraTV.

.DESCRIPTION
  Checks every prerequisite and installs what is missing:
    - Git, Rust (rustup), Node.js LTS            (with winget, if missing)
    - Visual Studio C++ build tools, WebView2    (checked; instructions if missing)
    - The pinned Rust toolchain                  (rust-toolchain.toml)
    - pnpm                                       (version pinned in package.json)
    - cargo-deny and typos                       (unless -SkipCargoTools)
    - JavaScript dependencies and git hooks      (pnpm install)

  It is safe to run it again at any time.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
#>
[CmdletBinding()]
param(
    # Skip installing cargo-deny and typos (they take a few minutes to compile).
    [switch] $SkipCargoTools
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$script:problems = @()

function Write-Step([string] $text) { Write-Host "`n==> $text" -ForegroundColor Cyan }
function Write-Ok([string] $text) { Write-Host "    OK  $text" -ForegroundColor Green }
function Write-Problem([string] $text) {
    Write-Host "    !!  $text" -ForegroundColor Yellow
    $script:problems += $text
}

function Test-Command([string] $name) {
    return [bool](Get-Command $name -ErrorAction SilentlyContinue)
}

function Update-SessionPath {
    $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user = [Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = "$machine;$user;$env:USERPROFILE\.cargo\bin"
}

function Install-WithWinget([string] $command, [string] $wingetId, [string] $label) {
    if (Test-Command $command) {
        Write-Ok "$label found"
        return
    }
    if (-not (Test-Command 'winget')) {
        Write-Problem "$label is missing and winget is not available. Install it manually."
        return
    }
    Write-Host "    Installing $label with winget ($wingetId)..."
    winget install --id $wingetId --exact --silent --accept-package-agreements --accept-source-agreements
    Update-SessionPath
    if (Test-Command $command) { Write-Ok "$label installed" }
    else { Write-Problem "$label was installed but is not on PATH yet. Open a new terminal and run this script again." }
}

Write-Step 'Base tools'
Install-WithWinget 'git' 'Git.Git' 'Git'
Install-WithWinget 'rustup' 'Rustlang.Rustup' 'Rust (rustup)'
Install-WithWinget 'node' 'OpenJS.NodeJS.LTS' 'Node.js LTS'

Write-Step 'Visual Studio C++ build tools'
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
$vcTools = $null
if (Test-Path $vswhere) {
    $vcTools = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
}
if ($vcTools) { Write-Ok "C++ build tools found in $vcTools" }
else {
    Write-Problem ('Visual Studio C++ build tools are missing. Install "Build Tools for Visual Studio" with the ' +
        '"Desktop development with C++" workload: https://visualstudio.microsoft.com/visual-cpp-build-tools/')
}

Write-Step 'WebView2 runtime'
$webviewKeys = @(
    'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
    'HKCU:\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
)
$webview = $webviewKeys | Where-Object { Test-Path $_ } | ForEach-Object { (Get-ItemProperty $_).pv } | Select-Object -First 1
if ($webview) { Write-Ok "WebView2 $webview found" }
else { Write-Problem 'WebView2 runtime is missing: https://developer.microsoft.com/microsoft-edge/webview2/' }

Write-Step 'Rust toolchain (rust-toolchain.toml)'
if (Test-Command 'rustup') {
    Push-Location $repoRoot
    try {
        rustup toolchain install --no-self-update
        $rustcVersion = rustc --version
        Write-Ok $rustcVersion
    }
    finally { Pop-Location }
}
else { Write-Problem 'rustup is not available; skipping the Rust toolchain.' }

Write-Step 'pnpm'
$packageJson = Get-Content (Join-Path $repoRoot 'package.json') -Raw | ConvertFrom-Json
$pnpmVersion = ($packageJson.packageManager -split '@')[1]
$currentPnpm = $null
if (Test-Command 'pnpm') { $currentPnpm = (pnpm --version) }
if ($currentPnpm -eq $pnpmVersion) { Write-Ok "pnpm $pnpmVersion found" }
elseif (Test-Command 'npm') {
    Write-Host "    Installing pnpm $pnpmVersion with npm..."
    npm install --global "pnpm@$pnpmVersion"
    Write-Ok "pnpm $(pnpm --version) installed"
}
else { Write-Problem 'npm is not available; cannot install pnpm.' }

if (-not $SkipCargoTools) {
    Write-Step 'Cargo tools (cargo-deny, typos)'
    if (Test-Command 'cargo') {
        foreach ($tool in @(@{ Bin = 'cargo-deny'; Crate = 'cargo-deny' }, @{ Bin = 'typos'; Crate = 'typos-cli' })) {
            if (Test-Command $tool.Bin) { Write-Ok "$($tool.Bin) found" }
            else {
                Write-Host "    Installing $($tool.Crate) (this compiles from source and takes a few minutes)..."
                cargo install --locked $tool.Crate
            }
        }
    }
    else { Write-Problem 'cargo is not available; skipping cargo tools.' }
}

Write-Step 'JavaScript dependencies and git hooks'
if (Test-Command 'pnpm') {
    Push-Location $repoRoot
    try {
        pnpm install
        Write-Ok 'Dependencies installed and git hooks enabled'
    }
    finally { Pop-Location }
}
else { Write-Problem 'pnpm is not available; skipping pnpm install.' }

Write-Host ''
if ($script:problems.Count -eq 0) {
    Write-Host 'All set. Run "pnpm dev" to start the app, or "pnpm check" to run every check.' -ForegroundColor Green
}
else {
    Write-Host 'Setup finished with problems:' -ForegroundColor Yellow
    $script:problems | ForEach-Object { Write-Host "  - $_" -ForegroundColor Yellow }
    exit 1
}
