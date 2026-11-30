# Antigravity Mobile Bridge Protocol (`v1`)

> Canonical wire specification for the local **Antigravity Mobile** HTTP + SSE Bridge Server (`server/bridge-http.mjs`), shared by the Antigravity MCP App side pane, the zero-install Android PWA (`mobile-web/`), and the native Kotlin/Compose Android app (`android/`).

## 1. Base URLs & Transport

| Mode | Bind Address | Example Base URL | Scope |
|---|---|---|---|
| **Localhost** (default) | `127.0.0.1:18765` | `http://127.0.0.1:18765` | Local testing & Cloudflare Tunnel origin |
| **Wi-Fi LAN** (`--lan`) | `0.0.0.0:18765` | `http://192.168.1.42:18765` | Same-network Android phone (RFC1918) |
| **Cloudflare Quick Tunnel** (`--tunnel`) | `127.0.0.1:18765` | `https://<slug>.trycloudflare.com` | 4G/5G anywhere over HTTPS |

Default port is `18765` (overridable via `AGM_PORT` or `--port=<n>`).

---

## 2. QR Pairing URI Schemas

Pairing codes use **8-character Crockford Base32** (`XXXX-XXXX`, 40 bits entropy, excluding ambiguous `I/L/O/U`), **5-minute TTL**, and **single-use** consumption.

### 2.1 HTTPS / PWA Hash URI (encoded in primary QR)

```text
https://<host>/#pair=<XXXX-XXXX>&v=1&fp=<16-hex-sha256>&name=<url-encoded-hostname>
```

> Using the URL fragment (`#pair=...`) prevents the pairing code from appearing in HTTP request paths, proxy access logs, or `Referer` headers. The PWA immediately clears `location.hash` via `history.replaceState` after reading it.

### 2.2 Native Android Deep-Link URI

```text
agmobile://pair?url=<url-encoded-base-url>&code=<XXXX-XXXX>&v=1&fp=<16-hex-sha256>&name=<url-encoded-hostname>
```

| Field | Format | Description |
|---|---|---|
| `pair` / `code` | `XXXX-XXXX` | 8-char Crockford Base32 single-use code (normalized uppercase; `I`/`L`→`1`, `O`→`0`) |
| `v` | `1` | Protocol version |
| `fp` | 16 lowercase hex chars | First 16 hex chars of `SHA-256(serverSecret)` for host identity pinning |
| `name` | URL-encoded string (`<=32` chars) | Human-readable desktop hostname |
| `url` (`agmobile://` only) | URL-encoded HTTP(S) origin | Bridge base URL (`https://...` or RFC1918 `http://...`) |

---

## 3. Authentication & Security Headers

### 3.1 Device Bearer Tokens
- Exchanging a valid pairing code (`POST /api/v1/pair/exchange`) returns a **256-bit random Bearer token** (`agm_<base64url>`).
- **Zero plaintext storage on disk:** `devices.json` (`0o600`) stores ONLY `SHA-256(token)`.
- Verification uses constant-time comparison (`crypto.timingSafeEqual`) across all device records.
- Every protected endpoint requires:
  ```http
  Authorization: Bearer agm_<token>
  ```
- **SSE exception:** `GET /api/v1/stream` also accepts `?token=agm_<token>` because browser `EventSource` cannot send custom headers.
- Revoking a device (`DELETE /api/v1/devices/:id`) immediately invalidates its token and closes all active SSE streams for that `deviceId`.

### 3.2 Rate Limiting, Personal Companion Guardrails & Protections
- **Personal single-user companion cap:** max **3 active paired devices** by default (`MAX_PAIRED_DEVICES = 3`, configurable via `AGM_MAX_DEVICES` up to a hard cap of `5`; returns `403` with `code: "DEVICE_LIMIT_REACHED"` when full so the bridge cannot be operated as a multi-user gateway).
- `POST /api/v1/pair/exchange`: max **8 attempts per 5 minutes per IP** (`429 Too Many Requests` + `Retry-After`).
- **Prompt / session creation rate limit:** max **20 requests per 10 minutes per paired device** across `POST /api/v1/sessions`, `POST /api/v1/sessions/:id/prompt`, and `POST /api/v1/swarms/:id/message` (`429 Too Many Requests` + `Retry-After`).
- **Documented interfaces only:** uses ONLY Antigravity's documented loopback RPCs (`ConversationService`, `GetAllPlugins`, `RefreshMcpServers`) and read-only user-owned `~/.gemini/` files. Exposes zero raw LLM completion proxy routes and never reads OAuth/account credentials or bypasses Antigravity's sandbox/approval guardrails.
- `DELETE /api/v1/sessions/:id`: requires header **`X-Confirm-Delete: true`** (returns `400` otherwise).
- `POST /api/v1/internal/notify`: **loopback socket ONLY** (`127.0.0.1` / `::1`) AND constant-time header **`x-agm-internal-secret`** (read from `${AGM_DATA_DIR:-~/.antigravity-mobile}/server-config.json` -> `internalNotifySecret`).
- JSON body cap: **128 KiB** (`413 Payload Too Large`).
- Strict path-traversal & symlink containment on static asset serving (`mobile-web/`).

