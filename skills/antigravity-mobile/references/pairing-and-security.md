# Pairing Protocol & Security Reference

## Pairing URI Schemas

`agm_pair_device` and the Mobile Control MCP App generate two equivalent URIs backed by the same single-use pairing code:

1. **Instant Android PWA (Web Hash URI):**
   ```text
   https://<host-or-lan-ip>:<port>/#pair=<XXXX-XXXX>&v=1&fp=<16-hex-fp>&name=<url-encoded-host>
   ```
   Using a URL fragment (`#pair=...`) prevents the pairing code from being sent in HTTP `Referer` headers or server access logs. On load, `mobile-web/app.js` immediately exchanges the code and strips the fragment via `history.replaceState`.

2. **Native Android App Deep Link:**
   ```text
   agmobile://pair?url=<encoded-base-url>&code=<XXXX-XXXX>&v=1&fp=<16-hex-fp>&name=<url-encoded-host>
   ```
   Handled by `MainActivity.kt` and validated by `PairingUriParser.kt` (rejects unsafe schemes or malformed hostnames).

## Cryptographic & Runtime Guarantees

- **Pairing Code:** 8-character Crockford Base32 (`XXXX-XXXX`), 5-minute TTL, strictly single-use, verified with `crypto.timingSafeEqual`.
- **Brute-Force Protection:** `POST /api/v1/pair/exchange` is rate-limited to **8 attempts per 5 minutes per IP** (returns HTTP `429` when exceeded).
- **Bearer Token Storage:** On successful exchange, the bridge generates a 256-bit random Bearer token, returns it once to the Android client (stored in `EncryptedSharedPreferences` on native Android or origin-scoped `localStorage` in PWA), and persists **only its SHA-256 hex digest** in `devices.json`.
- **Server Fingerprint (`fp`):** First 16 hex characters of SHA-256 of the local server secret so phones can identify which workstation they are pairing with.
- **Internal Hook Endpoint:** `POST /api/v1/internal/notify` accepts loopback requests (`127.0.0.1` / `::1`) authenticated with the local internal secret stored under `${AGM_DATA_DIR}` with `0600` permissions.
- **Destructive Action Guard:** `DELETE /api/v1/sessions/:id` requires `X-Confirm-Delete: true`.

## Connectivity Modes

| Mode | Bind Address | Best For | Requirements |
| --- | --- | --- | --- |
| `local` | `127.0.0.1` | Localhost testing, ADB reverse (`adb reverse tcp:18765 tcp:18765`) | None |
| `lan` | `0.0.0.0` | Same home/office Wi-Fi network | Phone & host on same subnet |
| `tunnel` | `127.0.0.1` + `cloudflared` | Remote 4G/5G / outside Wi-Fi | `cloudflared` CLI in PATH |
