# Changelog

All notable changes to **Antigravity Mobile** (`yunusemrejs/antigravity-mobile`) are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.1] - 2026-11-30

### Fixed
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
