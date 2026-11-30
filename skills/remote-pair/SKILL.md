---
name: remote-pair
description: Pair an Android phone (instant PWA or native Kotlin app) with Google Antigravity via QR code over Wi-Fi LAN, Cloudflare Quick Tunnel (4G/5G), or ADB local mode. Use when the user asks to connect their phone, open the QR code, switch to remote tunnel mode, or re-pair a device.
license: MIT
metadata:
  author: Yunus Emre Kara
---

# Remote Pair (Android QR Setup)

Follow this concise runbook whenever the user wants to pair an Android phone or open the QR pairing screen.

## Steps

1. **Choose the right connectivity mode:**
   - Default to `"lan"` when the user is on the same Wi-Fi network.
   - Use `"tunnel"` when the user asks for 4G/5G, cellular, or outside-network access (starts `cloudflared` Quick Tunnel if installed).
   - Use `"local"` for `localhost` testing or `adb reverse tcp:18765 tcp:18765`.
2. **Open the interactive Side Pane Hub (preferred in Antigravity):**
   - Call `agm_open_mobile_hub({ mode })` so the user gets the live scannable SVG QR code, 5-minute countdown timer, 8-char manual code (`XXXX-XXXX`), and LAN/Tunnel switcher directly in the Side Pane.
   - **Enable live mobile prompt dispatch:** Antigravity injects `ANTIGRAVITY_LS_ADDRESS` into terminal commands rather than stdio MCP servers. If `agm_open_mobile_hub` or `agm_bridge_status` reports `lsConnected: false`, immediately run `antigravity-mobile link-ls` (which registers the LS connection strictly in RAM on loopback so mobile prompts execute live via `ConversationService` without writing any token to disk).
3. **Or return a direct pairing payload in chat:**
   - Call `agm_pair_device({ mode })` and share:
     - The manual 8-char code (`XXXX-XXXX`) and expiry time.
     - The instant Android PWA URL (`https://.../#pair=...`) and native app deep link (`agmobile://pair?...`).
     - If `mode: "tunnel"` fails because `cloudflared` is missing, tell the user to install `cloudflared` (`brew install cloudflared`) or fall back to `"lan"`.
4. **Verify pairing completed:**
   - When the user says they scanned it, call `agm_bridge_status({})` or `agm_list_devices({})` to confirm the new device appears and SSE client count increments.

## Guardrails

- Never print raw Bearer tokens or internal secrets.
- Remind the user that each QR code is single-use and expires after 5 minutes; regenerate a fresh code if expired.
