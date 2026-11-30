# Release, Distribution & GEO/SEO Launch Checklist

Maintainer playbook for publishing **Antigravity Mobile** (`yunusemrejs/antigravity-mobile`) across GitHub, npm, `skills.sh`, Antigravity directories, and Android Releases.

---

## 1. GitHub Repository Metadata

### Repository Description (154 characters — under 160-char limit)

```text
Control Google Antigravity IDE from Android via QR pairing: live sessions, prompts, swarms, subagents, projects, plugins & MCP servers (PWA + Kotlin app).
```

### Website / Homepage URL

```text
https://github.com/yunusemrejs/antigravity-mobile#readme
```

### Exact 20 GitHub Topics

Apply all 20 topics in **Repository Settings -> About -> Topics**:

1. `antigravity`
2. `google-antigravity`
3. `antigravity-plugin`
4. `mcp-app`
5. `model-context-protocol`
6. `android`
7. `kotlin`
8. `jetpack-compose`
9. `pwa`
10. `qr-code`
11. `remote-control`
12. `ai-coding-agent`
13. `agent-swarm`
14. `claude-code`
15. `codex`
16. `cursor`
17. `developer-tools`
18. `cloudflare-tunnel`
19. `local-first`
20. `agent-skills`

---

## 2. Social Preview Image (`1280x640`)

A bespoke, zero-external-asset 1280×640 vector banner is committed at [`docs/assets/social-preview.svg`](./assets/social-preview.svg). Export it to PNG at `1280x640` (e.g. via `rsvg-convert -w 1280 -h 640 docs/assets/social-preview.svg -o social-preview.png` or Chrome/Playwright screenshot) and upload under **Repository Settings -> General -> Social preview**:

- **Canvas:** `1280 x 640 px` PNG (sRGB), safe margin `64 px` on all edges.
- **Background:** Deep obsidian `#090B10` -> `#111524` with subtle radial indigo/copper/emerald telemetry glows and faint 32px technical grid.
- **Left Editorial Column:** `OPEN SOURCE · MIT · ZERO RUNTIME DEPS · SSE` status pill, bold `Antigravity Mobile` title with copper-to-indigo accent, 2-line subtitle, `$ npx -y antigravity-mobile install` terminal bar, 3 capability pills (`Instant PWA + Kotlin APK`, `LAN & 4G/5G Tunnel`, `9 Coding Harnesses`), and `github.com/yunusemrejs/antigravity-mobile · Yunus Emre Kara · MIT 2026` footer.
- **Right Dual-Device Showcase:** Overlapping Antigravity IDE `Mobile Control` QR Side Pane card (`LS READY`, `PAIR · 04:58 TTL`, crisp vector QR, `K7M2-9P4Q`) connected to an Android Mission Control phone frame showing Live SSE, 3-second "Right Now" Pulse, active Swarm worker chips, collapsible tool pill, and 1-tap Quick Prompt chips.

---

## 3. Pre-Release Technical Gate

Run every gate from a clean working tree on `main`:

```bash
# 1. Rebuild MCP App bundle, validate manifests/skills/docs, run full Node test suite
npm run check

# 2. Verify SKILL.md stays strictly below 200 lines
wc -l skills/antigravity-mobile/SKILL.md

# 3. Verify universal installer dry-run across all 9 harnesses
node bin/cli.mjs install --target all --scope project --dry-run

# 4. Inspect npm tarball contents (confirm zero node_modules and no secrets)
npm pack --dry-run

# 5. Live plugin install & Antigravity Language Server check
./scripts/install.sh
node bin/cli.mjs doctor
```

Check version alignment & legal hygiene before tagging:
- `package.json` (`version`, `files` includes `THIRD_PARTY_NOTICES.md`, `dependencies: {}`)
- `plugin.json` (`version`)
- `.claude-plugin/marketplace.json` (`version` / plugin version)
- `android/app/build.gradle.kts` (`applicationId = "io.github.yunusemrejs.antigravitymobile"`, `versionName`, `versionCode`, 100% OSI-clean Apache-2.0 ZXing Core — zero proprietary barcode SDKs)
- `LICENSE` (MIT + `Copyright (c) 2026 Yunus Emre Kara`) & `THIRD_PARTY_NOTICES.md`
- `README.md` trademark & non-affiliation disclaimer intact (top + bottom)
- `CITATION.cff` (`version` & `date-released`)
- `CHANGELOG.md` (release heading & date)

