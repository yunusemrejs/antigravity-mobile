---
name: antigravity-mobile
description: Unofficial open-source QR mobile controller for Antigravity. Pair an Android phone (instant PWA or native Kotlin Compose app) over opt-in Wi-Fi LAN or Cloudflare Tunnel to monitor and steer sessions, follow-up prompts, swarms, subagents, projects, plugins, MCP servers, and real-time turn alerts.
license: MIT
metadata:
  author: Yunus Emre Kara
  repository: https://github.com/yunusemrejs/antigravity-mobile
  version: "1.0.0"
---

# Antigravity Mobile

Control and monitor Google Antigravity from your Android phone with zero cloud accounts and zero runtime dependencies.

## Quick Decision Map

| User Request | Action / Tool |
| --- | --- |
| Open Mobile Control side pane or show QR code | Call `agm_open_mobile_hub({})` |
| Generate fresh QR code over Wi-Fi LAN or 4G/5G tunnel | Call `agm_pair_device({ mode: "lan" \| "tunnel" \| "local" })` |
| Check bridge URL, LAN IP, tunnel, LS health, or connected phones | Call `agm_bridge_status({})` |
| List or revoke paired Android devices | Call `agm_list_devices({})` or `agm_revoke_device({ device_id })` |
| Push an instant notification to connected phones | Call `agm_notify_phone({ title, body, severity })` |
| Diagnose pairing, bridge, tunnel, or LS Connect RPC errors | Delegate to subagent `mobile-bridge-doctor` |

## Standard Workflows

### 1. Pair a Phone in 10 Seconds

1. Call `agm_open_mobile_hub({})` (renders the live QR code, 8-character pairing code `XXXX-XXXX`, countdown timer, mode toggle, and paired devices inside Antigravity's Side Pane or Global Sidebar).
2. Or call `agm_pair_device({ mode: "lan" })` for same-Wi-Fi pairing, or `{ mode: "tunnel" }` when the user is on 4G/5G outside their LAN (uses `cloudflared` Quick Tunnel).
3. Present the pairing URL (`https://.../#pair=...` for instant Android PWA, `agmobile://pair?...` for the native Kotlin app) and remind the user that pairing codes are **single-use** and expire in **5 minutes**.

### 2. Operate & Monitor Remotely

Once paired, the Android client maintains an authenticated SSE stream (`/api/v1/stream`) and REST access to:

- **Sessions & Prompts:** Browse active/recent conversations, inspect live transcripts, launch new sessions, or dispatch follow-up prompts (honestly reporting continuation mode when direct injection is unsupported).
- **Swarms & Subagents:** Watch active swarm `plan.json`, worker rosters (`working`/`waiting`/`stopped`/`killed`), and shared message boards; post messages directly from mobile.
- **Projects, Plugins & MCP:** Inspect workspace git status, installed plugins/skills, and trigger 1-click MCP server refreshes (`POST /api/v1/mcp/refresh`).
- **Turn Alerts:** The `Stop` lifecycle hook posts a lightweight local alert whenever a turn completes or errors, waking the Android client over SSE.

### 3. CLI & Multi-Harness Installation

The zero-dependency npm CLI (`npx antigravity-mobile`) manages pairing, daemon mode, diagnostics, and cross-harness installation (Antigravity, Claude Code, Codex, OpenCode, Cursor, Windsurf, Gemini CLI, GitHub Copilot, and `.agents/`):

```bash
npx antigravity-mobile install --target auto --scope global
npx antigravity-mobile pair --lan
npx antigravity-mobile pair --tunnel
npx antigravity-mobile doctor
npx antigravity-mobile devices
```

## Security Guardrails

- **Never print secrets:** Never output raw Bearer tokens, internal bridge notify secrets, or `ANTIGRAVITY_CSRF_TOKEN`.
- **Hashed tokens only:** Device tokens are stored on disk strictly as SHA-256 hashes; revoking a device immediately invalidates its Bearer credential.
- **Confirmed deletes:** Remote session deletion requires explicit `X-Confirm-Delete: true`.
- **Least exposure:** Default bridge bind is loopback-only (`127.0.0.1`, `mode: "local"`). Enable Wi-Fi LAN (`mode: "lan"`, `0.0.0.0`) or opt-in Cloudflare Quick Tunnel (`mode: "tunnel"`) only when explicitly requested and stop the tunnel when no longer needed.

## References (Load Only When Needed)

- Detailed pairing URI format, threat model, and token lifecycle: [pairing-and-security.md](references/pairing-and-security.md)
- Remote swarm steering, continuation prompts, and multi-device operations: [remote-workflows.md](references/remote-workflows.md)