### 3.3 Mandatory Security Headers, Compression & Caching (all responses)
```http
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: no-referrer
Permissions-Policy: camera=(self), microphone=(), geolocation=()
Vary: Origin, Accept-Encoding
```
- CORS reflects ONLY explicit loopback origins, the server's LAN origin, or the active `cloudflared` tunnel origin — never `*`.
- **Gzip compression:** JSON and compressible static PWA assets (`> 1024` bytes) are automatically compressed with `Content-Encoding: gzip` when `Accept-Encoding: gzip` is sent.
- **ETag / `304 Not Modified`:** Read endpoints (`/api/v1/overview`, `/api/v1/sessions`, `/api/v1/swarms`, `/api/v1/projects`, `/api/v1/agents`, `/api/v1/plugins`, `/api/v1/mcp`) and static assets return weak `ETag` headers and honor `If-None-Match` (`304 Not Modified`, zero response body).
- **Stale-While-Revalidate Cache:** The bridge maintains an in-memory 3-second TTL (15s stale window) read cache with `X-AGM-Cache: HIT | STALE | MISS` headers and immediate cache invalidation on every `POST`/`PATCH`/`DELETE` mutation.

---

## 4. REST API Endpoints

### 4.1 `GET /api/v1/health` *(Public)*
Returns bridge health without exposing sensitive state.
```json
{
  "ok": true,
  "service": "antigravity-mobile",
  "version": "1.0.0",
  "hostName": "MacBook-Pro",
  "fingerprint": "0123456789abcdef",
  "lsConfigured": true,
  "lsConnected": true,
  "tunnelActive": false,
  "uptimeSec": 42,
  "time": "2026-11-29T20:30:00.000Z"
}
```

### 4.2 `POST /api/v1/pair/exchange` *(Public, Rate-Limited)*
Request:
```json
{
  "code": "K7M2-9P4Q",
  "deviceName": "Pixel 9 Pro",
  "platform": "android-native"
}
```
Response (`200 OK`):
```json
{
  "ok": true,
  "status": 200,
  "deviceId": "dev_a1b2c3d4e5f60708",
  "token": "agm_...",
  "hostName": "MacBook-Pro",
  "fingerprint": "0123456789abcdef",
  "pairedAt": "2026-11-29T20:30:01.000Z"
}
```
Errors: `400` malformed code, `401` invalid/used/expired code, `429` rate limit exceeded.

### 4.3 `GET /api/v1/overview` *(Auth)*
Returns dashboard summary metrics and active items.
```json
{
  "hostName": "MacBook-Pro",
  "lsConnected": true,
  "lsAddressConfigured": true,
  "lsVersion": "hub-2.x",
  "uptimeSec": 120,
  "counts": {
    "sessionsTotal": 24,
    "sessionsRunning": 2,
    "swarmsTotal": 4,
    "swarmsActive": 1,
    "agentsWorking": 3,
    "projectsTotal": 5,
    "pluginsTotal": 3,
    "skillsTotal": 14,
    "mcpReady": 2,
    "mcpTotal": 2,
    "devicesPaired": 1,
    "alertsCount": 5
  },
  "activeSessions": [ /* Session[] */ ],
  "activeSwarms": [ /* SwarmSummary[] */ ],
  "updatedAt": "2026-11-29T20:30:05.000Z"
}
```

### 4.4 `GET /api/v1/sessions` *(Auth)*
Query parameters: `limit` (1–100, default 50), `includeArchived` (`true`|`false`), `project` (matches genuine `projectId`, normalized `workspacePath`, basename, `projectName`, or `workspace:<name>` tag across LS + up to 120 recent disk sessions), `projectId`, `workspace`, `tag`, `q` (search), `status` (`all`|`running`|`idle`|`pinned`|`starred`|`archived`).

