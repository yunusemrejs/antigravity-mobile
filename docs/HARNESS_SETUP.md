# Multi-Harness Setup Guide (9 Supported AI Coding Harnesses)

**Antigravity Mobile** ships as a native **Google Antigravity Plugin + MCP App**, a **Claude Code Marketplace plugin**, a **`skills.sh` skill pack**, and a **zero-dependency universal CLI** (`npx antigravity-mobile`) that auto-detects and installs across **9 AI coding harnesses**.

---

## Quick 1-Command Auto-Detect Install

```bash
# Option 1: Universal npm CLI — auto-detects installed harnesses on your machine (recommended)
npx -y antigravity-mobile install --target auto --scope global

# Option 2: Zero-npm 1-line Antigravity Plugin + CLI installer (curl | bash)
curl -fsSL https://raw.githubusercontent.com/yunusemrejs/antigravity-mobile/main/scripts/install.sh | bash

# Preview changes without touching disk
npx -y antigravity-mobile install --target all --scope project --dry-run

# Inspect detected harnesses & local environment health
npx -y antigravity-mobile detect
npx -y antigravity-mobile doctor
```

---

## Supported Harnesses Matrix

| # | Harness | CLI Target (`--target`) | Global Install Path | Project Install Path | What Gets Installed |
| --- | --- | --- | --- | --- | --- |
| 1 | **Google Antigravity** | `antigravity` | `~/.gemini/config/plugins/antigravity-mobile/` | `.antigravity/skills/` | Full runtime plugin (MCP server, Side Pane App `ui/hub.html`, `hooks.json`, `rules/AGENTS.md`, 3 skills, doctor agent) globally; skills in project scope |
| 2 | **Claude Code** | `claude` | `~/.claude/skills/` | `.claude/skills/` | Skills (`antigravity-mobile`, `remote-pair`, `mobile-ops`) — or install full plugin via `/plugin marketplace add yunusemrejs/antigravity-mobile` |
| 3 | **OpenAI Codex** | `codex` | `~/.codex/skills/` | `.codex/skills/` | Skills (`antigravity-mobile`, `remote-pair`, `mobile-ops`) |
| 4 | **OpenCode** | `opencode` | `~/.config/opencode/skills/` | `.opencode/skills/` | Skills (`antigravity-mobile`, `remote-pair`, `mobile-ops`) |
| 5 | **Cursor** | `cursor` | `~/.cursor/skills/` | `.cursor/skills/` | Skills (`antigravity-mobile`, `remote-pair`, `mobile-ops`) |
| 6 | **Windsurf** | `windsurf` | `~/.codeium/windsurf/skills/` | `.windsurf/skills/` | Skills (`antigravity-mobile`, `remote-pair`, `mobile-ops`) |
| 7 | **Gemini CLI** | `gemini` | `~/.gemini/skills/` | `.gemini/skills/` | Skills (`antigravity-mobile`, `remote-pair`, `mobile-ops`) |
| 8 | **GitHub Copilot** | `copilot` | `~/.copilot/skills/` | `.github/skills/` | Skills (`antigravity-mobile`, `remote-pair`, `mobile-ops`) |
| 9 | **Open `.agents/` Standard** | `agents` | `~/.agents/skills/` | `.agents/skills/` | Cross-agent standard skills directory |

---

## Harness-Specific Instructions

### 1. Google Antigravity (Full Plugin + Side Pane MCP App)

Antigravity gets the complete plugin experience: Side Pane QR Control Hub (`Mobile Control`), `agm_*` MCP tools, `SessionStart`/`Stop` phone-alert hooks, plugin rules, and `mobile-bridge-doctor` subagent.

**Option A — Antigravity CLI:**
```bash
agy plugin install https://github.com/yunusemrejs/antigravity-mobile
```

**Option B — Universal npm CLI:**
```bash
npx antigravity-mobile install --target antigravity --scope global
```

**Option C — Local Git Checkout (zero `node_modules` copied):**
```bash
git clone https://github.com/yunusemrejs/antigravity-mobile.git
cd antigravity-mobile
./scripts/install.sh          # copy runtime-only bundle
# or for active plugin development:
./scripts/install.sh --link   # symlink checkout into ~/.gemini/config/plugins/antigravity-mobile
```

After installation, open Antigravity and ask:
> *"Open Antigravity Mobile Control and generate a QR pairing code for my Android phone."*

### 2. Claude Code

Install directly through Claude Code's marketplace manifest (`.claude-plugin/marketplace.json`):

```text
/plugin marketplace add yunusemrejs/antigravity-mobile
```

Or install only the skills via CLI:
```bash
npx antigravity-mobile install --target claude --scope global
```

### 3. `skills.sh` Universal Skill Registry

Works with any `skills.sh`-compatible agent harness:

```bash
npx skills add yunusemrejs/antigravity-mobile
```

### 4. Codex, OpenCode, Cursor, Windsurf, Gemini CLI, GitHub Copilot & `.agents/`

Install into a single harness or all of them at once:

```bash
# Single harness (global)
npx antigravity-mobile install --target cursor --scope global

# Single harness (current repo)
npx antigravity-mobile install --target copilot --scope project

# Symlink instead of copying (keeps skills synced with a local git checkout)
npx antigravity-mobile install --target codex --scope global --mode symlink

# Overwrite existing files cleanly
npx antigravity-mobile install --target all --scope global --force
```

---

## Running the Standalone Bridge Alongside Any Harness

Even when using Cursor, Codex, OpenCode, or Claude Code without Antigravity's MCP Side Pane open, you can launch the bridge directly from any terminal and inspect your local Antigravity brain transcripts and swarms from Android:

```bash
# Start bridge on local Wi-Fi LAN and print a scannable ASCII QR code in terminal
npx antigravity-mobile pair --lan

# Start bridge behind a Cloudflare Quick Tunnel (4G/5G anywhere)
npx antigravity-mobile pair --tunnel

# Run headless bridge daemon (default port 18765)
npx antigravity-mobile start --lan --port 18765
```

---

## Diagnostics & Clean Uninstall

```bash
# Verify Node >=18, plugin manifest, SKILL.md (<200 lines), cloudflared, adb, java, and LS health
npx antigravity-mobile doctor [--port 18765]

# Check running bridge health & URL
npx antigravity-mobile status [--port 18765]

# List paired devices (--all includes revoked records) and revoke a device by ID
npx antigravity-mobile devices [--all]
npx antigravity-mobile revoke <device-id>

# Uninstall from a specific harness or all detected targets
npx antigravity-mobile uninstall --target antigravity --scope global [--dry-run]
# Or from a local repo checkout:
./scripts/uninstall.sh
```
