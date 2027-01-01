<p align="center">
  <img src="docs/planmaxx-icon.svg" width="112" alt="PlanMaxx logo">
</p>

<h1 align="center">PlanMaxx</h1>

<p align="center"><strong>Review and refine coding-agent plans before implementation.</strong></p>

PlanMaxx is a local editor and review UI for HTML and Markdown plans. It supports anchored
comments, private notes and side questions, revision history, iteration, and an
approved handoff back to the agent.

## Install

### Windows (PowerShell)

```powershell
irm https://github.com/AlhasanIQ/planmaxx/releases/latest/download/install.ps1 | iex
planmaxx version
```

The PowerShell installer puts `planmaxx.exe` in
`%LOCALAPPDATA%\PlanMaxx\bin` by default and adds that directory to the user
`PATH`. Restart Codex Desktop after installation so the running app inherits
the new `PATH`. To install the Codex skill at the same time:

```powershell
$env:PLANMAXX_INSTALL_CODEX_SKILL = '1'
irm https://github.com/AlhasanIQ/planmaxx/releases/latest/download/install.ps1 | iex
```

Git Bash remains supported by `install.sh`, but PowerShell is recommended for
native Windows and Codex Desktop. Running `install.sh` inside WSL installs the
Linux binary inside WSL; it does not make PlanMaxx available to native Windows
applications.

### macOS and Linux

```bash
bash -c 'set -o pipefail; curl -fsSL https://github.com/AlhasanIQ/planmaxx/releases/latest/download/install.sh | bash'
planmaxx version
```

The shell installer puts the PlanMaxx binary in `$HOME/.local/bin` by default.
Use `--install-dir` or `PLANMAXX_INSTALL_DIR` to change the location.
Review storage uses native Git, so `git` must also be installed and available
on `PATH`.

Update an installed release in place with:

```bash
planmaxx update
```

After updating PlanMaxx, rerun the matching
`planmaxx skill install --target <harness>` command in the same user or
`--repo` scope to refresh the skill and its invocation policy.

Released builds check GitHub for updates at review startup at most once every
24 hours. If one exists, the final handoff includes a short update notice and
the update command. Check failures never block review. Set
`PLANMAXX_NO_UPDATE_CHECK=1` to disable automatic checks.

## Supported harnesses

Core review means Markdown and HTML preview, anchored comments, private notes,
revision history, proposal review, approval, plan saving, and the final
handoff. It works without an agent. Assisted features use a disposable fork of
the attached active session.

| Harness | Setup and attachment | Core review | `/btw` | Iterate and refine | Assisted file context | Isolation |
| --- | --- | :---: | :---: | :---: | --- | --- |
| Manual CLI | `planmaxx review <plan>`; `auto` selects `none` when no session is present | Yes | No | No | Not applicable | Local UI and storage only |
| Codex | Shared Agent Skill; auto-attaches with `CODEX_THREAD_ID` | Yes | Yes | Yes | Original workspace at the caller's CWD, read-only | Ephemeral active-session fork; approval `never`; read-only sandbox; network off |
| Claude Code | Native `/planmaxx` skill passes the exact `${CLAUDE_SESSION_ID}` | Yes | Yes | Yes | Session and PlanMaxx request context; child tools are disabled | Safe-mode active-session fork; `dontAsk`; no persistence, hooks, plugins, skills, MCP, or custom instructions |
| Grok Build | Native `/planmaxx` skill passes the exact `${SESSION_ID}` | Yes | Yes | Yes | Temporary workspace copy at the same relative CWD; `read_file`, `grep`, and `list_dir` only | Restricted active-session fork; no shell, edits, web, MCP, memory, or subagents; temporary session and files are deleted |

Grok assisted features require macOS or Linux; its core review works on
Windows. Assisted Claude Code requires version 2.1.214 or newer, and Grok Build
requires version 0.2.114 or newer.

### Install an agent skill

For on-demand use, install only the CLI and explicitly ask your agent to run
`planmaxx review <plan-file>`. This keeps PlanMaxx out of skill listings.
To retire an existing skill, run `planmaxx skill remove` for Codex and repeat
with `--target claude` and `--target grok` as applicable. Add `--repo <path>`
for a repository installation. Codex install and removal both clean up the
legacy managed reminder in `AGENTS.md`.