---

## 4. npm Provenance & Automated GitHub Release

1. **Configure npm Trusted Publishing (OIDC):**
   - On `npmjs.com` -> Package `antigravity-mobile` -> **Settings -> Publishing access -> Trusted Publisher (GitHub Actions)**.
   - Bind repository `yunusemrejs/antigravity-mobile`, workflow `.github/workflows/release.yml`, and leave environment blank (or match if using a protected environment).
   - No long-lived `NPM_TOKEN` secret is required when OIDC Trusted Publishing is enabled (`id-token: write` is already configured in `release.yml`). If publishing the initial `v1.0.0` package before Trusted Publishing can be bound on npmjs.com, either publish `1.0.0` once locally (`npm publish --access public`) or configure a temporary granular `NODE_AUTH_TOKEN` secret and switch to pure OIDC immediately afterward.
2. **Tag and push:**
   ```bash
   git tag -a v1.0.0 -m "Release v1.0.0: Antigravity Mobile"
   git push origin main --tags
   ```
3. **Verify workflows:**
   - `.github/workflows/ci.yml` passes on Node 20 and Node 22.
   - `.github/workflows/release.yml` publishes `antigravity-mobile@1.0.0` with npm provenance attestation and creates GitHub Release `v1.0.0`.
   - `.github/workflows/android-apk.yml` runs `testDebugUnitTest` + `assembleDebug` and attaches the built APK + `SHA256SUMS.txt` to the `v1.0.0` GitHub Release.

---

## 5. Multi-Channel Ecosystem Launch

| Channel | Command / Submission Target | Verification |
| --- | --- | --- |
| **npm Registry** | `npx antigravity-mobile@latest --help` | Provenance badge visible on `npmjs.com/package/antigravity-mobile` |
| **skills.sh** | `npx skills add yunusemrejs/antigravity-mobile` | Verify skill card lists `antigravity-mobile`, `remote-pair`, `mobile-ops` |
| **Antigravity Skills Directory** | Submit `https://github.com/yunusemrejs/antigravity-mobile` to `antigravityskills.com` | Confirm `skills/antigravity-mobile/SKILL.md` renders clean frontmatter |
| **Antigravity Plugin** | `agy plugin install https://github.com/yunusemrejs/antigravity-mobile` | Side pane opens `Mobile Control` with live QR code |
| **Claude Code Marketplace** | `/plugin marketplace add yunusemrejs/antigravity-mobile` | `.claude-plugin/marketplace.json` resolves cleanly |
| **GitHub Releases (Android APK)** | Download `antigravity-mobile-v1.0.0-debug.apk` from Releases | Verify `sha256sum -c SHA256SUMS.txt` and test QR scan on Android device |

---

## 6. GEO / AI Search Discovery Verification

After `main` is pushed publicly, confirm raw endpoints return HTTP `200`:

- `https://raw.githubusercontent.com/yunusemrejs/antigravity-mobile/main/README.md`
- `https://raw.githubusercontent.com/yunusemrejs/antigravity-mobile/main/llms.txt`
- `https://raw.githubusercontent.com/yunusemrejs/antigravity-mobile/main/llms-full.txt`
- `https://raw.githubusercontent.com/yunusemrejs/antigravity-mobile/main/CITATION.cff`
- `https://raw.githubusercontent.com/yunusemrejs/antigravity-mobile/main/docs/PROTOCOL.md`

Confirm `README.md` retains:
- Answer-first TL;DR within the top 150 words
- 4 structured comparison tables (Feature Parity, 9 Harnesses, Connectivity/Security, PWA vs Native Android)
- 8 concise FAQ answers targeting high-intent developer queries
- Exact canonical GitHub URL (`https://github.com/yunusemrejs/antigravity-mobile`) and author attribution (`Yunus Emre Kara`, MIT 2026)
