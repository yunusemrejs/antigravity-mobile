# Antigravity Mobile

<p align="center">
  <img src="./docs/assets/social-preview.svg" alt="Antigravity Mobile — QR Android Remote Controller for Google Antigravity IDE with Live Sessions, Swarms, Subagents, and MCP Servers" width="100%" />
</p>

[![npm version](https://img.shields.io/npm/v/antigravity-mobile?style=flat-square&color=10b981)](https://www.npmjs.com/package/antigravity-mobile)
[![License: MIT](https://img.shields.io/badge/license-MIT-3b82f6?style=flat-square)](./LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/yunusemrejs/antigravity-mobile/ci.yml?label=CI&style=flat-square)](https://github.com/yunusemrejs/antigravity-mobile/actions/workflows/ci.yml)
[![Android APK](https://img.shields.io/github/actions/workflow/status/yunusemrejs/antigravity-mobile/android-apk.yml?label=Android%20APK&style=flat-square)](https://github.com/yunusemrejs/antigravity-mobile/actions/workflows/android-apk.yml)
[![Node >=18](https://img.shields.io/badge/node-%3E%3D18-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Antigravity MCP App](https://img.shields.io/badge/Antigravity-MCP%20App-6366f1?style=flat-square)](#architecture)
[![Zero Runtime Dependencies](https://img.shields.io/badge/runtime%20deps-0-0f172a?style=flat-square)](./package.json)

**TL;DR:** **Antigravity Mobile** lets you pair any Android phone with **Google Antigravity IDE** in one QR scan directly from Antigravity's Side Pane—using either the zero-install Android PWA or the native Kotlin Jetpack Compose companion app (100% OSI-clean Apache-2.0 stack). Monitor live sessions, dispatch follow-up prompts, steer agent swarms and subagents, inspect workspace Git status, manage plugins and MCP servers, and receive real-time turn alerts over opt-in Wi-Fi LAN or 4G/5G Cloudflare Quick Tunnel with **zero cloud accounts**, **zero telemetry**, and **zero runtime npm dependencies**.

> **Trademark & Non-Affiliation Disclaimer:** Independent, unofficial open-source community tool (`MIT License`). Not affiliated with, endorsed by, or sponsored by Google LLC, Anthropic PBC, OpenAI, Cloudflare Inc., or any other trademark holder. "Antigravity", "Android", "Claude", "Codex", and "Cloudflare" are trademarks of their respective owners, used solely for nominative compatibility.

## 1-Command Install

```bash
# Universal CLI — auto-detects & installs across 9 AI coding harnesses
npx -y antigravity-mobile install

# Or zero-npm 1-line Antigravity Plugin + CLI installer
curl -fsSL https://raw.githubusercontent.com/yunusemrejs/antigravity-mobile/main/scripts/install.sh | bash
```

Then pair your Android phone in one command (or open **Mobile Control** in Antigravity's Side Pane):

```bash
npx -y antigravity-mobile pair --lan      # Same Wi-Fi (prints scannable ASCII QR)
npx -y antigravity-mobile pair --tunnel   # 4G/5G anywhere via opt-in Cloudflare Quick Tunnel
```

---

## 30-Second Quick Start (All 4 Distribution Channels)

### 1. Universal CLI (Auto-Detects 9 AI Coding Harnesses)

```bash
npx -y antigravity-mobile install
npx -y antigravity-mobile pair --lan        # Opt-in same Wi-Fi LAN (prints scannable ASCII QR)
# Or access from anywhere over 4G/5G (opt-in Cloudflare Quick Tunnel):
npx -y antigravity-mobile pair --tunnel     # Starts ephemeral HTTPS tunnel + QR
```

### 2. `skills.sh` Ecosystem

```bash
npx skills add yunusemrejs/antigravity-mobile
```

### 3. Google Antigravity Plugin (Includes Live Side Pane QR Control Hub)

```bash
# 1-line remote installer (runtime-only zero-node_modules bundle)
curl -fsSL https://raw.githubusercontent.com/yunusemrejs/antigravity-mobile/main/scripts/install.sh | bash

# Or via Antigravity CLI:
agy plugin install https://github.com/yunusemrejs/antigravity-mobile
```

Or install directly from a local clone:

```bash
git clone https://github.com/yunusemrejs/antigravity-mobile.git
cd antigravity-mobile && ./scripts/install.sh
```

Then ask Antigravity: *"Open Mobile Control and generate a QR code for my Android phone."*

### 4. Claude Code Marketplace + Android QR Scan

```text
/plugin marketplace add yunusemrejs/antigravity-mobile
```

**On Android:**
- **Instant PWA (0 MB install):** Point your Android camera at the QR code -> Chrome opens `#pair=...`, auto-exchanges the single-use code, strips the URL fragment, and lands straight on your live dashboard. Tap **Add to Home screen** for full-screen mode.
- **Native Kotlin App (APK — AOSP / GrapheneOS / F-Droid Friendly):** Download `antigravity-mobile-v*-debug.apk` from [GitHub Releases](https://github.com/yunusemrejs/antigravity-mobile/releases) (or build `android/`) and scan the QR with the built-in CameraX + Apache-2.0 ZXing Core scanner.

---

## Android Mobile UI Gallery & Step-by-Step Visual Setup

Captures rendered at Android Pixel mobile viewport (`390×844`, 2× DPR) against a synthetic demo workspace (`acme-payments-api`, `orbital-web-ui`, `edge-inference-kit`, `docs-portal`) with **0** console errors and **0** horizontal overflow in Dark and Daylight themes:

### Step 1 -> Install in 1 Line & Scan the QR Code

Run `npx -y antigravity-mobile install` (or the 1-line `curl | bash` installer above), open **Mobile Control** in Antigravity's Side Pane (or run `npx -y antigravity-mobile pair --lan` / `--tunnel`), and scan the QR code from Android.

### Step 2 -> Steer Sessions, Models & Effort, Git Diffs, Swarms & MCP from Android

| 1. QR & Manual Pairing | 2. Chat-First Slide-Out Sidebar | 3. Editorial Chat & Model/Effort |
| :---: | :---: | :---: |
| <img src="./docs/screenshots/01-qr-pairing.png" alt="Antigravity Mobile Android QR code auto-pairing and manual Crockford Base32 pairing screen in warm charcoal dark theme" width="250" /> | <img src="./docs/screenshots/02-sessions-pulse-dark.png" alt="Antigravity Mobile Android ChatGPT-style slide-out sidebar drawer with Search, Swarms, Agents, Control and MCP, Projects folders, and chronological chats" width="250" /> | <img src="./docs/screenshots/03-session-detail-prompt.png" alt="Antigravity Mobile Android editorial chat transcript with model and effort selector pill, right-aligned user bubble, quiet 1-line tool disclosures, rendered Markdown prose, and floating pill composer" width="250" /> |
| *Zero-install `#pair=` auto-exchange, native QR scanner & `XXXX-XXXX` manual entry* | *Slide-out drawer with Search, Projects folders, chronological chats & live host footer* | *Real Antigravity model + effort pill, tool disclosures, Markdown code & pill composer* |

| 4. File-by-File Git Diff Viewer | 5. Swarm Mission Control (Live Board) | 6. Control & MCP (Daylight Theme) |
| :---: | :---: | :---: |
| <img src="./docs/screenshots/06-files-changed-diff.png" alt="Antigravity Mobile Android file-by-file Git diff viewer showing modified and untracked files, additions and deletions stats, color-coded unified diff with line numbers, and masked sensitive .env file" width="250" /> | <img src="./docs/screenshots/04-swarm-mission-control.png" alt="Antigravity Mobile Android live agent swarm mission control board showing worker roster pills, plan threads, one-tap mention chips, and floating pill composer" width="250" /> | <img src="./docs/screenshots/05-control-light.png" alt="Antigravity Mobile Android Control and MCP settings in daylight light theme showing theme switch, push alerts, ready MCP servers with tool counts, and 1-tap Refresh" width="250" /> |
| *File-by-file status (`M`/`?`), line-numbered unified diffs, Copy & `.env` secret lock* | *Live worker pills (`working`/`waiting`), plan threads, `@worker` chips & pill composer* | *Grouped Settings with Dark/Light switch, MCP servers (`READY`), Plugins & Revoke* |

---

## Measured Performance & Architecture

Built for instantaneous response over both Wi-Fi LAN and cellular 4G/5G networks with **0 runtime Node.js dependencies**. Verified live against a running Google Antigravity Language Server and active swarm:

| Endpoint / Surface | Optimization | Measured Live Result |
| --- | --- | --- |
| **`GET /api/v1/overview`** | 3s SWR in-memory cache (`X-AGM-Cache`) + `node:zlib` Gzip + weak `ETag` (`304`) | **`1.27 ms`** warm avg · Gzip `15.9 KB -> 4.1 KB` (**73.9% smaller**) · `304` in **`0.74 ms`** (`0 B`) |
| **`GET /api/v1/sessions?limit=30`** | 3s SWR cache + immediate mutation invalidation + Gzip + `ETag` (`304`) | **`0.71 ms`** warm avg · Gzip `21.4 KB -> 2.9 KB` (**86.2% smaller**) · `304` in **`0.51 ms`** (`0 B`) |
| **Static PWA Bundle (`/app.js`)** | `node:zlib` Gzip + per-mtime `ETag` + `sw.js` (`agm-pwa-v2`) precaching | Gzip `103.0 KB -> 24.7 KB` (**76.1% smaller**) · `304 Not Modified` verified |
| **Instant Android PWA (`mobile-web/`)** | Synchronous `localStorage` warm cache (`agm_cache_v1`), payload-fingerprint DOM diffing, CSS `content-visibility: auto` | `<50 ms` warm render, `0` console errors, `0` scroll/focus jump on SSE ticks, `scrollWidth === 390` (Dark + Light) |
| **Native Android App (`android/`)** | `WarmStartCache` (`SharedPreferences`), parallel `coroutineScope { async }` boot on `Dispatchers.IO`, `@Immutable` models + stable `LazyColumn` keys, OkHttp Gzip + `ConnectionPool(5, 5m)` + `304` ETag | Instant warm-start UI hydration & smooth Compose scrolling |

---

## Architecture

Everything runs locally on your workstation using Node.js `>=18` built-in ESM modules (`node:http`, `node:crypto`, `node:fs`)—no relay database, no third-party login, no telemetry, and zero runtime dependencies. By default the bridge binds strictly to loopback (`127.0.0.1`); Wi-Fi LAN (`0.0.0.0`) and Cloudflare Quick Tunnel are explicit user opt-ins.

```mermaid
flowchart LR
    Phone["Android Phone\n(Native Kotlin App / Instant PWA)"]
    Bridge["Local Bridge Server\n(Node >=18 HTTP + SSE, Port 18765)"]
    LS["Antigravity Language Server\n(ConversationService + LanguageServerService\n& ~/.gemini/antigravity/brain + swarm FS)"]
    IDE["Antigravity IDE UI\n(MCP App Side Pane QR + Stop Hook)"]

    Phone <-->|"HTTPS / SSE + SHA-256 Bearer\n(Opt-in LAN / Cloudflare Tunnel / Tailscale)"| Bridge
    Bridge <-->|"Connect HTTP+JSON RPC\n+ Brain / Swarm FS"| LS
    IDE <-->|"MCP stdio (agm_* tools)\n+ Loopback /api/v1/internal/notify"| Bridge
    LS <-->|"Local IDE Runtime"| IDE
```

---

## Controlled Antigravity Features (Phone vs Desktop Parity Matrix)

| Capability | Antigravity Desktop | Android Mobile (PWA & Native App) | Underlying Bridge Mechanism |
| --- | --- | --- | --- |
| **Sessions & Live Transcripts** | Full conversation list, transcripts, pin/star/rename/archive/delete | 3-second "Right Now" pulse hero, filters (`All`/`Running`/`Pinned`/`Starred`/`Archived`), search, crisp chat bubbles, collapsible tool-call pills, pin/star/rename/archive/confirm-delete | `ConversationService` Connect RPCs + read-only `~/.gemini/antigravity/brain/<id>/.system_generated/logs/transcript.jsonl` |
| **New Sessions & Follow-Up Prompts** | Create conversations & send turns | Floating `+ New Session`, auto-growing mobile composer, 1-tap Quick Prompt chips (`Status?`, `Run tests`, `Summarize diff`, `Continue`), Project + Model (`flash`/`pro`) pills | `POST /api/v1/sessions` (`CreateConversation`) and honest linked continuation (`tags: ["mobile", "continue:<id>"]`) via `POST /api/v1/sessions/:id/prompt` (rate-limited: 20 req / 10m per device) |
| **Agent Swarms & Message Boards** | Shared swarm board, plan, worker roster | Live `plan.json` outcome thread cards, horizontal worker pills (`working`/`waiting`/`stopped`/`killed`), live `#seq` board, 1-tap `@worker` quick-mention chips | Read-only `.system_generated/swarm/{swarm.json,members.json,plan.json,board.jsonl}` parser + `GET/POST /api/v1/swarms/:id` (relays via linked conversation `tags: ["mobile", "swarm:<id>"]`, never mutating internal board files) + SSE `swarm_update` |
| **Subagents & Workers** | Nested subagent / worker execution | Dedicated **Agents** view showing parent session, role, status, model, and current focus | `GET /api/v1/agents` aggregated from conversations & swarm rosters |
| **Projects & Git Telemetry** | Open workspaces and Git state | Workspace list with Git branch, clean/dirty badge, last commit, session count, and 1-tap **New Session in Project** | `GET /api/v1/projects` (bounded-timeout `git` inspection) |
| **Plugins & Skills** | Installed plugins & skills inventory | Live list of discovered Antigravity plugins, versions, and bundled skills | Documented `LanguageServerService/GetAllPlugins` (plus read-only `~/.gemini/config/` fallback) via `GET /api/v1/plugins` |
| **MCP Servers** | Configured MCP servers & tool counts | Live server inventory, tool schema counts, + 1-tap **Refresh MCP Servers** button | Read-only `~/.gemini/config/mcp_config.json`, plugin `mcp_config.json`, & `~/.gemini/antigravity/mcp/` schemas via `GET /api/v1/mcp` + documented `RefreshMcpServers` via `POST /api/v1/mcp/refresh` |
| **Live Turn & Error Alerts** | Desktop focus / pane updates | Real-time SSE alerts, Android `NotificationChannel` (APK) / Web Notifications (PWA), plus `agm_notify_phone` | `hooks/stop.mjs` loopback POST (`x-agm-internal-secret`) to `/api/v1/internal/notify` -> SSE `alert` |

---

## 9 Supported Harnesses, Install Commands & Directory Paths

| Harness | Install Command | Global Directory | Project Directory |
| --- | --- | --- | --- |
| **Google Antigravity** | `npx antigravity-mobile install --target antigravity` | `~/.gemini/config/plugins/antigravity-mobile/` | `.antigravity/skills/` |
| **Claude Code** | `/plugin marketplace add yunusemrejs/antigravity-mobile` or `--target claude` | `~/.claude/skills/` | `.claude/skills/` |
| **OpenAI Codex** | `npx antigravity-mobile install --target codex` | `~/.codex/skills/` | `.codex/skills/` |
| **OpenCode** | `npx antigravity-mobile install --target opencode` | `~/.config/opencode/skills/` | `.opencode/skills/` |
| **Cursor** | `npx antigravity-mobile install --target cursor` | `~/.cursor/skills/` | `.cursor/skills/` |
| **Windsurf** | `npx antigravity-mobile install --target windsurf` | `~/.codeium/windsurf/skills/` | `.windsurf/skills/` |
| **Gemini CLI** | `npx antigravity-mobile install --target gemini` | `~/.gemini/skills/` | `.gemini/skills/` |
| **GitHub Copilot** | `npx antigravity-mobile install --target copilot` | `~/.copilot/skills/` | `.github/skills/` |
| **Open `.agents/` Standard** | `npx antigravity-mobile install --target agents` | `~/.agents/skills/` | `.agents/skills/` |

See [docs/HARNESS_SETUP.md](./docs/HARNESS_SETUP.md) for `--scope`, `--mode symlink`, `--force`, and `--dry-run` options.

---

## Connectivity & Security Modes

| Mode | Command / Flag | Bind & Transport | Best For | Security Controls Active |
| --- | --- | --- | --- | --- |
| **Localhost / ADB Reverse** *(Default)* | `pair --local` + `adb reverse tcp:18765 tcp:18765` | `127.0.0.1:18765` (loopback only) | Safest default, USB cable pairing, Android emulators | 8-char single-use QR code (5m TTL), 8 attempts / 5m IP rate limit, constant-time verify, SHA-256 hashed 256-bit Bearer token, `X-Confirm-Delete: true` |
| **Local Wi-Fi LAN** *(Opt-in)* | `pair --lan` / `mode: "lan"` | `0.0.0.0:18765` over private RFC1918 subnet | Home or trusted office Wi-Fi (lowest latency, zero internet egress) | All base controls + private local subnet scope |
| **Cloudflare Quick Tunnel (4G/5G)** *(Opt-in)* | `pair --tunnel` / `mode: "tunnel"` | `127.0.0.1:18765` + ephemeral `https://*.trycloudflare.com` TLS | Remote access from coffee shop, commute, or cellular 4G/5G *(subject to Cloudflare ToS)* | All base controls + end-to-end TLS + loopback-only local bind + clean `cloudflared` shutdown (zero zombie tunnels) |
| **Tailscale / WireGuard** *(Opt-in)* | `start --lan` over tailnet IP | Encrypted peer-to-peer tailnet (`100.x.y.z`) | Always-on private multi-device remote access without ephemeral URLs | All base controls + WireGuard device identity + zero public DNS exposure |

Data sovereignty, GDPR/KVKK privacy posture, and full threat model: [docs/SECURITY.md](./docs/SECURITY.md).

---

## Antigravity Terms of Service & Acceptable Use

- **Personal Single-User Companion Only:** Antigravity Mobile is built strictly so you can monitor and steer **your own local Antigravity instance** from **your own personal Android device(s)**. Do **not** share pairing URLs or Bearer tokens with third parties, and do **not** operate the bridge as a shared gateway, multi-user proxy, or reseller endpoint.
- **Built-In Anti-Abuse Guardrails:** The bridge enforces a hard default limit of **`MAX_PAIRED_DEVICES = 3`** (configurable up to `5` max for your own personal devices) and a per-device prompt/session creation rate limit (**20 requests per 10 minutes**). It exposes **zero** raw LLM proxy endpoints and never reads OAuth tokens, browser cookies, or external credentials.
- **Documented Interfaces Only:** All Antigravity integration uses strictly officially documented Antigravity interfaces—`ConversationService`, `GetAllPlugins`, `RefreshMcpServers`, SEP-1865 MCP Apps, `hooks.json`, and read-only inspection of your own local `~/.gemini/` workspace files.
- **Native Guardrails Preserved:** 100% of Antigravity's native sandbox, network policy, and command-approval prompts remain intact and cannot be bypassed from mobile.

---

## Android PWA vs Native Kotlin App

| Feature | Instant Android PWA (`mobile-web/`) | Native Android App (`android/`, Kotlin + Compose) |
| --- | --- | --- |
| **Install Friction** | **Zero install** — open QR link in Android Chrome, optionally tap *Add to Home screen* | Install prebuilt APK from GitHub Releases or build with Gradle 8.9 / Android Studio |
| **QR Pairing** | Auto-pairs from `#pair=...` URL fragment + in-app Chrome `BarcodeDetector` scanner | Built-in **CameraX + Apache-2.0 ZXing Core** real-time QR scanner + `agmobile://pair?...` deep link |
| **Open-Source / De-Googled Compatibility** | 100% self-contained vanilla ES2022, zero CDNs/fonts/trackers | **100% OSI-approved dependencies** (zero proprietary Play Services / barcode SDKs — works on AOSP, GrapheneOS, and F-Droid) |
| **Credential Storage** | Origin-scoped `localStorage` (pairing code stripped from URL immediately) | Android Keystore-backed **`EncryptedSharedPreferences`** (`AES256_GCM`, backups disabled) |
| **UI System** | Dark & daylight obsidian Mission Control UI, 48px thumb targets | Native **Jetpack Compose + Material 3 Dynamic Color** (Android 12+ wallpaper tinting) |
| **Live Sync & 5 Views** | Full SSE `/api/v1/stream` + Sessions, Swarms, Projects & Agents, Control, Alerts | Full OkHttp REST + `okhttp-sse` + Sessions, Swarms, Projects & Agents, Control, Alerts |
| **Notifications** | Web Notification API (requires HTTPS via `--tunnel`, Tailscale, or `localhost`) | Native Android `NotificationChannel` + `AntigravityMonitorService` (`POST_NOTIFICATIONS`) |
| **Network Cleartext Guard** | Browser origin policy | Release `network_security_config.xml` enforces HTTPS publicly; Kotlin guards restrict HTTP to loopback/RFC1918/mDNS |

Step-by-step setup and Gradle build commands: [docs/ANDROID_SETUP.md](./docs/ANDROID_SETUP.md).

---

## MCP Tools & CLI Reference

### Antigravity MCP Server (`antigravity-mobile_mobile`)

| MCP Tool | Visibility | Purpose |
| --- | --- | --- |
| `agm_open_mobile_hub` | Model + UI (`aux_pane`, `global`) | Auto-starts bridge, generates fresh inline SVG QR, opens **Mobile Control** panel |
| `agm_pair_device` | Model | Generates single-use 5-min QR (SVG + ASCII) and both Web `#pair=` & `agmobile://` URIs (`lan` / `tunnel` / `local`) |
| `agm_bridge_status` | Model | Returns bridge URL, LAN IP, tunnel status, Language Server status, paired devices, and active SSE clients |
| `agm_list_devices` | Model | Lists paired Android devices (`deviceId`, name, platform, paired/last-seen timestamps — never raw tokens) |
| `agm_revoke_device` | Model | Permanently revokes a paired device (`401` on all subsequent requests) |
| `agm_notify_phone` | Model | Pushes a real-time SSE alert (`info` / `success` / `warning` / `error`) to connected phones |
| `agm_app_snapshot` / `agm_app_action` | App-only (`visibility: ["app"]`) | Drives interactive QR regeneration, tunnel toggle, bridge lifecycle, revoke, and test alerts in `ui/hub.html` |

### Universal CLI (`npx antigravity-mobile`)

```bash
npx antigravity-mobile install [--target auto|all|antigravity|claude|codex|opencode|cursor|windsurf|gemini|copilot|agents] [--scope project|global] [--mode copy|symlink] [--force] [--dry-run]
npx antigravity-mobile uninstall [--target auto|all|...] [--scope project|global] [--dry-run]
npx antigravity-mobile detect
npx antigravity-mobile doctor [--port 18765]
npx antigravity-mobile pair [--lan|--tunnel|--local] [--port 18765]
npx antigravity-mobile start [--lan|--tunnel|--local] [--port 18765]
npx antigravity-mobile status [--port 18765]
npx antigravity-mobile devices [--all]
npx antigravity-mobile revoke <device-id>
```

---

## Frequently Asked Questions (FAQ)

### 1. How secure is QR code pairing?
Every QR code carries an 8-character Crockford Base32 pairing code that expires in **5 minutes** and is strictly **single-use**. Exchanging the code is IP rate-limited (max 8 attempts per 5 minutes), verified with `crypto.timingSafeEqual`, and issues a 256-bit random Bearer token stored on disk **only as a SHA-256 hash** (`0o600`)—raw tokens are never written to `devices.json` or `debug.log`. Web QR URLs place `#pair=...` inside the URL fragment so codes never leak in HTTP request logs or `Referer` headers.

### 2. Can I control Antigravity from 4G/5G outside my home or office Wi-Fi?
Yes. Opt in to **Cloudflare Remote Tunnel** inside the Antigravity Side Pane (`Mobile Control`) or run `npx antigravity-mobile pair --tunnel`. Antigravity Mobile launches `cloudflared` pointed at your loopback bridge (`127.0.0.1:18765`), exposes an ephemeral TLS `https://*.trycloudflare.com` URL protected by your Bearer token, and terminates the tunnel cleanly on exit (opt-in and subject to Cloudflare's own Terms of Service). For permanent private access with a stable hostname, run the bridge over **Tailscale**.

### 3. Does Antigravity Mobile require a cloud account or send my code to third-party servers?
No. Antigravity Mobile is **100% local-first** with zero user accounts, zero author-operated cloud relay, and zero analytics telemetry (GDPR/KVKK friendly—your prompts, transcripts, and code never touch author servers). In loopback, Wi-Fi LAN, or Tailscale mode, all traffic remains strictly on your private network; if you opt in to Cloudflare Quick Tunnel, Cloudflare acts solely as an encrypted TLS transport pipe while authentication and storage stay exclusively on your workstation.

### 4. How does Swarm monitoring and posting work from Android?
The bridge reads Antigravity's on-disk swarm metadata under `~/.gemini/antigravity/brain/<id>/.system_generated/swarm/{swarm.json,members.json,plan.json,board.jsonl}` strictly read-only and streams updates in real time via SSE (`swarm_update`). From the **Swarms** tab on Android, you can monitor every worker's state (`working`, `waiting`, `stopped`, `killed`), read `#seq` messages with highlighted `@mentions`, and dispatch messages via `POST /api/v1/swarms/:id/message` (stored in the local outbox and relayed through a linked conversation tagged `["mobile", "swarm:<id>"]` without mutating internal swarm files).

### 5. What happens when I send a follow-up prompt to an existing session from my phone?
Antigravity's `ConversationService` Connect RPC does not expose arbitrary message injection into an already-running session. Rather than pretending injection happened, `POST /api/v1/sessions/:id/prompt` honestly creates a linked continuation conversation (`tags: ["mobile", "continue:<id>"]`) referencing the parent session context—or queues into the local bridge outbox (`outbox.ndjson`) if the Language Server is offline—and returns the exact `{ delivered, mode, conversationId }` receipt.

### 6. Should I use the instant Android PWA or the native Kotlin APK?
Start with the **instant PWA**: scanning the QR code opens it immediately in Android Chrome with full session, swarm, project, plugin, MCP, and SSE live-sync support and zero APK installation. Choose the **native Kotlin Compose APK** (`io.github.yunusemrejs.antigravitymobile`) when you want CameraX + Apache-2.0 ZXing Core QR scanning, Android Keystore `EncryptedSharedPreferences`, Material 3 Dynamic Color, AOSP/GrapheneOS/F-Droid compatibility, or native Android `NotificationChannel` background alerts.

### 7. Can I pair multiple devices and revoke a lost phone immediately?
Yes—you can pair up to **3 personal devices** by default (configurable up to 5 max to enforce personal single-user companion use), such as a phone and a tablet. Each device receives its own `deviceId` and independent 256-bit Bearer token. If a device is lost or replaced, click **Revoke** in Antigravity's Side Pane, call `agm_revoke_device({ device_id })`, or run `npx antigravity-mobile revoke <device-id>` to invalidate its token immediately (`401 Unauthorized` on the very next call).

### 8. How do I cleanly uninstall Antigravity Mobile?
Run `npx antigravity-mobile uninstall --target all --scope global` (or `./scripts/uninstall.sh` from a local clone) to remove the Antigravity plugin bundle (`~/.gemini/config/plugins/antigravity-mobile`) and installed harness skills. To also delete paired device hashes and local logs, remove `~/.antigravity-mobile`.

---

## Documentation & Legal

- [REST, SSE & QR Protocol Specification](./docs/PROTOCOL.md)
- [Multi-Harness Setup Guide (9 Harnesses)](./docs/HARNESS_SETUP.md)
- [Android Setup Guide (PWA & Native Kotlin App)](./docs/ANDROID_SETUP.md)
- [Security Architecture, Privacy & Threat Model](./docs/SECURITY.md)
- [Release, Distribution & GEO/SEO Checklist](./docs/RELEASE_AND_SEO_CHECKLIST.md)
- [Third-Party Open-Source Notices](./THIRD_PARTY_NOTICES.md) · [Contributing Guide](./CONTRIBUTING.md) · [Changelog](./CHANGELOG.md)
- Machine-readable AI indexes: [llms.txt](./llms.txt) · [llms-full.txt](./llms-full.txt)

---

## License, Disclaimer & Citation

Released under the [MIT License](./LICENSE) — **Copyright © 2026 Yunus Emre Kara** ([`@yunusemrejs`](https://github.com/yunusemrejs)). Provided **"AS IS"**, without warranty of any kind, express or implied, per the MIT License. See [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) for bundled build-time and Android open-source attributions.

> **Trademark & Non-Affiliation Notice:** Independent, unofficial open-source community tool (`MIT License`). Not affiliated with, endorsed by, or sponsored by Google LLC, Anthropic PBC, OpenAI, Cloudflare Inc., or any other trademark holder. "Antigravity", "Android", "Claude", "Codex", and "Cloudflare" are trademarks of their respective owners, used solely for nominative compatibility.

If you reference **Antigravity Mobile** in papers, benchmarks, or technical guides, please use [`CITATION.cff`](./CITATION.cff):

```bibtex
@software{kara_2026_antigravity_mobile,
  author  = {Kara, Yunus Emre},
  title   = {Antigravity Mobile},
  version = {1.0.0},
  year    = {2026},
  license = {MIT},
  url     = {https://github.com/yunusemrejs/antigravity-mobile}
}
```
