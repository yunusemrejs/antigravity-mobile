# Changelog

All notable changes to **Antigravity Mobile** (`yunusemrejs/antigravity-mobile`) are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.1] - 2026-11-30

### Added & Improved
- **Interactive Remote Approvals, Model Question Answering & Rich Session Completion Notifications (`hooks/`, `server/`, `android/`, `mobile-web/`):**
  - Added a `PreToolUse` hook (`hooks/pre-tool-use.mjs`, matcher `ask_question|run_command`) alongside an upgraded `Stop` hook (`hooks/stop.mjs`) and bridge-side live session transition detector (`running -> idle/question/error`, deduplicated over 20s):
    - **`ask_question` prompts:** Instantly pushes the model's exact question and selectable options to Android without blocking the desktop UI, letting you pick an option or reply directly from the notification shade or in-app banner.
    - **High-impact `run_command` approvals:** When an Android client is actively connected over SSE, `POST /api/v1/internal/approval-wait` delivers a heads-up Approve/Deny notification with secret-redacted command preview and awaits a real-time `{"decision":"allow"|"deny"}` response (`hook_direct`), failing safe to `{"decision":"ask"}` on timeout or when no phone is connected so desktop never freezes.
    - **Rich session-completion & end-of-turn question alerts:** Extracts the real project name and clean plain-text final reply summary from `transcriptPath`, skips `USER_CANCELED`, detects trailing questions/confirmation prompts, and notifies Android immediately.
  - Added `POST /api/v1/alerts/:id/respond` and SSE `alert_resolved` cross-device synchronization in `server/bridge-http.mjs` & `server/store.mjs`.
  - **Native Android (`android/`):** Added 3 dedicated notification channels (`agm_action_required` heads-up double-pulse vibration, `agm_alerts` single-pulse, `agm_monitor` silent), `BigTextStyle` + `setSubText(projectName)` + category accent colors, `NotificationActionReceiver` (`BroadcastReceiver`) with 1-tap `Approve` / `Deny` / quick-option buttons and inline Android Direct Reply (`RemoteInput` with Android 12+ `FLAG_MUTABLE`), auto-expiring silent resolution feedback, cross-device notification auto-cancel on `alert_resolved`, a floating `ActionPromptBanner` across all screens with live countdown, and upgraded `ControlScreen` alert rows with status pills & inline actions.
  - **Android PWA (`mobile-web/`):** Upgraded Service Worker (`agm-pwa-v10`) with notification action buttons (`Approve` / `Deny` / `Answer` / `Open Chat`) and `notificationclick` client messaging, subtle Web Audio chime, floating `#action-prompt-banner` with countdown + 1-tap option chips + inline answer form, and upgraded Alerts list with status badges and inline controls.
- **Real Antigravity Model Catalog & Effort Selector (`server/`, `android/`, `mobile-web/`):**
  - Replaced the placeholder `Pro / Flash / Flash Lite` tier picker with the actual Antigravity model catalog (`Gemini 4 Neon`, `Gemini 4 Hydrogen`, `Gemini 4 Argon`, `Gemini 4 Carbon`, `Gemini 3.8 Flash`, `Claude Opus 5.5`, `Claude Sonnet 5.5`, `GPT-OSS 120B`, `Orchestrator`) plus dynamic discovery of additional models observed in local sessions, served via `GET /api/v1/models` and embedded in `GET /api/v1/overview`.
  - Added an Effort / Thinking Level segmented control (`Low` / `Medium` / `High` / `XHigh`) in both the Model Picker sheet and `+` Compose Options sheet across the native Android app and PWA, with automatic per-model effort clamping (e.g., `xhigh` -> `high` on models capped at `high`) and exact `<model>-<effort>` ID dispatch to `ConversationService/CreateConversation`.
  - Updated the centered top-bar pill to display the active model and effort (e.g. `Gemini 4 Neon · High ▾`).
- **Home Screen 2×2 Quick Prompt Card Alignment (`SessionDetailScreen.kt`, `mobile-web/styles.css`):**
  - Enforced equal-height aligned rows (`IntrinsicSize.Min` + `fillMaxHeight()` + fixed 2-line subtitle height on Android; `grid-auto-rows: 1fr` + `height: 100%` in PWA) so all four starter prompt cards align symmetrically across both rows.
- **File-by-File Git Diff Viewer (`server/`, `android/`, `mobile-web/`):**
  - Added `GET /api/v1/projects/diff` and `GET /api/v1/sessions/:id/diff` supporting changed-file summaries (`M/A/D/R/U`, `+additions`/`-deletions`, staged/unstaged, untracked new-file previews) and lazy per-file unified diffs (`?file=<relPath>`), with strict known-workspace containment, symlink escape checks, sensitive credential/`.env` content masking, secret redaction, and 64 KB truncation bounds.
  - Added native Compose `WorkspaceDiffBottomSheet` and PWA `#modal-diff-sheet` accessible in 1 tap from Project Workspaces and active Chats, with horizontal-scrolling color-coded unified diffs, old/new line numbers, and Copy Diff action.
