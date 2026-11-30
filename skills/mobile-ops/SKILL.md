---
name: mobile-ops
description: Manage paired Android devices, check Antigravity Mobile bridge health, push real-time notifications to your phone, and revoke access. Use when checking bridge status, listing/revoking devices, sending phone alerts, or troubleshooting remote mobile control.
license: MIT
metadata:
  author: Yunus Emre Kara
---

# Mobile Ops (Bridge, Devices & Phone Alerts)

Use these MCP tools (`antigravity-mobile_mobile`) to operate a live Antigravity Mobile bridge.

## Operations

- **Inspect live status:** Call `agm_bridge_status({})` to report:
  - Bridge state (`running`/`stopped`), active port, LAN URL, and Cloudflare Tunnel URL (if active).
  - Antigravity Language Server connectivity (`connected` vs local brain fallback).
  - Paired device count and active real-time SSE mobile clients.
- **List paired devices:** Call `agm_list_devices({})` and summarize device ID, name, platform (`android-pwa` / `android-native`), paired timestamp, and last-seen time.
- **Revoke a phone:** Confirm the target `device_id`, call `agm_revoke_device({ device_id })`, and verify the device no longer appears in `agm_list_devices({})`.
- **Push a notification to the phone:** Call `agm_notify_phone({ title, body, severity, conversation_id })` where `severity` is `"info"`, `"success"`, `"warning"`, or `"error"`. Ideal for notifying the user when long builds, tests, or swarms complete or need input.
- **Deep diagnostics:** If the bridge is unreachable, the tunnel dropped, or LS RPCs fail, delegate a read-only check to subagent `mobile-bridge-doctor` or run `npx antigravity-mobile doctor`.

## Guardrails

- Never disclose internal bridge notify secrets, CSRF tokens, or raw Bearer tokens.
- Keep pushed notification bodies crisp (< 240 chars) and actionable so they read cleanly on an Android lock screen.
