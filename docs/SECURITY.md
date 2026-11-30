# Security Architecture, Privacy & Threat Model

**Antigravity Mobile** (`yunusemrejs/antigravity-mobile`) is a 100% local-first open-source remote controller. There is **no SaaS account**, **no author-operated cloud relay**, **no analytics**, and **no external telemetry**.

> **Trademark & Non-Affiliation Disclaimer:** Independent, unofficial open-source community tool (`MIT License`). Not affiliated with, endorsed by, or sponsored by Google LLC, Anthropic PBC, OpenAI, Cloudflare Inc., or any other trademark holder. "Antigravity", "Android", "Claude", "Codex", and "Cloudflare" are trademarks of their respective owners, used solely for nominative compatibility.

---

## 1. Data Sovereignty & Privacy Posture (GDPR / KVKK Friendly)

- **Zero Telemetry & Zero Author Servers:** Your Antigravity conversations, prompts, transcripts, swarm boards, workspace paths, and paired device records **never** touch any server operated by the author (`Yunus Emre Kara`).
- **Local-First Loopback Default:** The bridge server defaults to binding strictly on loopback (`127.0.0.1`). Exposing the bridge on your private Wi-Fi LAN (`0.0.0.0`) or via Cloudflare Quick Tunnel (`cloudflared`) requires explicit user opt-in.
- **Opt-In Tunnel Transparency:** `cloudflared` is not bundled with this package. If you explicitly opt in to `--tunnel` / `mode: "tunnel"`, encrypted transport traffic transits Cloudflare's Quick Tunnel infrastructure and is governed by **Cloudflare's own Terms of Service and Privacy Policy**. For zero third-party transport exposure over 4G/5G, use **Tailscale / WireGuard** instead.
- **Zero Trackers or External CDNs:** Both `ui/hub.html` (MCP App Side Pane) and `mobile-web/` (Android PWA) are 100% self-contained with zero external scripts, fonts, cookies, or tracking pixels.
- **Warranty Disclaimer:** Per the [MIT License](../LICENSE), this software is provided **"AS IS"**, without warranty of any kind.

---

## 2. Antigravity Terms of Service & Acceptable Use