- **Focused Google Antigravity Scope (`bin/cli.mjs`, `README.md`, `package.json`):**
  - Removed unnecessary third-party coding harness targets (Claude Code, Codex, OpenCode, Cursor, Windsurf, Gemini CLI, Copilot), `.claude-plugin/marketplace.json`, and `docs/HARNESS_SETUP.md` so the CLI, docs, and package focus exclusively on Google Antigravity.
- **Unified `Antigravity Mobile` Brand Identity & Redesigned Vector Icon (`assets/`, `server/`, `ui-src/`, `mobile-web/`, `android/`):**
  - Unified all naming across Antigravity's Plugin List, Side Pane, Global Sidebar (`aux_pane` / `global`), MCP App UI (`ui/hub.html`), PWA manifest, and native Android app to **`Antigravity Mobile`** (removing the mismatched `Mobile Control` title).
  - Designed one cohesive **Obsidian + Platinum Ascension Delta + Levitating Emerald Gravity Core + Dual Wireless Telemetry Arcs** vector brand mark and applied it identically across `assets/logo.svg`, `mobile-web/icons/icon-192.svg` / `icon-512.svg`, `mobile-web/index.html`, `ui-src/hub.ts` (`ui/hub.html`), Android Adaptive Launcher (`ic_launcher_background.xml` / `ic_launcher_foreground.xml`), `ic_notification.xml`, and Compose `AntigravityLogoMark`.
- **Bottom-Anchored Virtualized Chat, 1-Tap Swarm Access & Upgraded Chat Visuals (`server/`, `android/`, `mobile-web/`):**
  - Added mtime+size-keyed in-memory `transcriptCache` and cursor pagination (`?maxEvents=40&before=<index>` returning `totalEvents`, `oldestIndex`, `hasMore`) to `GET /api/v1/sessions/:id` so long conversations open in `<15ms` and page upward seamlessly.
  - Switched native Android chat to a bottom-anchored virtualized `LazyColumn(reverseLayout = true)` with stable unique keys, `contentType`, and automatic upward infinite scroll; upgraded the PWA transcript with bottom-anchored session open, DOM windowing (`content-visibility: auto` + virtualized spacer window for long threads), and scroll-anchored upward pagination.
  - Added a 1-tap **Pinned Live Swarm Banner** directly beneath the chat top bar plus a 1-tap top-bar Swarm shortcut whenever a session has an attached Swarm (no overflow menu required).
  - Upgraded chat Markdown & emphasis across both Android and PWA: zero-dependency syntax highlighting in fenced code blocks, scrollable GFM tables, accent-bordered blockquotes, tinted inline `code` badges, interactive bordered tool/thinking pill chips with status dots & tool-name previews, asymmetric user bubbles, and assistant model/timestamp/Copy footers.
  - Regenerated all repository screenshots (`docs/screenshots/01`–`06`) using 100% air-gapped synthetic demo data.

### Fixed
- **QR Re-Scan Deadlock After Failed Pairing Attempt (`android/`, `mobile-web/`):**
  - Replaced the fragile `LaunchedEffect(isPairing)` boolean unlock in `QrPairScreen.kt` (which could stay permanently locked on same-frame pairing failures or hang up to 35s on unreachable LAN IPs) with a thread-safe `QrRescanGate` driven by monotonic `pairingAttemptId`, cancellable fail-fast pairing (`6s` connect / `10s` call timeout + instant OkHttp `call.cancel()`), immediate acceptance of any new QR code, 4s same-QR spam cooldown, 1-tap `Cancel` / `Rescan` actions, and clean CameraX `unbindAll()` on tab switch/dispose.
  - Hardened the PWA camera QR flow (`mobile-web/app.js`, `index.html`, `sw.js`) with a 10s `AbortController` timeout, defensive stream cleanup before re-opening the scanner, a 1-tap **Scan Another QR** retry button, and stale `#pair=` URL hash cleanup.
- **macOS APFS Floating-Point `mtimeMs` Crash in Native Android Client:** Node.js `fs.statSync().mtimeMs` returns sub-millisecond floating-point numbers on APFS (for example `1795998623021.0103`), which caused strict Kotlin `kotlinx.serialization` `Long` deserialization to fail at `$.swarm.mtimeMs` when opening swarm-backed sessions, swarms, or overview payloads.
  - Truncated all emitted `mtimeMs` and integer counter fields (`stepIndex`, `inputTokens`, `outputTokens`, `seq`, `lastReadSeq`) with `Math.trunc(...)` in `server/antigravity-client.mjs` and normalized `plan.json` `tasks` / `threads` shapes.
  - Added `FlexibleLongSerializer` in `android/.../data/Models.kt` so the native Android app cleanly decodes integer, floating-point, or string epoch timestamps (`Swarm.mtimeMs`, `HealthResponse.uptimeSec`, `Overview.uptimeSec`) even when talking to `v1.0.0` bridges.
  - Added regression tests in both `tests/bridge-api.test.mjs` (sub-millisecond `fs.utimesSync` verification) and `android/.../ModelsSerializationTest.kt`.

## [1.0.0] - 2026-11-29

