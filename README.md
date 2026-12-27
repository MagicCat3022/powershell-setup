# powershell-setup

A Windows setup in parts: PowerShell, Claude Code, Oh My Pi, Tern, desktop
widgets, taskbar, and window keys. Clone it, run `install.ps1`, and pick the
parts you want.

## Install on a new machine

```powershell
git clone https://github.com/MagicCat3022/powershell-setup.git $HOME\Documents\Github\powershell-setup
& $HOME\Documents\Github\powershell-setup\install.ps1
```

This repo is public, so the clone needs no sign-in. A push authenticates through
the Git Credential Manager bundled with Git for Windows, with a browser sign-in
on first use — no SSH key or `ssh-agent` needed. The install path above is only a
convention; `install.ps1` resolves its own location, so the repo works from
anywhere you clone it.

`install.ps1` lists the parts and asks which ones to install. To skip the
question, name them:

```powershell
.\install.ps1 -Part PowerShell, Taskbar, Tern
.\install.ps1 -List
```

Every part is idempotent — re-run it after a `git pull`. A file that a part
would overwrite with different content is backed up first.

## Parts

These work on any Windows 11 PC. None of them picks an AI model for you.

| Part | What you get | What it needs or changes |
|---|---|---|
| `PowerShell` | starship prompt, git completion, history predictions, a Nerd Font | adds one block to `$PROFILE` |
| `Claude` | the Claude Code skills and agents, and the MCP servers in `claude/external.json` | Claude Code. Keeps your `CLAUDE.md`, `settings.json`, and memories |
| `Omp` | Oh My Pi, its extensions, agents, and theme | keeps your `config.yml` and `AGENTS.md`. Some extensions need the settings under "Oh My Pi" |
| `Tern` | Tern settings, theme, and plugins | [Tern](https://stencil.so/tern). Replaces your Tern `settings.json`. The fonts it names, Ioskeley Mono Term and Geist, are not included |
| `Taskbar` | media player, window marks and counts, preview reorder, Win+D per monitor, folder sizes, window animations | installs Windhawk and Everything. Sign out to start it |
| `WindowKeys` | Win-key window control and nine workspaces | installs Komorebi, whkd, PowerToys, and Python. Turns FancyZones off |

### Parts that depend on your setup

These hold choices, accounts, or hardware of the author. They install anywhere,
but expect to change something.

| Part | What depends on you |
|---|---|
| `Widgets` | **Weather** needs your `Latitude` and `Longitude` in `Documents\Rainmeter\Skins\BigSur\@Resources\Global.inc`. **Agents** shows Tern panes, so it needs Tern. **Pull requests** needs the GitHub CLI, signed in with `gh auth login`. |
| `GlassFolders` | The folders have the author's names, such as Dev and Strategy, and start empty. Put your shortcuts in `Documents\Desktop Folders\<name>`. |
| `WindowsLook` | Personal taste: dark mode, no transparency, a left-aligned taskbar, and **no icons on the desktop**. |
| `ClaudeSettings` | The `Claude` part, plus the author's global rules, permission settings, plugins, and feedback memories. Read `claude/CLAUDE.md` and `claude/settings.json` first. |
| `OmpSettings` | The `Omp` part, plus the author's `config.yml` and `AGENTS.md`. Read both first. |

Some features inside other parts depend on hardware or on a second part:

- **Headset battery in the clock** (`Taskbar`): made for the Razer BlackShark V2
  HyperSpeed. It needs Razer Synapse and the `Widgets` part, and is left out
  without them.
- **Win+/ for the hotkey table, and Ctrl+Win+Down and Up** (`WindowKeys`): the
  `Widgets` part runs these three. The other keys work without it.
- **Workspaces 6 to 9** (`WindowKeys`): these are on the second monitor.
- **Widget positions**: made for a 1920x1080 main screen. Install shifts them to
  fit yours. A screen much smaller than that needs some dragging.
- **Riot games**: Windhawk loads only into the programs in
  `desktop/windhawk/engine.ini`, to stay away from Vanguard. Komorebi is not
  tested with Vanguard, so run `Stop Komorebi` in `Documents\Komorebi setup`
  before you play.

## PowerShell prerequisites

Two are **bootstrap** requirements the script cannot install for you, for
circular reasons — you are already running PowerShell, and git is how you got
this repo:

| | install with |
|---|---|
| PowerShell 7+ | `winget install Microsoft.PowerShell` |
| git | `winget install Git.Git` |

The `PowerShell` part installs everything else itself if missing, all per-user,
with **no administrator rights required**:

| | how | why |
|---|---|---|
| [starship](https://starship.rs) | `winget` | the prompt |
| PSReadLine 2.2+ | PSGallery | `PredictionSource` needs 2.2; older versions throw and predictions end up silently dead |
| `DroidSansM Nerd Font Mono` | Nerd Fonts GitHub release | the prompt's git/language icons render as tofu boxes without it |
| Windows Terminal font | patches `settings.json` | installing the font achieves nothing visible until something selects it |

Run `install-powershell.ps1 -SkipPrereqs` to only link the module and wire `$PROFILE`; missing
prerequisites are still reported.

### Why the font doesn't come from winget

winget carries exactly one Nerd Font — JetBrainsMono
(`DEVCOM.JetBrainsMonoNerdFont`) — and not DroidSansMono. So the font is pulled
from the [Nerd Fonts releases](https://github.com/ryanoasis/nerd-fonts/releases)
and installed per-user: files into `%LOCALAPPDATA%\Microsoft\Windows\Fonts`,
registered under `HKCU`. The family name is read out of each font file rather
than guessed from its filename, because the registry entry has to match what
Windows and Windows Terminal call the font.

To use a different font, pass **both** parameters — they have to agree:

```powershell
.\install-powershell.ps1 -NerdFont JetBrainsMono -NerdFontFamily 'JetBrainsMono Nerd Font Mono'
```

### Windows Terminal font caveat

`settings.json` is JSONC and hand-editable, so it is patched textually —
round-tripping it through `ConvertTo-Json` would strip every comment. Only the
unambiguous empty-`"defaults": {}` shape is rewritten. If you already have
profile defaults, the script tells you to set the font yourself rather than
risk a regex matching some other profile's font. The file is backed up
alongside itself before any edit.

## Layout

```
install.ps1              the menu: asks which parts to install, and runs them
install-powershell.ps1   wires the repo into the machine's PowerShell
profile/profile.ps1      the portable profile, dot-sourced from $PROFILE
starship/starship.toml   prompt config (loaded via $env:STARSHIP_CONFIG)
modules/posh-git/1.1.0/  posh-git 1.1.0 with local patches
install-claude.ps1       installs or exports the Claude Code setup
claude/                  the Claude Code setup (see "Claude Code" below)
install-omp.ps1          installs or exports the Oh My Pi setup
omp/                     the Oh My Pi setup (see "Oh My Pi" below)
install-desktop.ps1      installs or exports the desktop parts and Tern
desktop/                 widgets, taskbar, and window keys (see "Desktop" below)
tern/                    Tern settings, theme, and plugins
```

Machine-specific settings deliberately stay **out** of this repo and remain in
the local `$PROFILE` — notably the PowerToys CommandNotFound block, which
PowerToys manages and rewrites itself.

## The posh-git patches

Upstream posh-git 1.1.0 is vendored here with four local changes, each marked
by a `LOCAL EDIT` comment block in the source. The first commit is pristine
upstream and the second is the patch, so the diff is always recoverable:

```powershell
git log --oneline -- modules/posh-git
git diff 2ab92ed e591b69 -- modules/posh-git   # the patch, in isolation
```

| commit | contents |
|---|---|
| `2ab92ed` | posh-git 1.1.0 exactly as PSGallery ships it |
| `e591b69` | the three local patches, and nothing else |

### 1. No `git --version` subprocess at import

`CheckRequirements.ps1` ran `git --version` on every module import (~35ms) only
to populate `$script:GitVersion` and `$script:GitCygwin`. Both are pinned now.
Set `$Env:POSHGIT_NO_PIN` to restore upstream runtime detection.

> If you install this on a machine with a materially older Git, update
> `$script:PinnedGitVersion` in `CheckRequirements.ps1`. The only consumer that
> cares is a `>= 2.16.2` check gating the `update-git-for-windows` completion.

### 2. Branch completion is ~4x faster

`git checkout <TAB>` fans out to `gitBranches` + `gitRemoteUniqueBranches` +
`gitTags` — upstream, four `git` subprocesses per keypress at ~40ms each. One
`git for-each-ref` now fetches heads, remotes and tags together behind a
3-second cache.

Measured on a repo with 158 local + 158 remote branches and 2 tags:

| | upstream | patched |
|---|---|---|
| warm cache | 185ms | 48ms |
| cold cache | 185ms | 157ms |

(~32ms of that is the completion framework itself, so warm is near the floor.)

Tune with `$GitTabSettings.RefCacheSeconds`; `0` disables caching. The tradeoff:
a branch created or fetched **in another window** can take up to 3s to appear.
Branches created in the same shell are unaffected.

### 3. Subsequence branch matching

Upstream filtered with `-like "$filter*"` — prefix only. Now the filter's
characters need only appear in order, left to right, anywhere in the name:

```
q124   -> bq1124
falog  -> feature/auth-login, feature/auth-logout
login  -> feature/auth-login, fix/login-crash
```

Results are bucketed **prefix > substring > scattered**, alphabetical within
each tier, so typing a prefix behaves exactly as it always did — new matches
only ever appear below the old ones. Applied to tags and remote-unique branches
too, so one Tab never mixes match semantics.

### 4. File completion works under a non-posh-git prompt

`Expand-GitCommand` passed `$Global:GitStatus` to the completer, but that
variable is populated by **posh-git's own prompt function** — which starship
replaces. It was therefore always `$null`, and every file completion silently
degraded to raw filesystem paths:

| `git add fi<TAB>` | |
|---|---|
| upstream, under starship | `.\file1.txt … .\file5.txt` — every file, plus `.git\` |
| patched | `file1.txt, file2.txt, file3.txt` — only the modified ones |

`git checkout -- <TAB>` was worse: it offered branch names instead of paths.

The status is now computed on demand, but only for the commands that consume
it — `add`, `rm`, `mv`, `reset`, `restore`, `diff`, `difftool`, `merge`,
`mergetool`, and the `-- <path>` form. `Get-GitStatus` costs ~48ms, and a plain
`git checkout` deliberately does **not** pay it:

| | |
|---|---|
| `git checkout ma<TAB>` | 30ms — unchanged |
| `git add fi<TAB>` | 55ms — up from 29ms, and now correct |

Unlike the ref cache this result is **not** cached: working-tree state changes
far more often than refs do, and a stale file list would actively mislead.

> Only literal command names are matched, before posh-git expands aliases. If
> you alias e.g. `a = add`, `git a <TAB>` falls back to filesystem completion.
> Add the alias to `$script:gitNeedsStatusPattern` if that matters.

## Updating posh-git

`Update-Module` does not apply here — the module is vendored, not installed.
To move to a new upstream release:

1. `Save-Module posh-git -Path <tmp> -RequiredVersion <new>`
2. Commit that pristine tree over `modules/posh-git/`.
3. Re-apply the patch: `git cherry-pick e591b69`, or port the `LOCAL EDIT`
   blocks by hand if upstream has moved the surrounding code far enough that
   the cherry-pick conflicts.
4. Re-run `install-powershell.ps1` on each machine (it is idempotent), then confirm
   completion still works — `git checkout <TAB>` in a repo with branches.

### Gotcha worth remembering

Functions returning `List[string]` must use the unary-comma idiom (`,$list`).
Without it PowerShell unrolls the List into `Object[]` — or a bare `String`
when it holds one element — and callers lose `.AddRange`. This silently
empties every completion rather than raising anything obvious.

## Claude Code

`claude/` holds a generic Claude Code setup: the global rules (`CLAUDE.md`),
settings, the status line script, the git push guard hook, agents, skills, and
feedback memories. Nothing in it names a company, a repo, or a host.
`install-claude.ps1` copies it in either direction.

```powershell
.\install-claude.ps1           # repo -> this machine
.\install-claude.ps1 -Export   # this machine -> repo
```

| | |
|---|---|
| `CLAUDE.md`, `settings.json`, `statusline-command.ps1`, `hooks/`, `agents/` | `~/.claude` |
| `skills/<name>/` | own skills: the skillshare source folder when skillshare is set up, else `~/.claude/skills`. Export takes every real folder there except `synced`, dot-folders, and skills installed from a remote source. |
| `memory/` | the work folder's project memory. Export takes the `type: feedback` memories. Install adds index lines to `MEMORY.md` by file name. |
| `repo-settings/<repo>/` | `<work folder>/<repo>/.claude/settings.local.json`, for repos that are cloned. Export creates one for each repo with local settings. |
| `external.json` | skills-CLI skills, skillshare skills (by source), and user MCP servers. Install adds what is missing and replaces a user MCP server whose definition differs, keeping the old one in the backup folder under `mcp/`. |

- Install installs the plugins set to `true` in `enabledPlugins` in `settings.json`,
  and adds the marketplaces in `extraKnownMarketplaces`.
- Install never deletes. It copies each file it changes to
  `~/.claude/backups/powershell-setup-<timestamp>/` first.
- Export mirrors the machine. A skill, agent, or memory deleted locally is
  deleted from `claude/`.
- Home paths are stored as `{{HOME}}` (`C:/Users/<name>`) and `{{HOME_JSON}}`
  (`C:\\Users\\<name>`), and the work folder as `{{WORK}}`.
- The work folder is `~/Work` when it exists, else `~/Documents/Github`. Pass
  `-WorkDir` to choose another.
- The repo carries no model settings. Export leaves the `model`, `effortLevel`,
  `modelSettings`, `autoCompactWindow`, and `advisorModel` keys out of
  `settings.json`, and install keeps the ones already in the machine's file. A
  new machine picks its model with `/model`.
- `-SkipSettings` leaves `settings.json` alone on the machine and in the repo,
  for a machine that keeps its own settings. Install then installs the plugins
  that machine's `settings.json` enables.
- `-SkipClaudeMd` leaves `CLAUDE.md` alone on the machine and in the repo, for a
  machine that keeps its own global rules.
- `-SkipMemory` leaves the feedback memories alone on the machine and in the
  repo. The `Claude` part of `install.ps1` passes all three.
- When skillshare is set up, install runs `skillshare sync` last, which links
  the skills into every skillshare target.
- `-Skills` and `-ExcludeSkills` take skill names, wildcards allowed, and
  apply to own, skills-CLI, and skillshare skills. Install installs only the
  selected skills. Export keeps only the selected skills in `claude/`:
  `.\install-claude.ps1 -Export -ExcludeSkills deadlock-skins` drops that
  skill from the repo.
- Prerequisites: Claude Code (`claude`), Node.js (`npx`, for skills-CLI skills),
  skillshare (for skillshare skills), and Python (for the git push guard hook).
- To test an install without touching the live setup, run
  `.\install-claude.ps1 -ClaudeDir <empty folder> -WorkDir <empty folder> -SkipExternal`.

On a machine whose `~/.claude` holds company-specific rules or skills:

- Export copies them into `claude/`, company content included. Run export only
  on a machine with the generic setup, and review the diff before committing.
- Install replaces that machine's `CLAUDE.md` and `settings.json` with the
  generic ones, unless `-SkipClaudeMd` and `-SkipSettings` keep them. The
  originals go to the backup folder. Skills with other names stay.

Not included: credentials, `~/.claude.json` (session state), the skills synced
from claude.ai (they follow the account), and project and reference memories
(ticket state).

## Oh My Pi

`omp/` holds the [Oh My Pi](https://omp.sh) (`omp`) setup: `config.yml`
(settings, status line), the `claude-code` theme, and these extensions:
`statusline.ts` draws a colored line under the status bar with the shortened
path, a bar of the context used against the auto-compaction point, the prompt
cache hit rate, and the remaining quota of the active model's provider. A
second, dimmer line shows the quota windows of each other provider in
`modelRoles`. The quota comes
from omp's usage cache, which all omp sessions share; the line polls it every
15 seconds and redraws on a model switch. omp keeps extension colors only on that line, so
`config.yml` sets `statusLine.showHookStatus: true` and leaves `status` out of
the segments. `git-push-guard.ts` asks before a risky `git push`, and
`approval-bell.ts` rings the terminal bell when a tool call waits for approval;
both ring the same bell omp uses when a turn ends. `questions.ts` adds the
`question` tool: the main agent opens numbered decision questions (`Q<n>`), and
the user reads and answers them with `/questions` or Alt+Q (see `AGENTS.md`).
It shows the count of open questions in the status bar and rings the bell when
one opens. `test-exit-status.ts` rewrites a bash command that pipes a test run
into filters such as `tail`, `grep`, or `head`: the runner's output goes to a
temp file, the filters read the file, and the call exits with the runner's
status, so a failing test fails the call.
`install-omp.ps1` copies it in either direction.

```powershell
.\install-claude.ps1        # first: omp reads the Claude Code setup
.\install-omp.ps1           # repo -> this machine
.\install-omp.ps1 -Export   # this machine -> repo
```

| | |
|---|---|
| `config.yml` | `~/.omp/agent/config.yml` |
| `AGENTS.md` | `~/.omp/agent/AGENTS.md` |
| `themes/`, `extensions/` | `~/.omp/agent/themes`, `~/.omp/agent/extensions` |
| `extension-checks/` | `~/.omp/agent/extension-checks`, which omp does not load |
| `claude/agents/*.md` | `~/.omp/agent/agents`, rewritten as omp task agents |

omp uses the Claude Code setup in `~/.claude` too. `config.yml` sets
`enabledProviders: [claude]` and `skills.enableClaudeUser: true`, so omp loads:

- `~/.claude/CLAUDE.md` as the global rules. `~/.omp/agent/AGENTS.md` replaces
  that file, so its first line imports it with `@~/.claude/CLAUDE.md`;
- the skills in `~/.claude/skills`;
- the Claude Code plugins: their skills, agents, and commands (as
  `/<plugin>:<command>`);
- the user MCP servers in `~/.claude.json`. An OAuth server such as `atlassian`
  needs its own sign-in: `/mcp reauth <name>`. omp drops the `playwright`
  server, because its built-in browser covers it.

Two pieces need an omp form:

- **Agents.** omp skips `~/.claude/agents`, whose frontmatter differs. Install
  writes each agent in `claude/agents` to `~/.omp/agent/agents`: `model:
  inherit` and `color` are dropped, `effort` becomes `thinking-level`, and tool
  names are lowercased.
- **Decision questions.** `questions.ts` keeps the questions in
  `~/.omp/agent/questions.json`, one numbered sequence across sessions. When the
  `OMP_DOCS_DIR` environment variable names a folder of ticket documents, each
  answer to a question with a ticket is also appended under the `## User's words`
  heading of `<OMP_DOCS_DIR>/<ticket>_<slug>/task.md`. Without it, the extension
  writes no other file. Run a check with
  `node --experimental-strip-types --no-warnings ~/.omp/agent/extension-checks/questions.check.ts`.
- **The git push guard.** omp cannot run Claude Code's command hooks.
  `git-push-guard.ts` sends each bash command that mentions `push` to
  `~/.claude/hooks/guard_git_push.py` and shows a confirm dialog when the
  script flags it. Without a UI, as in a subagent or `omp -p`, a flagged push
  is blocked.

Install also:

- installs omp with `irm https://omp.sh/install.ps1 | iex` when `omp` is missing;
- downloads the local model that `modelRoles.tiny` names (`local/<key>`) when
  the machine's `config.yml` sets one;
- sets `"bellStyle": ["audible", "taskbar"]` in the Windows Terminal profile
  defaults, so a background tab chimes and flashes when omp finishes or asks.
  Run `install-powershell.ps1` first: its font step only patches empty profile
  defaults.

- Install never deletes. It copies each file it changes to
  `~/.omp/agent/backups/powershell-setup-<timestamp>/` first.
- The repo carries no model settings. Export leaves `modelRoles`, `cycleOrder`,
  `defaultThinkingLevel`, `compaction.modelThresholds`,
  `task.agentModelOverrides`, `task.perCallModelAllow`, `task.maxEffort`, and
  `retry.fallbackChains` out of `config.yml`, and install keeps the ones already
  in the machine's file.
- `-SkipSettings` leaves `config.yml` and `AGENTS.md` alone on the machine and in
  the repo. The `Omp` part of `install.ps1` passes it. To use the theme then, set
  `theme.dark: claude-code` in your `config.yml`. For the status line extension,
  set `statusLine.showHookStatus: true`.
- Export mirrors the machine. A theme or extension deleted locally is deleted
  from `omp/`. Export leaves agents alone, since `claude/agents` holds them.
- To test an install without touching the live setup, run
  `.\install-omp.ps1 -AgentDir <empty folder> -SkipExternal`.

After install on a new machine, sign in with `/login` for each provider you
use and set `modelRoles` with `/model`.

Not included: credentials (`agent.db`), sessions, and Mnemopi memories.

## Desktop

`install-desktop.ps1` installs the `Widgets`, `GlassFolders`, `Taskbar`,
`WindowKeys`, `WindowsLook`, and `Tern` parts, or exports them.

```powershell
.\install-desktop.ps1 -Part Taskbar, WindowKeys   # repo -> this machine
.\install-desktop.ps1 -Export                     # this machine -> repo
```

| | |
|---|---|
| `desktop/rainmeter/` | the `DesktopFeed` and `GlassFolders` skins, the changes to the Big Sur skins as `bigsur.patch`, and the widget positions |
| `desktop/windhawk/` | the settings of each mod, and `engine.ini`, the list of programs Windhawk may load into |
| `desktop/komorebi/` | the Komorebi settings, the keys in `whkdrc`, and the start and stop scripts |
| `tern/` | the Tern settings, theme, and the `attention-flash` and `tab-tools` plugins |

- Nothing starts during the install. Sign out and in to start it all.
- Third-party files are downloaded, not stored here. Big Sur, Komorebi, whkd, and
  Windhawk are checked against a known SHA-256. The Windhawk mods come from
  <https://mods.windhawk.net> in the version each settings file names.
- Install leaves another copy of Big Sur alone, and an all-users Windhawk stops
  the `Taskbar` part, because two copies would clash.
- To remove a part from sign-in, turn off its entry in Task Manager under
  **Startup apps**: Rainmeter, Windhawk, or Komorebi.
- Install copies each file it changes to
  `Documents\powershell-setup backups\<timestamp>\` first.
- **To move your own setup to a new PC**, run `-Export`, commit, and copy the
  `private\` folder across by hand before you install. Git ignores it. It holds
  the weather location and the shortcuts in the glass folders.
- To test an install without touching the live setup, run
  `.\install-desktop.ps1 -Root <empty folder> -SkipExternal`.

## Keyboard

| Key | Action |
|---|---|
| `Tab` | completion grid (`MenuComplete`) |
| `→` | accept inline history suggestion |
| `Ctrl+→` | accept one word of it |
| `F2` | toggle inline ⟷ list prediction view |

## Credits

posh-git is MIT licensed, © Keith Dahlby and contributors —
<https://github.com/dahlbyk/posh-git>. It is vendored here, with patches, only
to keep the customizations portable.

The widgets build on [Big Sur for Rainmeter](https://github.com/fediaFedia/BigSurRainmeter)
by fediaFedia, which is downloaded and patched at install time. The `Tern` part
installs [tern-projects](https://github.com/thegeneralist01/tern-projects).