- **Personal Single-User Companion Only:** This bridge is strictly intended for accessing **your own local Antigravity instance** from **your own personal Android phone(s)**. Do **not** share pairing URLs or Bearer tokens with others, and do **not** operate the bridge as a multi-user gateway, scraping backend, or proxy/reseller service.
- **Officially Documented Interfaces Only:** `server/antigravity-client.mjs` communicates strictly through officially documented Antigravity interfaces (`ConversationService`, `GetAllPlugins`, `RefreshMcpServers`, SEP-1865 MCP Apps, `hooks.json`) and read-only inspection of the user's own `~/.gemini/` workspace data (`~/.gemini/antigravity/brain/`, `~/.gemini/config/mcp_config.json`, plugin `mcp_config.json`, `~/.gemini/antigravity/mcp/`). It never calls undocumented/restricted administrative RPCs and never mutates Antigravity's global config files.
- **Native Guardrails Fully Preserved:** 100% of Antigravity's native sandbox, filesystem, network, and command-approval guardrails remain strictly enforced.
- **Enforced Anti-Abuse Limits:**
  - Hard personal device cap: **`MAX_PAIRED_DEVICES = 3`** by default (hard upper cap `5` for a user's own devices).
  - Prompt & session creation rate limit: **20 requests per 10 minutes per paired device** (`429 Too Many Requests` when exceeded).
  - Zero raw LLM API proxy endpoints, zero OAuth/cookie/credential reading, and zero approval bypasses.

---

## 3. Security Invariants

| Control | Mechanism | Implementation Guarantee |
| --- | --- | --- |
| **Loopback-First Bind** | Default bind host `127.0.0.1` | LAN (`0.0.0.0`) and Cloudflare Quick Tunnel (`--tunnel`) are explicit user opt-ins |
| **Personal Companion Caps** | `MAX_PAIRED_DEVICES = 3` (max `5`) + 20 prompt/session creates per 10m per device | Prevents multi-user proxy or headless batch-scraping misuse |
| **QR Pairing Codes** | 8-char Crockford Base32 (`XXXX-XXXX`, 40 bits entropy), 5-minute TTL, single-use | Consumed immediately on first valid exchange; expired or replayed codes fail with HTTP `401` |
| **Brute-Force Defense** | Per-IP rate limiting on `POST /api/v1/pair/exchange` | Maximum **8 attempts per 5 minutes per IP**; excess requests receive HTTP `429` |
| **Constant-Time Verification** | `crypto.timingSafeEqual` for pairing codes, Bearer token digests, and internal secrets | Prevents timing side-channel leakage during code and token verification |
| **Zero Plaintext Tokens on Disk** | 256-bit cryptographically random `agm_` Bearer tokens stored as SHA-256 hashes (`0o600`) | Raw Bearer tokens are returned **once** at pairing exchange and never persisted to `devices.json` or `debug.log` |
| **Fragment-Only Web Pairing** | Web QR links place `#pair=<code>&v=1&fp=<fp>&name=<host>` in the URL fragment | URL fragments (`#...`) are never transmitted in HTTP `GET` request lines or `Referer` headers; the PWA strips `location.hash` immediately via `history.replaceState` |
| **Server Fingerprint (`fp`)** | 16-hex SHA-256 fingerprint derived from `serverSecret` in `server-config.json` | Included in QR payloads so clients can bind to a specific local workstation identity |
| **Destructive Action Guard** | `DELETE /api/v1/sessions/:id` requires `X-Confirm-Delete: true` | Missing header is rejected (`400`) to prevent accidental or CSRF-driven deletion |
| **Antigravity CSRF Isolation** | `ANTIGRAVITY_CSRF_TOKEN` stays strictly server-side on `127.0.0.1` | Used solely by `server/antigravity-client.mjs` for local Language Server RPCs; never exposed in REST responses, SSE events, QR payloads, or mobile clients |
| **Internal Hook Isolation** | `POST /api/v1/internal/notify` restricted to loopback (`127.0.0.1` / `::1`) + `x-agm-internal-secret` | Prevents remote LAN or tunnel callers from spoofing notifications |
| **Path & ID Containment** | Raw-path traversal guard (`403` before URL normalization) + `assertSafeId` + `assertInsideDir` (`realpathSync` symlink checks) | Rejects `..`, null bytes, and symlink escapes (`GET /../../etc/passwd` -> `403`) |
| **Read-Only Swarm Board Integrity** | `.system_generated/swarm/{swarm.json,members.json,plan.json,board.jsonl}` read-only | `POST /api/v1/swarms/:id/message` never mutates Antigravity's internal swarm files; relays cleanly via local outbox + linked conversation |
| **Android On-Device Storage** | `EncryptedSharedPreferences` (`AES256_GCM`, cloud/device backups excluded) | Bearer tokens and bridge credentials are encrypted at rest in Android Keystore-backed storage |
| **Android Cleartext Scoping** | Release `network_security_config.xml` + Kotlin URL validator (`PairingUriParser` & `BridgeApiClient`) | Enforces HTTPS for all public hosts (`*.trycloudflare.com`, custom domains); allows `http://` only for loopback, RFC1918 LAN subnets, and local mDNS (`.local`, `.lan`, `.home.arpa`) |
| **XSS, CORS & Header Hardening** | Strict HTML escaping (`esc()`) in PWA, 128 KiB JSON body cap (`413`), non-wildcard CORS, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(self), microphone=(), geolocation=()` | Untrusted session/swarm content is never injected raw into DOM `innerHTML`; cross-origin access is restricted to explicit loopback, LAN, or active tunnel origins |

---

## 4. Threat Model & Mitigations

### T1: Shoulder-Surfing or Intercepting a QR Code
- **Risk:** Someone photographs the Antigravity Side Pane QR code or intercepts a shared pairing URL.
- **Mitigation:** Every QR code expires in **5 minutes** and is **single-use**. As soon as your phone completes `POST /api/v1/pair/exchange`, the code is invalidated permanently. You can inspect active devices at any time in the Antigravity Side Pane (`Mobile Control`), via `agm_list_devices`, or via `npx antigravity-mobile devices`, and revoke any device in one click (invalidating its Bearer token immediately).

### T2: Network Exposure (Loopback vs. LAN vs. Tunnel)
- **Localhost (`127.0.0.1`, Default):** Safest mode; reachable only locally or via `adb reverse tcp:18765 tcp:18765` USB forwarding.
- **Local Wi-Fi LAN (`--lan`, Opt-in):** Binds to `0.0.0.0` for trusted home/office Wi-Fi subnets with zero external internet egress. Avoid `--lan` on untrusted public Wi-Fi hotspots.
- **Cloudflare Quick Tunnel (`--tunnel`, Opt-in):** Keeps the local bridge bound to `127.0.0.1` while `cloudflared` establishes an outbound TLS-encrypted `https://*.trycloudflare.com` tunnel. Every API call still requires a 256-bit Bearer token (or active 5-min single-use pairing code), and shutting down the bridge terminates the `cloudflared` subprocess cleanly with zero zombie tunnels.
- **Tailscale / WireGuard:** Recommended for permanent zero-trust remote access across 4G/5G without ephemeral public tunnel URLs.

### T3: Compromise of a Paired Phone
- **Risk:** A paired Android phone is lost or stolen.
- **Mitigation:**
  1. Revoke the device immediately from Antigravity Side Pane (**Revoke**), via MCP tool `agm_revoke_device`, or via CLI `npx antigravity-mobile revoke <device-id>`.
  2. Subsequent REST calls and SSE reconnects from that device receive HTTP `401 Unauthorized`.
  3. On the native Android app (`io.github.yunusemrejs.antigravitymobile`), tokens live inside Keystore-backed `EncryptedSharedPreferences` with backups disabled.

### T4: Accidental Session Destruction or Prompt Spoofing
- **Risk:** A stray tap or malformed request attempts to delete sessions or misrepresent prompt injection.
- **Mitigation:**
  - `DELETE /api/v1/sessions/:id` requires `X-Confirm-Delete: true` plus explicit UI confirmation dialogs on both PWA and Android native app.
  - `POST /api/v1/sessions/:id/prompt` never fabricates unsupported injection into an existing Antigravity conversation; it honestly reports the real delivery `mode` (e.g. linked continuation conversation tagged `["mobile", "continue:<id>"]` or local `outbox.ndjson` queue).

### T5: Secret Leakage in Logs or State Files
- **Risk:** Debug logs or JSON state files accidentally retain Bearer tokens, pairing codes, or `ANTIGRAVITY_CSRF_TOKEN`.
- **Mitigation:**
  - `server/store.mjs` (`redactSecrets`) strips `Bearer ...`, `agm_` device tokens, secret API key prefixes, query/fragment `?token=`/`#pair=`, `x-antigravity-csrf-token`, `x-codeium-csrf-token`, and `x-agm-internal-secret` before writing `debug.log`.
  - `devices.json` persists only SHA-256 token hashes—never plaintext Bearer tokens.
  - Automated tests (`tests/qr-and-auth.test.mjs`) verify raw tokens never appear in `devices.json` or `debug.log`.

---

## 5. Local Data Directory & File Permissions

Runtime state defaults to `~/.antigravity-mobile` (or `${AGM_DATA_DIR}` / `${PLUGIN_DATA}` when launched by Antigravity), created with `0o700` directory permissions and `0o600` file permissions via atomic temp-file renames:

- `server-config.json` — local `serverSecret` (for fingerprint `fp`), `internalNotifySecret` (for loopback `x-agm-internal-secret`), and host label
- `bridge-runtime.json` — non-secret runtime port/host metadata written while the bridge is running for local hook & CLI discovery
- `pairings.json` — short-lived hashed pairing sessions (5-minute TTL, single-use)
- `devices.json` — SHA-256 hashed paired device registry
- `alerts.ndjson` — bounded local notification log
- `outbox.ndjson` — bounded offline/continuation prompt & swarm relay record
- `debug.log` — bounded secret-redacted diagnostic log

---

## 6. Reporting a Vulnerability

If you discover a security vulnerability in **Antigravity Mobile**:

1. **Do not** open a public GitHub issue or pull request.
2. Use **GitHub Private Vulnerability Reporting** (`Security -> Advisories -> Report a vulnerability`) on `https://github.com/yunusemrejs/antigravity-mobile`.
3. Include reproduction steps, affected component (`server/`, `mobile-web/`, `android/`, `hooks/`, `bin/`), and impact assessment.

Maintainer: **Yunus Emre Kara** (`yunusemrejs/antigravity-mobile`). Security reports are acknowledged within 72 hours.