Response (`200 OK`):
```json
{
  "sessions": [
    {
      "id": "b1cc71fd-31bb-4707-a1f1-93733fc3ac18",
      "title": "Build Antigravity Mobile",
      "summary": "Building mobile bridge",
      "lastMessage": "All 14 tests passed.",
      "status": "running",
      "runState": "RUN_STATE_RUNNING",
      "projectId": "0cb5029b-...",
      "projectName": "antigravity-mobile",
      "workspacePath": "/home/dev/projects/antigravity-mobile",
      "parentConversationId": null,
      "rootConversationId": "b1cc71fd-31bb-4707-a1f1-93733fc3ac18",
      "tags": ["mobile"],
      "pinned": false,
      "starred": false,
      "archived": false,
      "model": "gemini-4-neon-xhigh",
      "userTurns": 3,
      "totalErrors": 0,
      "hasSwarm": true,
      "createdAt": "2026-11-29T20:12:57.778Z",
      "updatedAt": "2026-11-29T20:23:19.600Z",
      "day": "2026-11-29",
      "source": "ls"
    }
  ],
  "total": 1,
  "source": "ls",
  "lsConnected": true
}
```
> When `ANTIGRAVITY_LS_ADDRESS` / `ANTIGRAVITY_CSRF_TOKEN` are unavailable, `GET /api/v1/sessions` gracefully falls back to read-only inspection of `~/.gemini/antigravity/brain/<id>/.system_generated/logs/transcript.jsonl` (`source: "disk"`).

### 4.5 `POST /api/v1/sessions` *(Auth)*
Creates a new Antigravity conversation via `product.v1.ConversationService/CreateConversation`.
Request:
```json
{
  "title": "Fix failing auth tests",
  "prompt": "Run npm test and fix any failing assertions.",
  "model": "flash",
  "projectId": "optional-genuine-antigravity-project-id",
  "workspacePath": "/optional/workspace/path",
  "tags": ["mobile"]
}
```
> Filesystem paths are NEVER forwarded as `projectId` to `ConversationService/CreateConversation`; when only `workspacePath` is available, the bridge tags `workspace:<name>` and prepends concise `[Workspace: <path>]` context cleanly.
Response (`201 Created`): `{ "ok": true, "status": 201, "session": { /* Session */ } }`.

### 4.6 `GET /api/v1/sessions/:id` *(Auth)*
Query: `maxEvents` (default `200`).
Reads up to 2 MB line-boundary-safely from `transcript.jsonl` (zero mid-line JSON truncation) AND merges any linked continuation conversations (`continue:<id>` / outbox) chronologically into `events`, returning `activeConversationId`, `activeStatus`, `continuations`, `children`, `swarm`, and `outbox`.
```json
{
  "ok": true,
  "session": { /* Session */ },
  "events": [
    {
      "stepIndex": 0,
      "role": "user",
      "type": "USER_INPUT",
      "text": "Run npm test",
      "timestamp": "2026-11-29T20:12:58Z",
      "status": "DONE"
    },
    {
      "stepIndex": 2,
      "role": "assistant",
      "type": "PLANNER_RESPONSE",
      "text": "All 14 tests passed.",
      "thinking": "Checked test output...",
      "model": "gemini-4-neon-xhigh",
      "inputTokens": 12400,
      "outputTokens": 210,
      "toolCalls": [{ "name": "run_command", "status": "DONE", "summary": "npm test" }],
      "timestamp": "2026-11-29T20:13:02Z",
      "status": "DONE"
    }
  ],
  "children": [ /* Session[] */ ],
  "swarm": null,
  "outbox": [ /* OutboxEntry[] */ ]
}
```

### 4.7 `PATCH /api/v1/sessions/:id` *(Auth)*
Updates annotations via `ConversationService/UpdateConversation`.
Request (any subset): `{ "title"?: string, "pinned"?: boolean, "starred"?: boolean, "archived"?: boolean, "tags"?: string[], "conversationGroupId"?: string }`.
Response (`200 OK`): `{ "ok": true, "status": 200, "session": { /* Session */ } }`.

