---
name: Bug report
about: Report a reproducible bug in the bridge server, Antigravity plugin, CLI, PWA, or Android app
title: "[bug]: "
labels: ["bug", "triage"]
assignees: []
---

## Summary
A concise description of the bug and what you expected to happen.

## Component
- [ ] Local Bridge Server (`server/`)
- [ ] Antigravity MCP Server / Side Pane UI (`server/mcp-server.mjs`, `ui/`)
- [ ] Universal CLI (`bin/cli.mjs`)
- [ ] Mobile PWA (`mobile-web/`)
- [ ] Native Android App (`android/`)
- [ ] Hooks (`hooks/`)
- [ ] Packaging / Docs

## Environment
- OS & architecture: (e.g. macOS 15 arm64, Ubuntu 24.04 x64, Windows 11 WSL2)
- Node.js version: (`node -v`)
- Antigravity / Harness version:
- Android OS & device (if mobile):
- Connection mode: (`LAN Wi-Fi` / `Cloudflare Quick Tunnel` / `Tailscale` / `Localhost`)
- Package version: (`npx antigravity-mobile --version` or commit SHA)

## Steps to Reproduce
1. Run `...`
2. Scan QR / open `...`
3. Observe `...`

## Diagnostics
Paste the sanitized output of `npx antigravity-mobile doctor` (redact any private hostnames or tunnel URLs):

```text
# paste doctor output here
```

## Logs / Screenshots
Attach console logs, HTTP status codes, or screenshots. **Never include Bearer tokens, `ANTIGRAVITY_CSRF_TOKEN`, or active pairing codes.**