Install the optional skill to invoke PlanMaxx with `$planmaxx` in Codex or
`/planmaxx [plan-file]` in Claude Code and Grok Build. Each harness requires an
explicit invocation.

```bash
# Codex
planmaxx skill install

# Claude Code
planmaxx skill install --target claude

# Grok Build
planmaxx skill install --target grok
```

Alternatively, add `--install-codex-skill`, `--install-claude-skill`, or
`--install-grok-skill` to the release installer command.

These install user-wide by default:

| Harness | User skill path | Repository skill path |
| --- | --- | --- |
| Codex | `~/.agents/skills/planmaxx/` | `.agents/skills/planmaxx/` |
| Claude Code | `~/.claude/skills/planmaxx/SKILL.md`, or `$CLAUDE_CONFIG_DIR/skills/planmaxx/SKILL.md` | `.claude/skills/planmaxx/SKILL.md` |
| Grok Build | `~/.grok/skills/planmaxx/SKILL.md`, or `$GROK_HOME/skills/planmaxx/SKILL.md` | `.grok/skills/planmaxx/SKILL.md` |

Add `--repo /path/to/repo` for a repository install, and use the matching
`planmaxx skill remove` command to remove it. Claude Code and Grok Build use
plain native skills: no hook, session-start setup, plugin, or persistent
environment change is installed. Re-running an install safely refreshes a
PlanMaxx-managed copy and refuses to overwrite a customized native skill.

Detection is automatic. `auto` prefers the exact Claude or Grok session ID
provided only when its skill is invoked, then Claude's ambient subprocess
marker, then Codex's active thread marker. It deliberately ignores ambient
`GROK_SESSION_ID` and never selects a harness merely because its executable is
installed. Use `--agent codex`, `--agent claude`, `--agent grok`, or
`--agent none` to override detection. If attachment fails, assisted controls
are disabled while core review remains available.

PlanMaxx launches the documented `codex app-server` stdio integration. If
Windows resolves a protected app alias, PlanMaxx automatically tries the
user-owned Codex Desktop runtime. Set `PLANMAXX_CODEX_BIN` or pass
`--codex-bin <path>` to select a specific CLI. `planmaxx doctor <plan>` checks
the CLI version, app-server initialization, and whether the active Codex
thread can be forked for assisted review. It also reports review processes
and storage health.

When launching a review from sandboxed Codex, the PlanMaxx process needs a
writable bundle directory and a loopback HTTP listener for the browser. If
the default user state directory is unwritable, use `--local-bundle` with a
plan in a writable directory. If the sandbox blocks a required write, the
listener, or app-server startup, use the session's normal approval flow for
the access needed by this foreground review command. You can also launch the
review in a host terminal with `--agent codex` and `CODEX_THREAD_ID` set to
the exact existing thread ID if you know it. Assisted Codex forks still run
read-only with network access disabled.