### 4.8 `DELETE /api/v1/sessions/:id` *(Auth + `X-Confirm-Delete: true`)*
Permanently deletes a conversation via `ConversationService/DeleteConversation`.
Response (`200 OK`): `{ "ok": true, "status": 200, "deleted": true, "id": "<id>" }`.

### 4.9 `POST /api/v1/sessions/:id/prompt` *(Auth)*
Honest follow-up prompt dispatch. Because `product.v1.ConversationService` does not expose an in-place message injection RPC, the bridge:
1. When LS is online: creates a linked continuation conversation inheriting `projectId` and tagged `["mobile", "continue:<id>"]`, referencing the parent session (`mode: "continuation_conversation"`, `delivered: true`).
2. When LS is offline: records the prompt in the local bridge outbox (`mode: "queued_outbox"`, `delivered: false`).

Request: `{ "prompt": "Also add negative path traversal tests", "model": "flash" }`
Response (`201` or `202`):
```json
{
  "ok": true,
  "status": 201,
  "delivered": true,
  "mode": "continuation_conversation",
  "parentSessionId": "<parent-id>",
  "conversationId": "<new-conv-id>",
  "session": { /* Session */ },
  "outboxId": "ob_...",
  "note": "Antigravity ConversationService does not support direct in-session injection; created a linked continuation conversation."
}
```

### 4.10 `GET /api/v1/swarms` *(Auth)*
Reads Antigravity's on-disk swarm directories (`~/.gemini/antigravity/brain/<id>/.system_generated/swarm/{swarm.json,members.json,plan.json,board.jsonl}`).
Response (`200 OK`):
```json
{
  "swarms": [
    {
      "id": "54e7d703-27bf-4549-b935-5f975c3a417c",
      "title": "Antigravity Mobile",
      "goal": { "title": "...", "line": "..." },
      "threads": [{ "id": "t-1", "title": "...", "goal": "...", "tasks": ["architect"] }],
      "tasks": { "architect": "..." },
      "createdAt": "2026-11-29T20:22:41Z",
      "updatedAt": "2026-11-29T20:28:12Z",
      "status": "active",
      "activeCount": 3,
      "memberCount": 6,
      "messageCount": 14,
      "lastSeq": 14,
      "members": [
        {
          "name": "architect",
          "conversationId": "5ff0f8b8-...",
          "role": "worker",
          "state": "working",
          "phase": "RUNNING",
          "wakeMode": "working",
          "model": "gemini-4-neon-xhigh",
          "workspaceMode": "inherit",
          "lastReadSeq": 7,
          "killed": false,
          "task": "..."
        }
      ]
    }
  ],
  "total": 1
}
```

### 4.11 `GET /api/v1/swarms/:id` *(Auth)*
Query: `since` (seq number, default `0`), `limit` (default `120`).
Response (`200 OK`):
```json
{
  "ok": true,
  "swarm": { /* SwarmSummary */ },
  "messages": [
    {
      "seq": 1,
      "agent": "coordinator",
      "text": "@architect ...",
      "time": "2026-11-29 23:22:41",
      "kind": "brief",
      "mentions": ["architect"],
      "source": "board"
    }
  ],
  "outbox": [ /* mobile relayed messages */ ]
}
```

### 4.12 `POST /api/v1/swarms/:id/message` *(Auth)*
Never mutates Antigravity's internal `.system_generated/swarm/board.jsonl`. Stores the message in the bridge outbox and (when LS is available and `dispatchConversation !== false`) spawns a linked relay conversation tagged `["mobile", "swarm:<id>"]`.

Request: `{ "text": "Please run full tests after build", "target": "verifier", "dispatchConversation": true }`
Response (`201` or `202`):
```json
{
  "ok": true,
  "status": 201,
  "delivered": true,
  "mode": "continuation_conversation",
  "swarmId": "<swarm-id>",
  "target": "verifier",
  "conversationId": "<new-conv-id>",
  "message": { "id": "ob_...", "kind": "swarm_message", "text": "...", "createdAt": "..." },
  "note": "..."
}
```

### 4.13 `GET /api/v1/projects` *(Auth)*
Query: `refresh=true` to bypass the 15s cache.
Response (`200 OK`):
```json
{
  "projects": [
    {
      "id": "/home/dev/projects/antigravity-mobile",
      "projectId": "601db0...",
      "name": "antigravity-mobile",
      "path": "/home/dev/projects/antigravity-mobile",
      "isGit": true,
      "branch": "main",
      "dirty": true,
      "dirtyCount": 4,
      "lastCommit": { "hash": "a1b2c3d", "subject": "feat: initial bridge", "date": "2026-11-29T20:20:00Z" },
      "sessionCount": 5,
      "runningCount": 1,
      "lastActivityAt": "2026-11-29T20:25:00Z"
    }
  ],
  "total": 1
}
```

