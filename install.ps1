<#
.SYNOPSIS
    Installs the parts of this setup that you choose.

.DESCRIPTION
    Without -Part it lists the parts and asks. Each part runs its own script,
    which can also run alone. A part that fails does not stop the others.

    Every part is safe to run again. A file that a part would overwrite with
    different content is backed up first, and the script prints where.

.PARAMETER Part
    The parts to install, by name or number: -Part Taskbar, Tern. All installs
    everything, the author's own rules and settings included.

.PARAMETER List
    Only list the parts.
#>
[CmdletBinding()]
param(
    [string[]]$Part,
    [switch]$List
)

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -lt 7) {
    throw "PowerShell 7+ required; this is $($PSVersionTable.PSVersion). Install with: winget install Microsoft.PowerShell. Then run this from pwsh."
}

# Parts run in this order. The taskbar clock needs the widgets, and omp uses the Claude Code setup.
$parts = @(
    @{ Name = 'PowerShell';     Script = 'install-powershell.ps1'; Text = 'Prompt, git completion, history predictions, font' }
    @{ Name = 'Claude';         Script = 'install-claude.ps1';     Text = 'Claude Code skills and agents'; Args = @{ SkipSettings = $true; SkipClaudeMd = $true; SkipMemory = $true } }
    @{ Name = 'Omp';            Script = 'install-omp.ps1';        Text = 'Oh My Pi with its extensions, agents, and theme'; Args = @{ SkipSettings = $true } }
    @{ Name = 'Tern';           Script = 'install-desktop.ps1';    Text = 'Tern settings, theme, and plugins' }
    @{ Name = 'Widgets';        Script = 'install-desktop.ps1';    Text = 'Desktop weather, music, agents, and pull requests'; Needs = 'your location and accounts' }
    @{ Name = 'GlassFolders';   Script = 'install-desktop.ps1';    Text = 'Glass folders on the desktop'; Needs = 'your own shortcuts' }
    @{ Name = 'Taskbar';        Script = 'install-desktop.ps1';    Text = 'Media player, window marks, folder sizes, animations' }
    @{ Name = 'WindowKeys';     Script = 'install-desktop.ps1';    Text = 'Win-key window control and workspaces' }
    @{ Name = 'WindowsLook';    Script = 'install-desktop.ps1';    Text = 'Dark mode, no transparency, no desktop icons, left taskbar'; Needs = 'personal taste' }
    @{ Name = 'ClaudeSettings'; Script = 'install-claude.ps1';     Text = "Claude, plus the author's rules and permissions"; Needs = 'read them first' }
    @{ Name = 'OmpSettings';    Script = 'install-omp.ps1';        Text = "Omp, plus the author's rules and config"; Needs = 'read them first' }
)

function Show-Parts {
    Write-Host ''
    for ($i = 0; $i -lt $parts.Count; $i++) {
        Write-Host ('  {0,2}  {1,-15} {2}' -f ($i + 1), $parts[$i].Name, $parts[$i].Text) -NoNewline
        if ($parts[$i].Needs) { Write-Host "  [$($parts[$i].Needs)]" -ForegroundColor Yellow } else { Write-Host '' }
    }
    Write-Host "`n  README.md says what each part needs and changes.`n"
}

if ($List) { Show-Parts; return }
if (-not $Part) {
    Show-Parts
    $Part = Read-Host '  Parts to install (names or numbers with commas, All, or Enter to stop)'
}
$wanted = @($Part -split '[,\s]+' | Where-Object { $_ })
if (-not $wanted) { Write-Host '  Nothing installed.'; return }

$names = if ($wanted -contains 'All') { $parts.Name } else {
    foreach ($item in $wanted) {
        $name = if ($item -match '^[1-9]\d*$') { $parts.Name | Select-Object -Index ([int]$item - 1) } else { $parts.Name | Where-Object { $_ -eq $item } }
        if (-not $name) { throw "There is no part '$item'. The parts are: $($parts.Name -join ', '), All." }
        $name
    }
}
# The settings parts include the tools, so the smaller run would only repeat work.
$covered = foreach ($name in 'Claude', 'Omp') { if ($names -contains "${name}Settings") { $name } }

$failed = @()
foreach ($run in $parts | Where-Object { $_.Name -in $names -and $_.Name -notin $covered }) {
    $arguments = if ($run.Script -eq 'install-desktop.ps1') { @{ Part = $run.Name } } elseif ($run.Args) { $run.Args } else { @{} }
    try { & (Join-Path $PSScriptRoot $run.Script) @arguments }
    catch {
        Write-Host "  [failed] $($run.Name): $($_.Exception.Message)" -ForegroundColor Red
        $failed += $run.Name
    }
}
if ($failed) { Write-Host "`nNot finished: $($failed -join ', ')`n" -ForegroundColor Red; exit 1 }
