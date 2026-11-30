# Antigravity Mobile (Plugin Rules)

Route mobile remote-control, QR pairing, bridge diagnostics, and phone push-alert requests to the matching skill and MCP tools (`antigravity-mobile_mobile`):

- **Pair Android phone / open Antigravity Mobile side pane / QR code / LAN or Cloudflare Tunnel setup** -> load `skills/remote-pair/SKILL.md`, call `agm_open_mobile_hub` or `agm_pair_device`, and if `lsConnected` is `false`, run `antigravity-mobile link-ls` so mobile prompt sending works live.
- **Check bridge status, paired devices, revoke a phone, push phone notifications, monitor sessions/swarms remotely** -> load `skills/mobile-ops/SKILL.md` and call `agm_bridge_status`, `agm_list_devices`, `agm_revoke_device`, or `agm_notify_phone`.
- **Full overview, Antigravity CLI installation, or security architecture** -> load `skills/antigravity-mobile/SKILL.md` (and its `references/` files only when needed).
- **Bridge, tunnel, LS Connect RPC, or pairing troubleshooting** -> delegate read-only diagnostics to `mobile-bridge-doctor`.

Security invariants:
- Never print, log, or paste raw Bearer device tokens, internal bridge notify secrets, or `ANTIGRAVITY_CSRF_TOKEN` into replies, transcripts, or HTML.
- Pairing codes are single-use with a 5-minute TTL; prefer Wi-Fi LAN mode on trusted local networks and Cloudflare Quick Tunnel (`mode: "tunnel"`) only when remote 4G/5G access is explicitly needed.
- Never claim a follow-up mobile prompt was injected directly into an active conversation unless the underlying API confirms direct delivery; always report exact delivery mode truthfully.