### 4.14 `GET /api/v1/agents` *(Auth)*
Aggregates swarm workers + child subagent conversations.
Response (`200 OK`): `{ "agents": [ { "id", "name", "conversationId", "parentId", "swarmId", "swarmTitle", "role", "type", "state", "model", "task", "workspaceMode", "updatedAt" } ], "total": 6 }`.

### 4.15 `GET /api/v1/plugins` *(Auth)*
Calls `LanguageServerService/GetAllPlugins` (or falls back to `~/.gemini/config/plugins/` & `~/.gemini/config/skills/`).
Response (`200 OK`): `{ "source": "ls" | "disk", "plugins": [...], "standaloneSkills": [...] }`.

### 4.16 `GET /api/v1/mcp` & `POST /api/v1/mcp/refresh` *(Auth)*
- `GET /api/v1/mcp` inspects documented user-owned local files ONLY (`~/.gemini/config/mcp_config.json`, installed plugins' `mcp_config.json`, and discovered tool schemas under `~/.gemini/antigravity/mcp/<server>/*.json` — never reading or exposing `env` secrets or auth headers):
  `{ "source": "local-config", "lsConnected": true, "servers": [ { "name", "originalName", "pluginName", "pluginVersion", "isGlobal", "transport": "stdio" | "http", "status": "READY" | "CONFIGURED" | "DISABLED", "ready", "toolCount", "tools": [{ "name", "description" }], "lastSeenAt", "error": null } ] }`.
- `POST /api/v1/mcp/refresh` accepts `{ "serverName"?: string }`, calls the documented `LanguageServerService/RefreshMcpServers` RPC, and returns the updated local MCP inventory.

### 4.17 `GET /api/v1/devices` & `DELETE /api/v1/devices/:id` *(Auth)*
- `GET /api/v1/devices`: `{ "devices": [ { "deviceId", "deviceName", "platform", "pairedAt", "lastSeenAt", "revoked", "revokedAt", "ipMasked" } ], "currentDeviceId": "dev_...", "activeCount": 1, "maxPairedDevices": 3 }`.
- `DELETE /api/v1/devices/:id`: `{ "ok": true, "revoked": true, "deviceId": "dev_..." }`.

### 4.18 `GET /api/v1/alerts` *(Auth)*
Query: `limit` (1–200, default 60).
Response (`200 OK`): `{ "alerts": [ { "id", "title", "body", "severity", "conversationId", "swarmId", "source", "createdAt" } ], "total": 3 }`.

### 4.19 `POST /api/v1/internal/notify` *(Loopback + `x-agm-internal-secret`)*
Used by local Antigravity `Stop` hook (`hooks/stop.mjs`) and MCP tool `agm_notify_phone`.
Request: `{ "title": "Turn finished", "body": "...", "severity": "info" | "success" | "warning" | "error", "conversationId"?: string, "swarmId"?: string, "source"?: string }`.
Response (`200 OK`): `{ "ok": true, "alert": { /* Alert */ }, "clientsNotified": 1 }`.

---

## 5. Real-Time SSE Stream (`GET /api/v1/stream`)

Auth via `Authorization: Bearer <token>` OR `?token=<token>`.
Response headers:
```http
Content-Type: text/event-stream; charset=utf-8
Cache-Control: no-cache, no-transform
Connection: keep-alive
X-Accel-Buffering: no
```

### Event Types
| Event | Payload | Trigger |
|---|---|---|
| `overview` | `Overview` object | Immediately on connect & whenever counts/active items change |
| `session_update` | `{ action?, session?, activeSessions?, counts?, updatedAt? }` | Session created/updated/deleted/prompted or status change |
| `swarm_update` | `{ action?, swarmId?, message?, activeSwarms?, updatedAt? }` | Swarm board seq/member state change or mobile relay message |
| `alert` | `Alert` object | `POST /api/v1/internal/notify`, device paired, or `agm_notify_phone` |
| `: heartbeat <ms>` | SSE comment line | Every 15 seconds to keep NAT/proxy/mobile connections alive |