### Added
- **Zero-Dependency Local Bridge (`server/`):**
  - Pure ISO/IEC 18004 QR Code encoder (`server/qr-svg.mjs`) supporting Byte mode, Error Correction Level M, Versions 1–10, GF(256) Reed-Solomon error correction, optimal mask scoring, SVG and terminal ASCII rendering.
  - Cryptographically secure QR pairing & Bearer auth (`server/auth-pairing.mjs`) with 8-character Crockford Base32 single-use codes (5-minute TTL), per-IP rate limiting (8 attempts / 5 min), personal companion cap (`MAX_PAIRED_DEVICES = 3`, max `5`), constant-time verification, server fingerprint (`fp`), and SHA-256 hashed-only token persistence (`0o600`).
  - Live Google Antigravity integration (`server/antigravity-client.mjs`) strictly using documented `ConversationService`, `GetAllPlugins`, and `RefreshMcpServers` Connect RPCs plus read-only inspection of user-owned `~/.gemini/antigravity/brain/` transcripts, `.system_generated/swarm/` boards/rosters, and MCP config/schema files.
  - Loopback-first HTTP + real-time SSE bridge (`server/bridge-http.mjs`) serving `/api/v1/*`, `/api/v1/stream`, loopback-guarded `/api/v1/internal/notify` (`x-agm-internal-secret`), `X-Confirm-Delete: true` session delete protection, per-device prompt rate limiting (20 req / 10m), 3s SWR read cache with mutation invalidation (`<15ms` warm), native `node:zlib` Gzip compression + weak `ETag`/`304`, and opt-in LAN / Cloudflare Quick Tunnel (`server/tunnel.mjs`) auto-management.
- **Antigravity Plugin, MCP Server & Side Pane App (`server/mcp-server.mjs`, `ui-src/`, `ui/hub.html`, `hooks/`):**
  - Stdio MCP server exposing `agm_open_mobile_hub` (`aux_pane` + `global` entrypoints), `agm_pair_device`, `agm_bridge_status`, `agm_list_devices`, `agm_revoke_device`, `agm_notify_phone`, plus app-only `agm_app_snapshot` and `agm_app_action`.
  - CSP-strict single-file MCP App (`ui/hub.html`) with live SVG QR code, 5-minute countdown timer, LAN vs. Cloudflare Tunnel toggle, paired device revocation, and test notifications.
  - Fail-soft `SessionStart` and `Stop` lifecycle hooks pushing instant turn-completion alerts over loopback to connected Android clients.
- **Instant Android PWA (`mobile-web/`):**
  - Zero-build, zero-tracker ES2022 Progressive Web App with auto-pairing from `#pair=...` URL fragments, native Chrome `BarcodeDetector` QR scanner, manual pairing, live SSE telemetry, `agm_cache_v1` warm-start hydration, fingerprint DOM diffing, `ETag`/`304`, `content-visibility: auto`, Service Worker (`agm-pwa-v2`) precaching, Dark & Daylight themes, and 5 bottom-nav views (Sessions, Swarms, Projects & Agents, Control, Alerts).
- **Native Android Companion App (`android/`):**
  - 100% OSI-clean Kotlin 2.0 + Jetpack Compose + Material 3 Dynamic Color Android app (`io.github.yunusemrejs.antigravitymobile`) with CameraX + Apache-2.0 ZXing Core QR scanning (AOSP/GrapheneOS/F-Droid compatible), `agmobile://` deep linking, `EncryptedSharedPreferences`, `WarmStartCache`, parallel `Dispatchers.IO` boot fan-out, `@Immutable` Compose models, OkHttp REST + SSE + Gzip + `ETag`/`304` client, `NotificationChannel` alerts, and release/debug `network_security_config.xml`.
- **Universal Multi-Harness CLI, 1-Line Installer & Agent Skills (`bin/cli.mjs`, `scripts/install.sh`, `skills/`, `agents/`):**
  - Zero-dependency `npx -y antigravity-mobile` CLI and 1-line `curl | bash` remote installer supporting `install`, `uninstall`, `detect`, `doctor`, `pair`, `start`, `status`, `devices`, and `revoke` across 9 AI coding harnesses (Antigravity, Claude Code, OpenAI Codex, OpenCode, Cursor, Windsurf, Gemini CLI, GitHub Copilot, and `.agents/`).
  - Bundled skills (`antigravity-mobile`, `remote-pair`, `mobile-ops`) and diagnostic agent (`mobile-bridge-doctor`).
- **CI/CD, Legal Compliance, Visual Showcase & GEO/SEO Assets:**
  - GitHub Actions workflows for Node 20/22 CI (`ci.yml`), npm OIDC provenance release (`release.yml`), and automated Android APK builds (`android-apk.yml`).
  - Bespoke 1280×640 vector social preview (`docs/assets/social-preview.svg`), 5 live Android mobile UI screenshots (`docs/screenshots/`), complete protocol, multi-harness setup, Android setup, security & privacy threat model, `THIRD_PARTY_NOTICES.md`, non-affiliation trademark disclaimers, `llms.txt`, `llms-full.txt`, and `CITATION.cff`.
