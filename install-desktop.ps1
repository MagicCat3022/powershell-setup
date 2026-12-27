<#
.SYNOPSIS
    Installs the Windows desktop setup stored in desktop\ and tern\ on this
    machine, or exports this machine's setup into them.

.DESCRIPTION
    Idempotent — safe to re-run after `git pull`. Each part installs alone, and
    installs the programs it needs with winget or from their release page:

      Widgets       Rainmeter, the Big Sur skin pack with bigsur.patch, and the
                    DesktopFeed skins. Python runs their helper.
      GlassFolders  Rainmeter, Big Sur for its look, the glass folders, and the
                    recycle bin.
      Taskbar       Windhawk with its rule and mods, and Everything for folder
                    sizes. The rule goes in first, because it limits which
                    programs Windhawk loads into. The clock mod shows a Razer
                    headset's battery, so it needs Razer Synapse and Widgets.
      WindowKeys    Komorebi, whkd, their settings and scripts, and PowerToys.
                    Python runs the scripts.
      WindowsLook   Dark mode, and the Explorer and taskbar settings.
      Tern          The Tern settings, theme, and plugins.

    The widget positions suit a 1920x1080 main screen. Install shifts them to fit
    another size, and leaves a widget that Rainmeter already lists where it is.

    Nothing starts during the install. Sign out and in to start it all.

    The repo is public, so it holds no third-party files and no personal data.
    Export writes personal data to private\, which git ignores: the weather
    location and the shortcuts in the glass folders. Copy private\ to a new
    machine by hand before installing. Install works without it.

    Text files in the repo are UTF-8 and hold {{TOKEN}} in place of a machine
    path. Install fills in the paths and writes the encoding each program reads.

    A file that install would overwrite with different content is copied first to
    Documents\powershell-setup backups\<timestamp>\.

.PARAMETER Part
    The parts to install or export. Defaults to all of them.

.PARAMETER Export
    Copy from this machine into the repo.

.PARAMETER Root
    Install into this folder in place of the user's real folders. For tests:
    together with -SkipExternal it leaves the live setup alone.

.PARAMETER SkipExternal
    Skip winget, the Windhawk program, the registry, and starting or stopping
    programs. Downloads still run.
