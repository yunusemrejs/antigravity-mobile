# Contributing to Antigravity Mobile

Thank you for contributing to **Antigravity Mobile** (`yunusemrejs/antigravity-mobile`). This project keeps its runtime lean, local-first, and security-audited so developers can control Google Antigravity from Android without cloud lock-in.

## Architecture & Core Invariants

Before opening a pull request, keep these non-negotiable constraints in mind:

1. **Zero runtime npm dependencies:** `server/`, `hooks/`, `bin/`, and `mobile-web/` MUST use only built-in Node.js `>=18` ESM modules and vanilla browser ES2022. Do not add entries to `dependencies` in `package.json`.
2. **Single-file MCP App bundle:** Any edit under `ui-src/` MUST be compiled into `ui/hub.html` via `npm run build:ui` and stay CSP-strict (no external CDN requests).
3. **Antigravity plugin manifest hygiene:**
   - Keep `plugin.json` limited to Antigravity's allowed top-level fields.
   - Never put `${PLUGIN_ROOT}` in `mcp_config.json` `command` — invoke `sh` with `${PLUGIN_ROOT}/bin/agm-node` in `args`.
   - Keep `skills/antigravity-mobile/SKILL.md` strictly under **200 lines** with valid YAML frontmatter.
   - Hooks (`hooks/session-start.mjs`, `hooks/stop.mjs`) must always emit valid JSON on stdout and exit `0`, even on malformed stdin or when the bridge is offline.
4. **Security invariants:**
   - Pairing codes are single-use with a 5-minute TTL and IP rate limiting.
   - Device Bearer tokens are persisted **only** as SHA-256 hashes (never plaintext on disk or in logs).
   - Destructive session deletion (`DELETE /api/v1/sessions/:id`) requires `X-Confirm-Delete: true`.
   - Never fabricate direct message injection into an existing Antigravity session if the Language Server API does not support it; preserve honest continuation semantics.
5. **Protocol parity:** Any change to `/api/v1/...` routes or SSE payloads must update `docs/PROTOCOL.md`, `mobile-web/app.js`, `android/.../data/Models.kt`, and `tests/bridge-api.test.mjs` together.

## Local Development Setup

### Prerequisites

- **Node.js `>=18`** (Node 20 or 22 LTS recommended)
- **Antigravity IDE** (optional for unit tests, required for live Language Server smoke tests)
- **JDK 17 + Android Studio / Android SDK 35** (only needed when working on `android/`)
- **`cloudflared`** (optional, for testing 4G/5G remote tunnel pairing)

### Clone and Verify

```bash
git clone https://github.com/yunusemrejs/antigravity-mobile.git
cd antigravity-mobile

# Install devDependencies (only needed to rebuild ui/hub.html from ui-src/)
npm install

# Run full build + manifest validation + Node test suite
npm run check
```

### Common Scripts

| Command | Purpose |
| --- | --- |
| `npm run build:ui` | Compile `ui-src/hub.ts` + `ui-src/hub.html` into single-file `ui/hub.html` |
| `npm run validate` | Run `scripts/validate-plugin.mjs` across manifests, skills, hooks, Android, and docs |
| `npm test` | Execute Node.js test suite (`tests/*.test.mjs`) |
| `npm run check` | Run `build:ui`, `validate`, and `test` sequentially |
| `./scripts/install.sh` | Install runtime-only bundle to `~/.gemini/config/plugins/antigravity-mobile` |
| `node bin/cli.mjs doctor` | Inspect local harnesses, plugin health, Node version, and Antigravity LS connectivity |

### Android App Development

```bash
cd android
./gradlew testDebugUnitTest assembleDebug
```

See [docs/ANDROID_SETUP.md](./docs/ANDROID_SETUP.md) for SDK versions, signing, and ADB install steps.

## Pull Request Checklist

- [ ] `npm run check` passes cleanly with zero warnings or skipped tests.
- [ ] `node bin/cli.mjs install --target all --scope project --dry-run` succeeds.
- [ ] `npm pack --dry-run` includes only intended distribution files (no `node_modules`, no secrets, no debug artifacts).
- [ ] `skills/antigravity-mobile/SKILL.md` is `< 200` lines.
- [ ] New trust-boundary code includes at least one negative-input test (path traversal, invalid auth, malformed JSON, or replay).
- [ ] `CHANGELOG.md` and relevant docs (`README.md`, `docs/PROTOCOL.md`, `llms.txt`, `llms-full.txt`) are updated when public behavior changes.

## Commit Style

Use concise [Conventional Commits](https://www.conventionalcommits.org/):

- `feat(bridge): add workspace git dirty summary to /api/v1/projects`
- `fix(android): normalize lowercase pairing codes before exchange`
- `docs(security): document Cloudflare Quick Tunnel threat boundaries`
- `test(auth): cover 429 rate-limit window reset`

## Security Disclosures

Do **not** open a public GitHub issue for security vulnerabilities. Follow the private reporting process in [docs/SECURITY.md](./docs/SECURITY.md).

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](./LICENSE) (`Copyright (c) 2026 Yunus Emre Kara`).