See the detailed [agent integration contract](docs/agent-integrations.md),
[Claude Code skill documentation](https://code.claude.com/docs/en/slash-commands),
and [Grok Build skill documentation](https://docs.x.ai/build/features/skills-plugins-marketplaces).

## Quick Start

For an agent-led review, tell the agent to "use planmaxx" and name the plan.

Create a self-contained HTML plan with sections for the goal, steps,
verification and fallback. The starter never replaces an existing file.

```bash
planmaxx init --title "Regional rollout"
planmaxx review plan.html
```

Use `planmaxx init plan.md` for a Markdown starter. To work with an existing
file, open it directly.

```bash
planmaxx review path/to/plan.md
planmaxx review path/to/plan.html
```

PlanMaxx opens a local browser and waits for one outcome:

- **Finalize** approves the current plan and emits its handoff.
- **Iterate** creates a proposal to review before it becomes a revision.
- **Cancel** exits without a handoff.
- **Orphan cleanup** stops the process after no review tab has been connected
  for one hour.

The approved handoff is one versioned `planmaxx_handoff` XML document on
stdout. Scripts that parsed the older Markdown handoff should read the XML
instead. See [agent context](docs/agent-integrations.md#agent-context-format)
for the request and response formats. On finalization, PlanMaxx
writes the finalized plan back to its source file by default. Pass
`--save-to-file <path>` to write only the finalized plan content to a different
file. Only the approved source goes into that file. No plan file is
written on cancel or orphan cleanup. Orphaned progress remains in the active
review bundle and is restored on the next run. Use
`--orphan-timeout <duration>` to change the one-hour delay, or
`--orphan-timeout 0` to disable automatic cleanup.

## Editing a plan

Choose **Edit** in a live review. In **Visual**, click text to edit it directly
in an HTML document, or click a rendered Markdown block to edit that block.
**Split** shows the visual document and original source together. Use **Source**
for structural changes, styles, embedded diagrams, or multiline markup.
The source toolbar formats a selection as bold, italic, or inline code.

**Save revision** (Ctrl+S or ⌘S) records a draft in the review bundle and
opens its diff. Comments follow matching text. If their target can no longer
be located, they are flagged for attention. Use Revisions to compare or
restore an older draft. Finalize writes the approved source to disk.

Existing plans retain their format. PlanMaxx renders Markdown as HTML for
reading and preserves the Markdown source. In HTML, visual edits replace just
the affected text nodes. The isolated preview never becomes the saved file.

## Review the decision behind a visual

Try the [charging dock prototype](examples/dock.html) included in the release archive.

```sh
planmaxx review examples/dock.html
```

Choose **Inspect** and use the title menu to move between the full document,
the bench data, the drawing, the 3D model and the contact handler. The example
uses simulated measurements. Can a courier put a cased phone in the dock on
the first try? Choose the smallest opening that meets the target and comment
on that point. Orbit the model to check the cutout. Tap two line numbers to
flag a range of code. Keep collecting feedback, then **View discussion**.

After an edit or an agent proposal, choose **Compare previews**. Toggle
**Before** and **After** or **Proposed**. The chart follows the selected
category and shows changes for matching series. The model keeps the camera
angle and zoom. Earlier versions are read-only. Public feedback goes through
the same iteration and approval flow as other comments. Private notes stay
out of the agent request.

![Comparing the simulated docking success rate for a 14 mm opening](docs/screenshots/inspect-chart.png)

### Authoring inspectable content

Use inline SVG or a labeled `pre` element in HTML. Set a stable, unique
`id` to keep a block paired when it moves or its caption changes.

```html
<pre id="fit" data-language="csv" aria-label="Docking success (%)">Opening,Bare phone,In case
13 mm,98,91
14 mm,98,96</pre>
```

Markdown fences accept a language followed by a unique caption.
A heading supplies the title when the caption is omitted.

~~~~md
```csv Docking success (%)
Opening,Bare phone,In case
13 mm,98,91
14 mm,98,96
```
~~~~

| Language | Review surface |
| --- | --- |
| `csv` | Line chart with a category column followed by numeric series, plus a data table |
| `chart` or `chartjs` | JSON with `type` set to `line` or `bar`, a `data.labels` array of strings and `data.datasets` containing `label` and numeric `data` arrays |
| `obj` | Shaded or wireframe geometry from Wavefront vertex and face records |
| `svg` or `html` | Sandboxed preview with source selection |
| Other languages | Line ranges, wrapping and highlighting where available |

Charts support up to 200 categories and eight series. The 3D viewer reads
up to four million characters, 30,000 vertices and 10,000 faces with up to
64 vertices per face. It ignores materials and textures. Dense scenes can
fall back to wireframe. The original source stays available even when a
preview cannot be drawn. Document scripts and remote resources stay blocked.

## Screenshots

![HTML visual editor and original source side by side](docs/screenshots/plan-editor.png)

In-place review keeps the proposed diff and its dedicated review thread in one
reading flow.

![PlanMaxx in-place review thread beneath a proposed diff](docs/screenshots/review-desktop.png)

Alongside review anchors a separate feedback card to its source line, while the
handoff preview makes the final agent context inspectable before approval.

<p>
  <img src="docs/screenshots/thread-card.png" alt="PlanMaxx alongside feedback card connected to line 14" width="320">
  <img src="docs/screenshots/handoff-preview.png" alt="PlanMaxx handoff preview" width="360">
</p>

## Reading and navigating a review

| Action | How |
| --- | --- |
| Find text | Press `Ctrl+K` or `⌘K`. Enter advances, Shift+Enter goes back, and Escape closes Find. Find works in both HTML Preview and Source. |
| Find feedback | Press `Ctrl+Shift+K` or `⌘Shift+K` to focus the comment filter. |
| Follow a discussion | Use `Alt+↓` and `Alt+↑` to move between comments or changes in the review queue. |
| Jump to a section | Filter the outline by heading or show only sections with active comments. Press Enter to jump to the first result. |
| Adjust the reading view | Choose a text size or turn on Focus for a narrower column. The browser remembers these settings for the current origin. |
| Inspect code and tables | Wrap or copy fenced code. Scroll any wide table row horizontally to move the entire table. |

For scripts or remote terminals, pass `--no-browser` or set
`PLANMAXX_NO_BROWSER=1`. The review URL appears on stderr. Reuse the running
review to avoid duplicate tabs. Ctrl+C interrupts the session and keeps its
bundle. Run the same command again to resume.

## Review behavior

- Comments attach to exact source lines or text ranges.
- Active feedback can drive iteration or remain private.
- Detached feedback can be reanchored or recorded as addressed on the revision
  that applied it.
- Addressed feedback remains read-only revision history.
- The floating review queue moves through every feedback item and every changed
  region independently, with `Alt+↑` / `Alt+↓` keyboard navigation.
- The document outline follows Markdown headings and HTML headings or labelled
  sections, and navigates the rendered HTML Preview without leaving it.
- `/btw` answers remain private unless explicitly included.
- Applying a proposal creates a revision; creating or refining one does not.
- Starting with no browser, or closing the last connected review tab, starts
  the orphan timeout. Opening or restoring a tab before it expires cancels
  cleanup.
- The complete review workspace is one private `.planmaxx` Git bundle in the
  platform's user-state directory. It includes revision commits, a pending
  proposal ref, feedback notes, finalization tags, and versioned domain state;
  nothing is written beside the plan by default. Pass `--local-bundle` to keep
  `<plan-file>.planmaxx` beside the plan instead.

### HTML plans

- Preview renders common planning content—including headings, lists, tables,
  code, SVG diagrams, and collapsible details—in an isolated iframe.
- Select rendered text for a range comment, or hover and click an element for a
  whole-element comment. Target borders and existing highlights make anchors
  visible without interfering with text selection.
- In-place and alongside threads support comments, private notes, `/btw`, and
  section iteration through the same source-backed anchors. In-place cards sit
  directly below their rendered element; alongside cards track the anchor while
  Preview scrolls. Clicking either side pulses and scrolls to its counterpart.
- The outline navigates Preview without switching to Source. Preview and Source
  scroll positions stay synchronized and are preserved when switching views.
- Source remains authoritative, is structurally indented, and uses Shiki
  highlighting. Proposal and revision diffs open in Source.
- Authored scripts, event handlers, controls, and remote resources are removed;
  only PlanMaxx's nonce-restricted annotation bridge can run.

## Storage tools

Inspect the bundle, its write lock, matching review processes, the selected
agent integration, and any legacy review files.

```bash
planmaxx doctor path/to/plan.md --agent auto
```

Create a verified, portable copy of the complete review workspace:

```bash
planmaxx snapshot path/to/plan.md --out review-backup.planmaxx
```

The `export` command is an alias for `snapshot`. Existing destinations require
`--force`. Legacy files are imported on the next review but are never deleted
automatically. Both storage commands accept `--local-bundle` for a bundle
beside the plan or `--bundle <path>` for a custom bundle location.

## Privacy

The server binds to `127.0.0.1` by default and stores review state locally.
Agent-assisted actions use the selected active-session fork and the restrictions
shown in the harness table; PlanMaxx never falls back to a copied-context fresh
session. Provider authentication and source transcripts remain owned by the
locally installed harness. Released builds also make a cached request to the
public GitHub Releases API at review startup; set
`PLANMAXX_NO_UPDATE_CHECK=1` to disable it.

## Development

Requires Go 1.25+ and Bun.

```bash
cd web && bun install
cd ..
./scripts/build-web.sh
go test ./...
go vet ./...
cd web && bun test && bunx tsc --noEmit
```

Build the UI before Go builds or tests. Generated files under
`internal/review/static/` are embedded in the binary and must not be committed.
See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/release.md](docs/release.md).

Additional end-to-end and visual checks are available through
`scripts/e2e-smoke.sh`, `scripts/e2e-browser.sh`, and
`scripts/render-review.mjs`.

## License

GPLv3. See [LICENSE](LICENSE). Run `planmaxx licenses` to read the
[third-party notices](internal/cli/THIRD_PARTY_NOTICES.txt) included in the binary and release archives.