#>
[CmdletBinding()]
param(
    [ValidateSet('Widgets', 'GlassFolders', 'Taskbar', 'WindowKeys', 'WindowsLook', 'Tern')]
    [string[]]$Part = @('Widgets', 'GlassFolders', 'Taskbar', 'WindowKeys', 'WindowsLook', 'Tern'),
    [switch]$Export,
    [string]$Root,
    [switch]$SkipExternal
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if ($Root -and -not $SkipExternal) { throw '-Root needs -SkipExternal: the registry and winget always change the real machine.' }
if ($Root -and $Export) { throw '-Root applies to an install only.' }

$store   = Join-Path $PSScriptRoot 'desktop'
$private = Join-Path $PSScriptRoot 'private'

if ($Root) {
    $Root      = [IO.Path]::GetFullPath($Root)
    $userHome  = $Root
    $documents = Join-Path $Root 'Documents'
    $local     = Join-Path $Root 'AppData\Local'
    $roaming   = Join-Path $Root 'AppData\Roaming'
} else {
    $userHome  = $HOME
    $documents = [Environment]::GetFolderPath('MyDocuments')
    $local     = $env:LOCALAPPDATA
    $roaming   = $env:APPDATA
}
$rainmeter = Join-Path $documents 'Rainmeter\Skins'
$folders   = Join-Path $documents 'Desktop Folders'
$komorebi  = Join-Path $documents 'Komorebi setup'
$windhawk  = Join-Path $local 'Programs\Windhawk'
$mods      = Join-Path $windhawk 'AppData\Engine\Mods'
$pythonw   = Join-Path $local 'Programs\Python\Python314\pythonw.exe'

$downloads = @{
    BigSur   = @{ Url = 'https://github.com/fediaFedia/BigSurRainmeter/releases/download/1.5.0/big_sur_27_for_rainmeter_by_fediafedia_de07mou.zip'
                  Hash = '3fd2a8435d5ad59edea0e469ed50b48d64d896314991e5e312b8bb31fce26e99' }
    Komorebi = @{ Url = 'https://github.com/LGUG2Z/komorebi/releases/download/v0.1.41/komorebi-0.1.41-x86_64-pc-windows-msvc.zip'
                  Hash = '838b1cbe551dbfada306a91e23fd536f8cea059ff619ad98495379e5228055b9' }
    Whkd     = @{ Url = 'https://github.com/LGUG2Z/whkd/releases/download/v0.2.10/whkd-0.2.10-x86_64-pc-windows-msvc.zip'
                  Hash = '1c57d2132a27e288955ed5101125cdb3c9ceb902d72b872ddbb2d7f8ad77a58d' }
    KomorebiApps = @{ Url = 'https://raw.githubusercontent.com/LGUG2Z/komorebi-application-specific-configuration/eeade178136050c3c7b5447e3644995e00446867/applications.json'
                  Hash = '651d7d418bc4776d15d010811c9912760486d97c0185912b32db1a1fe3a5c62a' }
    Windhawk = @{ Url = 'https://github.com/ramensoftware/windhawk/releases/download/v1.7.3/windhawk_setup_offline.exe'
                  Hash = '4d93016570f982326eebdfc9068e924ff21f6448534ea32672bb4c1d52a8193b' }
}

# Each folder the repo mirrors. Utf16 names the files Rainmeter and Windhawk read as UTF-16.
$trees = @(
    @{ Part = 'Widgets';      Name = 'DesktopFeed skin';  Store = 'desktop\rainmeter\DesktopFeed';  Live = "$rainmeter\DesktopFeed";  Utf16 = '\.(ini|inc|lua)$'; Skip = '(^|\\)(Fonts|lib|__pycache__)\\' }
    @{ Part = 'GlassFolders'; Name = 'GlassFolders skin'; Store = 'desktop\rainmeter\GlassFolders'; Live = "$rainmeter\GlassFolders"; Utf16 = '\.(ini|inc)$'; Skip = '(^|\\)Fonts\\' }
    @{ Part = 'WindowKeys';   Name = 'Komorebi settings'; Store = 'desktop\komorebi';               Live = $komorebi;                 Skip = '^(PowerToys settings before|__pycache__)\\|^(komorebi\.bar|applications)\.json$' }
    @{ Part = 'Taskbar';      Name = 'Windhawk mods';     Store = 'desktop\windhawk\mods';          Live = $mods;                     Utf16 = '\.ini$';       Skip = '\\|\.(?!ini$)[^.]+$' }
    @{ Part = 'Tern';         Name = 'Tern theme';        Store = 'tern\themes';                    Live = "$roaming\Tern\themes" }
    @{ Part = 'Tern';         Name = 'Tern plugin attention-flash'; Store = 'tern\plugins\attention-flash'; Live = "$roaming\Tern\plugins\attention-flash" }
    @{ Part = 'Tern';         Name = 'Tern plugin tab-tools';       Store = 'tern\plugins\tab-tools';       Live = "$roaming\Tern\plugins\tab-tools" }
)
$ternSettings   = @{ Store = 'tern\settings.json';           Live = "$roaming\Tern\settings.json" }
$windhawkRule   = @{ Store = 'desktop\windhawk\engine.ini';  Live = "$windhawk\AppData\Engine\settings.ini"; Utf16 = $true }
$playerStorage  = @{ Store = 'desktop\windhawk\player.ini';  Live = "$windhawk\AppData\Engine\ModsWritable\taskbar-fluent-media-player.ini"; Utf16 = $true }
$widgetLayout   = @{ Store = 'desktop\rainmeter\Rainmeter.ini'; Live = "$roaming\Rainmeter\Rainmeter.ini"; Utf16 = $true }

function Write-Step($msg)  { Write-Host "  $msg" }
function Write-Ok($msg)    { Write-Host "  [ok]    $msg" -ForegroundColor Green }
function Write-Add($msg)   { Write-Host "  [added] $msg" -ForegroundColor Cyan }
function Write-Warn2($msg) { Write-Host "  [warn]  $msg" -ForegroundColor Yellow }

$backupRoot = Join-Path $documents "powershell-setup backups\$(Get-Date -Format yyyyMMdd-HHmmss)"
$script:backedUp = 0

$direction = if ($Export) { 'this machine -> repo' } else { "repo -> $userHome" }
Write-Host "`ninstall-desktop $direction`n"
if (-not $Export -and -not (Test-Path -LiteralPath $store)) { throw "Missing $store — is the repo complete?" }

# ── helpers ─────────────────────────────────────────────────────────────────

# Longest path first, so AppData\Local is not read as a folder of HOME.
$tokens = [ordered]@{ PYTHONW = $pythonw; LOCALAPPDATA = $local; APPDATA = $roaming; DOCUMENTS = $documents; HOME = $userHome }

function ConvertTo-Tokens([string]$text) {
    foreach ($name in $tokens.Keys) {
        $text = $text.Replace($tokens[$name], "{{$name}}", [StringComparison]::OrdinalIgnoreCase)
        $text = $text.Replace($tokens[$name].Replace('\', '/'), "{{$name/}}", [StringComparison]::OrdinalIgnoreCase)
    }
    return $text
}

function ConvertFrom-Tokens([string]$text) {
    foreach ($name in $tokens.Keys) {
        $text = $text.Replace("{{$name}}", $tokens[$name]).Replace("{{$name/}}", $tokens[$name].Replace('\', '/'))
    }
    return $text
}

function Write-Managed([string]$dst, [byte[]]$bytes) {
    $state = 'added'
    if (Test-Path -LiteralPath $dst) {
        if ([Linq.Enumerable]::SequenceEqual([IO.File]::ReadAllBytes($dst), $bytes)) { return 'same' }
        if (-not $Export) {
            $backup = Join-Path $backupRoot ([IO.Path]::GetRelativePath($userHome, $dst))
            New-Item -ItemType Directory -Force -Path (Split-Path $backup -Parent) | Out-Null
            Copy-Item -LiteralPath $dst -Destination $backup -Force
            $script:backedUp++
        }
        $state = 'updated'
    }
    New-Item -ItemType Directory -Force -Path (Split-Path $dst -Parent) | Out-Null
    [IO.File]::WriteAllBytes($dst, $bytes)
    return $state
}

function Get-Utf8Bytes([string]$text) { return ,[Text.UTF8Encoding]::new($false).GetBytes($text) }

function Copy-Text([string]$src, [string]$dst, [bool]$utf16) {
    $text = [IO.File]::ReadAllText($src)
    if ($Export) { return Write-Managed $dst (Get-Utf8Bytes (ConvertTo-Tokens $text)) }
    $text = ConvertFrom-Tokens $text
    if ($utf16) { return Write-Managed $dst ([byte[]](0xFF, 0xFE) + [Text.Encoding]::Unicode.GetBytes($text)) }
    return Write-Managed $dst (Get-Utf8Bytes $text)
}

function Show-State([string]$label, [string[]]$states) {
    $changes = @($states | Where-Object { $_ -ne 'same' } | Group-Object | ForEach-Object { "$($_.Count) $($_.Name)" })
    if ($changes) { Write-Add "$label ($($changes -join ', '))" } else { Write-Ok $label }
}

function Sync-Tree($tree, [string[]]$without) {
    $repo = Join-Path $PSScriptRoot $tree.Store
    $src, $dst = if ($Export) { $tree.Live, $repo } else { $repo, $tree.Live }
    $names = @(Get-ChildItem -LiteralPath $src -Recurse -File | ForEach-Object { [IO.Path]::GetRelativePath($src, $_.FullName) } |
        Where-Object { (-not $tree.Skip -or $_ -notmatch $tree.Skip) -and $_ -notin $without })
    $states = @(foreach ($name in $names) {
        Copy-Text (Join-Path $src $name) (Join-Path $dst $name) ($tree.Utf16 -and $name -match $tree.Utf16)
    })
    if ($Export) {
        foreach ($file in Get-ChildItem -LiteralPath $dst -Recurse -File) {
            if ($names -notcontains [IO.Path]::GetRelativePath($dst, $file.FullName)) { Remove-Item -LiteralPath $file.FullName; $states += 'removed' }
        }
    }
    Show-State $tree.Name $states
}

function Sync-File($file, [string]$label) {
    $repo = Join-Path $PSScriptRoot $file.Store
    $src, $dst = if ($Export) { $file.Live, $repo } else { $repo, $file.Live }
    Show-State $label @(Copy-Text $src $dst ([bool]$file.Utf16))
}

function Get-Download([string]$name) {
    $item = $downloads[$name]
    $path = Join-Path $temp ([IO.Path]::GetFileName($item.Url))
    Write-Step "    downloading $name..."
    Invoke-WebRequest -Uri $item.Url -OutFile $path
    $hash = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash
    if ($hash -ne $item.Hash) { throw "$name does not match its known checksum: $hash" }
    return $path
}

function Set-IniValue([string]$path, [string]$key, [string]$value) {
    $text = [IO.File]::ReadAllText($path)
    $pattern = [regex]"(?m)^$([regex]::Escape($key))=[^\r\n]*"
    if (-not $pattern.IsMatch($text)) { throw "$path has no $key setting." }
    return Write-Managed $path (Get-Utf8Bytes $pattern.Replace($text, "$key=$($value.Replace('$', '$$'))", 1))
}

function Set-Registry([string]$key, [string]$name, $value, [string]$type = 'DWord') {
    if (-not (Test-Path $key)) { New-Item -Path $key -Force | Out-Null }
    if ((Get-ItemProperty -Path $key -Name $name -ErrorAction SilentlyContinue).$name -eq $value) { return 'same' }
    New-ItemProperty -Path $key -Name $name -Value $value -PropertyType $type -Force | Out-Null
    return 'updated'
}

function Set-SignIn([string]$name, [string]$command) {
    if ($SkipExternal) { return }
    Show-State "start at sign-in: $name" @(Set-Registry 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' $name $command 'String')
}

function Get-IniSections([string]$path) {
    return [regex]::Matches([IO.File]::ReadAllText($path), '(?ms)^\[[^\]\r\n]+\].*?(?=^\[|\z)').Value | ForEach-Object { $_.TrimEnd() }
}

function Update-Json([string]$path, [scriptblock]$edit) {
    $json = if (Test-Path -LiteralPath $path) { [IO.File]::ReadAllText($path) | ConvertFrom-Json -AsHashtable } else { @{} }
    $before = $json | ConvertTo-Json -Depth 30 -Compress
    & $edit $json
    $after = $json | ConvertTo-Json -Depth 30 -Compress
    if ($after -eq $before) { return 'same' }
    return Write-Managed $path (Get-Utf8Bytes $after)
}

# ── export ──────────────────────────────────────────────────────────────────

if ($Export) {
    foreach ($tree in $trees | Where-Object { $_.Part -in $Part }) { Sync-Tree $tree }
    if ($Part -contains 'Tern') { Sync-File $ternSettings 'Tern settings' }

    if ($Part -contains 'Taskbar') {
        Sync-File $windhawkRule 'Windhawk rule'
        # The player keeps its own copy of its settings. The rest of the file is a cache.
        $kept = ([IO.File]::ReadAllText($playerStorage.Live) -split '\r?\n') -match '^(\[LocalStorage\]|SavedSettings|WindhawkBaseline|\w*Migrated)'
        Show-State 'media player settings' @(Write-Managed (Join-Path $PSScriptRoot $playerStorage.Store) (Get-Utf8Bytes (($kept -join "`r`n") + "`r`n")))
    }

    if ($Part -contains 'Widgets' -or $Part -contains 'GlassFolders') {
        # The loaded skins make the layout, with the hotkey table, which is hidden until its key shows it.
        $sections = Get-IniSections $widgetLayout.Live | Where-Object { $_ -match '^\[DesktopFeed\\Hotkeys\]' -or ($_ -notmatch '^\[Rainmeter\]' -and $_ -match '(?m)^Active=[1-9]') }
        Show-State 'widget layout' @(Write-Managed (Join-Path $PSScriptRoot $widgetLayout.Store) (Get-Utf8Bytes (ConvertTo-Tokens (($sections -join "`r`n`r`n") + "`r`n"))))
    }

    Write-Step "`nPersonal data in private\ (ignored by git)..."
    if ($Part -contains 'Widgets') {
        $global = [IO.File]::ReadAllText("$rainmeter\BigSur\@Resources\Global.inc")
        $location = [ordered]@{}
        foreach ($key in 'Latitude', 'Longitude') { $location[$key] = [regex]::Match($global, "(?m)^$key=([^\r\n]*)").Groups[1].Value }
        Show-State 'weather location' @(Write-Managed "$private\location.json" (Get-Utf8Bytes ($location | ConvertTo-Json)))
    }
    if ($Part -contains 'GlassFolders') {
        $shell = New-Object -ComObject WScript.Shell
        $links = @(foreach ($file in Get-ChildItem -LiteralPath $folders -Recurse -File -Include '*.lnk', '*.url') {
            $entry = [ordered]@{ Path = [IO.Path]::GetRelativePath($folders, $file.FullName); File = [Convert]::ToBase64String([IO.File]::ReadAllBytes($file.FullName)) }
            if ($file.Extension -eq '.lnk') {
                $link = $shell.CreateShortcut($file.FullName)
                $entry.Target = ConvertTo-Tokens $link.TargetPath
                $entry.StartIn = ConvertTo-Tokens $link.WorkingDirectory
                $entry.Icon = ConvertTo-Tokens $link.IconLocation
                $entry.Arguments = ConvertTo-Tokens $link.Arguments
            }
            $entry
        })
        Show-State "$($links.Count) folder shortcuts" @(Write-Managed "$private\shortcuts.json" (Get-Utf8Bytes (ConvertTo-Json $links -Depth 5)))
    }

    Write-Host "`nDone. Review the diff in desktop\ and tern\ before committing. Copy private\ to the new machine by hand.`n" -ForegroundColor Green
    return
}

# ── install ─────────────────────────────────────────────────────────────────

$temp = Join-Path ([IO.Path]::GetTempPath()) "install-desktop-$(Get-Random)"
New-Item -ItemType Directory -Force -Path $temp | Out-Null

function Install-Programs {
    if ($Part -contains 'Taskbar') {
        if (Get-Process 'League of Legends', 'VALORANT*' -ErrorAction SilentlyContinue) { throw 'Close your Riot game first, then run this again.' }
        if (Test-Path "$env:ProgramFiles\Windhawk\windhawk.exe") { throw 'Windhawk is already installed for all users. A second copy would clash with it, so add the mods in that one by hand.' }
    }

    Write-Step 'Programs...'
    $programs = @(
        @{ For = 'Widgets', 'GlassFolders'; Id = 'Rainmeter.Rainmeter';  Found = { Test-Path "$env:ProgramFiles\Rainmeter\Rainmeter.exe" } }
        @{ For = 'WindowKeys';              Id = 'Microsoft.PowerToys';  Found = { (Test-Path "$local\PowerToys\PowerToys.exe") -or (Test-Path "$env:ProgramFiles\PowerToys\PowerToys.exe") } }
        @{ For = 'Taskbar';                 Id = 'voidtools.Everything'; Found = { Test-Path "$env:ProgramFiles\Everything\Everything.exe" } }
        @{ For = 'Widgets', 'WindowKeys';   Id = 'Python.Python.3.14';   Found = { Test-Path $pythonw } }
    )
    foreach ($program in $programs | Where-Object { $_.For | Where-Object { $_ -in $Part } }) {
        if (& $program.Found) { Write-Ok $program.Id; continue }
        $scope = if ($program.Id -eq 'Python.Python.3.14') { '--scope', 'user' } else { @() }
        winget install --id $program.Id --exact --source winget --silent @scope --accept-package-agreements --accept-source-agreements
        if (& $program.Found) { Write-Add $program.Id } else { Write-Warn2 "$($program.Id) was not installed (winget exit $LASTEXITCODE). Install it, then run this again." }
    }

    # These programs save their settings when they close, over the ones written below.
    Write-Step "`nClosing the programs this changes..."
    if ($Part -contains 'WindowKeys') {
        if (Test-Path "$komorebi\stop.py") { & ($pythonw -replace 'pythonw\.exe$', 'python.exe') "$komorebi\stop.py" }
        Get-Process PowerToys -ErrorAction SilentlyContinue | Stop-Process -Force
    }
    if ($Part -contains 'Taskbar') {
        if ((Test-Path "$windhawk\windhawk.exe") -and (Get-Process windhawk -ErrorAction SilentlyContinue)) { Start-Process "$windhawk\windhawk.exe" -ArgumentList '-exit', '-wait' -Wait }
        if (Get-Process Everything -ErrorAction SilentlyContinue) { & "$env:ProgramFiles\Everything\Everything.exe" -exit; Start-Sleep 3 }
    }
    if (($Part -contains 'Widgets' -or $Part -contains 'GlassFolders') -and (Get-Process Rainmeter -ErrorAction SilentlyContinue)) {
        & "$env:ProgramFiles\Rainmeter\Rainmeter.exe" !Quit; Wait-Process Rainmeter -Timeout 15 -ErrorAction SilentlyContinue
    }
    Write-Ok 'closed'
}

function Install-WindowKeys {
    Write-Step "`nKomorebi..."
    $bin = Join-Path $local 'Programs\Komorebi'
    if ((Test-Path "$bin\komorebi.exe") -and (Test-Path "$bin\whkd.exe")) {
        Write-Ok 'Komorebi and whkd'
    } else {
        New-Item -ItemType Directory -Force -Path $bin | Out-Null
        foreach ($name in 'Komorebi', 'Whkd') { Expand-Archive -LiteralPath (Get-Download $name) -DestinationPath $bin -Force }
        Write-Add 'Komorebi 0.1.41 and whkd 0.2.10'
    }

    foreach ($tree in $trees | Where-Object { $_.Part -eq 'WindowKeys' }) { Sync-Tree $tree }
    if (-not (Test-Path "$komorebi\applications.json")) { Copy-Item (Get-Download 'KomorebiApps') $komorebi }

    $powerToys = Join-Path $local 'Microsoft\PowerToys'
    Show-State 'PowerToys: Win + drag on, FancyZones off' @(
        Update-Json "$powerToys\settings.json" {
            param($json)
            if (-not $json.enabled) { $json.enabled = @{} }
            $json.startup = $true
            $json.enabled.GrabAndMove = $true
            $json.enabled.FancyZones = $false
        }
        Update-Json "$powerToys\GrabAndMove\settings.json" {
            param($json)
            if (-not $json.properties) { $json.properties = @{}; $json.name = 'GrabAndMove'; $json.version = '1.0' }
            # 1 is the Win key.
            $json.properties.modifierKey = @{ value = 1 }
        }
    )
    Set-SignIn 'Komorebi' "`"$pythonw`" `"$komorebi\start.py`""
}

# Both widget parts take their colours and fonts from the Big Sur pack.
function Install-BigSur([string]$skin) {
    $bigSur = Join-Path $rainmeter 'BigSur'
    $patched = 'OnUnfocusAction=\[!CommandMeasure Feed "PlayerLostFocus\(\)"'
    if (Test-Path "$bigSur\Widgets\Double\Music\Item.ini") {
        if (Select-String -LiteralPath "$bigSur\Widgets\Double\Music\Item.ini" -Pattern $patched -Quiet) { Write-Ok 'Big Sur skins' }
        else { Write-Warn2 "Another copy of Big Sur is in $bigSur, so it was left alone. Move it away and run this again to use the changed one." }
    } else {
        Expand-Archive -LiteralPath (Get-Download 'BigSur') -DestinationPath "$temp\bigsur"
        # A .rmskin file is a zip archive.
        Copy-Item (Get-Item "$temp\bigsur\*.rmskin").FullName "$temp\pack.zip"
        Expand-Archive -LiteralPath "$temp\pack.zip" -DestinationPath "$temp\pack"
        Push-Location "$temp\pack\BigSur\Skins\BigSur"
        try {
            git -c core.autocrlf=false apply --whitespace=nowarn "$store\rainmeter\bigsur.patch"
            if ($LASTEXITCODE -ne 0) { throw 'The Big Sur patch did not apply.' }
        } finally { Pop-Location }
        New-Item -ItemType Directory -Force -Path $rainmeter, "$roaming\Rainmeter\Plugins" | Out-Null
        Copy-Item "$temp\pack\BigSur\Skins\BigSur" $rainmeter -Recurse
        Copy-Item "$temp\pack\BigSur\Plugins\64bit\*.dll" "$roaming\Rainmeter\Plugins"
        Write-Add 'Big Sur skins 1.5.0 with the changes in bigsur.patch'
    }

    # The font files come with the pack. Its licence does not cover a copy in this repo.
    $states = foreach ($font in Get-ChildItem -LiteralPath "$bigSur\@Resources\Fonts" -File) {
        Write-Managed "$rainmeter\$skin\@Resources\Fonts\$($font.Name)" ([IO.File]::ReadAllBytes($font.FullName))
    }
    Show-State "$skin fonts" @($states)
    Set-SignIn 'Rainmeter' "$env:ProgramFiles\Rainmeter\Rainmeter.exe"
}

function Add-WidgetLayout([string]$pattern) {
    Add-Type -Namespace SetupNative -Name Screen -MemberDefinition @'
[DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr window);
[DllImport("gdi32.dll")] public static extern int GetDeviceCaps(IntPtr context, int index);
'@
    # 118 and 117 are the main screen's width and height in real pixels, whatever its scale.
    $screen = [SetupNative.Screen]::GetDC([IntPtr]::Zero)
    $wider  = [SetupNative.Screen]::GetDeviceCaps($screen, 118) - 1920
    $taller = [SetupNative.Screen]::GetDeviceCaps($screen, 117) - 1080

    $text = if (Test-Path -LiteralPath $widgetLayout.Live) { [IO.File]::ReadAllText($widgetLayout.Live) } else { '[Rainmeter]' }
    $added = 0
    foreach ($section in Get-IniSections (Join-Path $PSScriptRoot $widgetLayout.Store)) {
        $name = [regex]::Match($section, '^\[([^\]]+)\]').Groups[1].Value
        if ($name -notmatch $pattern -or $text -match "(?mi)^\[$([regex]::Escape($name))\]") { continue }
        $x = [int][regex]::Match($section, '(?m)^WindowX=(-?\d+)').Groups[1].Value
        $y = [int][regex]::Match($section, '(?m)^WindowY=(-?\d+)').Groups[1].Value
        if ($name -match '^GlassFolders\\|\\RecycleBin$') {
            # The folders keep their distance to the left or right edge.
            if ($x -ge 960) { $x += $wider }
        } else {
            # The widgets keep to the middle of the bottom edge, and the hotkey table to the centre.
            $x += $wider / 2
            $y += if ($name -eq 'DesktopFeed\Hotkeys') { $taller / 2 } else { $taller }
        }
        $section = $section -replace '(?m)^WindowX=-?\d+', "WindowX=$([Math]::Max(0, [int]$x))" -replace '(?m)^WindowY=-?\d+', "WindowY=$([Math]::Max(0, [int]$y))"
        $text = $text.TrimEnd() + "`r`n`r`n" + (ConvertFrom-Tokens $section) + "`r`n"
        $added++
    }
    if (-not $added) { Write-Ok 'widget layout'; return }
    Write-Managed $widgetLayout.Live ([byte[]](0xFF, 0xFE) + [Text.Encoding]::Unicode.GetBytes($text)) | Out-Null
    Write-Add "widget layout ($added placed)"
}

function Install-Widgets {
    Write-Step "`nWidgets..."
    Install-BigSur 'DesktopFeed'
    foreach ($tree in $trees | Where-Object { $_.Part -eq 'Widgets' }) { Sync-Tree $tree }
    Add-WidgetLayout '^(DesktopFeed|BigSur)\\(?!.*RecycleBin$)'

    $bigSur = Join-Path $rainmeter 'BigSur'
    $python = $pythonw -replace 'pythonw\.exe$', 'python.exe'
    if ($Root) { $python = Join-Path $env:LOCALAPPDATA 'Programs\Python\Python314\python.exe' }
    $lib = "$rainmeter\DesktopFeed\@Resources\lib"
    if (Test-Path "$lib\winrt") {
        Write-Ok 'widget Python packages'
    } elseif (Test-Path $python) {
        & $python -m pip install --quiet --disable-pip-version-check --target $lib -r "$store\rainmeter\requirements.txt"
        if ($LASTEXITCODE -eq 0) { Write-Add 'widget Python packages' } else { Write-Warn2 "pip failed (exit $LASTEXITCODE). The play history widget stays empty until this works." }
    } else {
        Write-Warn2 'Python is missing, so the Agents, Pull requests, and history widgets stay empty.'
    }

    if (Test-Path "$private\location.json") {
        $location = Get-Content -LiteralPath "$private\location.json" -Raw | ConvertFrom-Json
        Show-State 'weather location' @(foreach ($key in 'Latitude', 'Longitude') { Set-IniValue "$bigSur\@Resources\Global.inc" $key $location.$key })
    } else {
        Write-Warn2 'No private\location.json: set Latitude and Longitude in BigSur\@Resources\Global.inc for the weather widget.'
    }
}

function Install-GlassFolders {
    Write-Step "`nGlass folders..."
    Install-BigSur 'GlassFolders'
    foreach ($tree in $trees | Where-Object { $_.Part -eq 'GlassFolders' }) { Sync-Tree $tree }
    Add-WidgetLayout '^GlassFolders\\|\\RecycleBin$'
    foreach ($skin in Get-ChildItem -LiteralPath "$store\rainmeter\GlassFolders" -Directory | Where-Object Name -ne '@Resources') {
        New-Item -ItemType Directory -Force -Path "$folders\$($skin.Name)" | Out-Null
    }
    if (Test-Path "$private\shortcuts.json") {
        $shell = New-Object -ComObject WScript.Shell
        $missing = @()
        $links = @(Get-Content -LiteralPath "$private\shortcuts.json" -Raw | ConvertFrom-Json)
        $states = foreach ($entry in $links) {
            $path = Join-Path $folders $entry.Path
            # A shortcut that is already here can point somewhere the user chose.
            if (Test-Path -LiteralPath $path) { 'same' } else {
                Write-Managed $path ([Convert]::FromBase64String($entry.File))
                if ("$($entry.Target)$($entry.StartIn)$($entry.Icon)$($entry.Arguments)".Contains('{{')) {
                    $link = $shell.CreateShortcut($path)
                    $link.TargetPath       = ConvertFrom-Tokens $entry.Target
                    $link.WorkingDirectory = ConvertFrom-Tokens $entry.StartIn
                    $link.IconLocation     = ConvertFrom-Tokens $entry.Icon
                    $link.Arguments        = ConvertFrom-Tokens $entry.Arguments
                    $link.Save()
                }
            }
            if ($entry.Target -and -not (Test-Path -LiteralPath (ConvertFrom-Tokens $entry.Target))) { $missing += [IO.Path]::GetFileNameWithoutExtension($entry.Path) }
        }
        Show-State "$($links.Count) shortcuts" @($states)
        if ($missing) { Write-Warn2 "These open nothing until you install the program: $($missing -join ', ')" }
    } else {
        Write-Warn2 "No private\shortcuts.json: the folders are empty. Put shortcuts in $folders."
    }
}

function Install-Taskbar {
    Write-Step "`nWindhawk..."
    $without = @()
    if (-not (Test-Path "$env:LOCALAPPDATA\Razer\RazerAppEngine") -or -not (Test-Path "$rainmeter\DesktopFeed\@Resources\headset.py")) {
        $without = @('taskbar-clock-customization.ini')
        Write-Warn2 "Left out the clock mod: it shows a Razer headset's battery, and needs Razer Synapse and the Widgets part."
    }
    foreach ($tree in $trees | Where-Object { $_.Part -eq 'Taskbar' }) { Sync-Tree $tree $without }
    Sync-File $windhawkRule 'rule: only the listed programs'
    Sync-File $playerStorage 'media player settings'
    if (-not $SkipExternal) {
        if (Test-Path "$windhawk\windhawk.exe") { Write-Ok 'Windhawk' }
        else {
            # The installer needs /D last and without quotes.
            Start-Process (Get-Download 'Windhawk') -ArgumentList "/S /portable /D=$windhawk" -Wait
            if (-not (Test-Path "$windhawk\windhawk.exe")) { throw 'Windhawk did not install.' }
            Write-Add 'Windhawk 1.7.3, portable'
        }
        $rule = [IO.File]::ReadAllText($windhawkRule.Live)
        if ($rule -notmatch '(?m)^Exclude=\*\r?$') { throw 'The Windhawk rule is missing, so Windhawk would load into every program. It was not set to start.' }
        $runtime = "$windhawk\Compiler\x86_64-w64-mingw32\bin"
        New-Item -ItemType Directory -Force -Path "$mods\64" | Out-Null
        foreach ($pair in @('libc++.dll', 'libc++.whl'), @('libunwind.dll', 'libunwind.whl'), @('windhawk-mod-shim.dll', 'windhawk-mod-shim.dll')) {
            if (-not (Test-Path "$mods\64\$($pair[1])")) { Copy-Item "$runtime\$($pair[0])" "$mods\64\$($pair[1])" }
        }
    }
    $states = foreach ($file in Get-ChildItem -LiteralPath "$store\windhawk\mods" -Filter '*.ini' | Where-Object Name -notin $without) {
        $text = [IO.File]::ReadAllText($file.FullName)
        $version = [regex]::Match($text, '(?m)^Version=([^\r\n]+)').Groups[1].Value
        $library = [regex]::Match($text, '(?m)^LibraryFileName=([^\r\n]+)').Groups[1].Value
        foreach ($get in @("$($version)_64.dll", "$mods\64\$library"), @("$version.wh.cpp", "$windhawk\AppData\ModsSource\$($file.BaseName).wh.cpp")) {
            if (Test-Path -LiteralPath $get[1]) { 'same'; continue }
            New-Item -ItemType Directory -Force -Path (Split-Path $get[1] -Parent) | Out-Null
            Invoke-WebRequest -Uri "https://mods.windhawk.net/mods/$($file.BaseName)/$($get[0])" -OutFile $get[1] -UserAgent 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
            'added'
        }
    }
    Show-State 'mod files' @($states)

    $everything = Join-Path $roaming 'Everything\Everything.ini'
    if (-not (Test-Path -LiteralPath $everything)) {
        Show-State 'Everything: folder sizes' @(Write-Managed $everything (Get-Utf8Bytes "[Everything]`r`nindex_size=1`r`nindex_folder_size=1`r`n"))
    } else {
        Show-State 'Everything: folder sizes' @(foreach ($key in 'index_size', 'index_folder_size') { Set-IniValue $everything $key '1' })
    }
    Set-SignIn 'Windhawk' "`"$windhawk\windhawk.exe`" -tray-only"
}

function Install-WindowsLook {
    Write-Step "`nWindows..."
    if ($SkipExternal) { Write-Step '    skipped: these are all registry settings'; return }
    $explorer = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced'
    $theme    = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
    Show-State 'dark mode, no transparency, no desktop icons, left taskbar, file extensions shown' @(
        Set-Registry $explorer 'HideIcons' 1
        Set-Registry $explorer 'HideFileExt' 0
        Set-Registry $explorer 'Hidden' 1
        Set-Registry $explorer 'TaskbarAl' 0
        Set-Registry 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Search' 'SearchboxTaskbarMode' 1
        Set-Registry $theme 'AppsUseLightTheme' 0
        Set-Registry $theme 'SystemUsesLightTheme' 0
        Set-Registry $theme 'EnableTransparency' 0
    )
}

function Install-Tern {
    Write-Step "`nTern..."
    foreach ($tree in $trees | Where-Object { $_.Part -eq 'Tern' }) { Sync-Tree $tree }
    Sync-File $ternSettings 'Tern settings'
    if (-not $SkipExternal) {
        $tern = Join-Path $local 'Programs\Tern\tern.com'
        if (-not (Test-Path $tern)) { Write-Warn2 'Tern is not installed. Get it from https://stencil.so/tern, then run this again.' }
        elseif (Test-Path "$roaming\Tern\plugins\tern-projects") { Write-Ok 'Tern plugin tern-projects' }
        else {
            & $tern plugin install https://github.com/thegeneralist01/tern-projects
            if ($LASTEXITCODE -eq 0) { Write-Add 'Tern plugin tern-projects' } else { Write-Warn2 "tern-projects was not installed (exit $LASTEXITCODE)." }
        }
    }
}

try {
    if (-not $SkipExternal) { Install-Programs }
    # The clock mod checks for the widgets, so Widgets comes before Taskbar.
    foreach ($name in 'Widgets', 'GlassFolders', 'Taskbar', 'WindowKeys', 'WindowsLook', 'Tern') {
        if ($name -in $Part) { & "Install-$name" }
    }
}
finally {
    Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue
}

if ($script:backedUp) { Write-Host ''; Write-Warn2 "$($script:backedUp) changed files backed up to $backupRoot" }
Write-Host "`nDone. Sign out of Windows and in again to start everything.`n" -ForegroundColor Green
