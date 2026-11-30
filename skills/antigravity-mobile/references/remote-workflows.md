# Remote Workflows Reference

## Monitoring & Steering Sessions from Android

- **Session List & Detail:** Backed by Antigravity `ConversationService` Connect RPCs (`ListConversations`, `GetConversation`) enriched with local brain transcripts (`~/.gemini/antigravity/brain/<id>/.system_generated/logs/transcript.jsonl`). If `ANTIGRAVITY_LS_ADDRESS` is unavailable (for example, standalone CLI mode), the bridge degrades cleanly to read-only inspection of `~/.gemini/antigravity/brain/`.
- **Starting a New Session:** `POST /api/v1/sessions` invokes `CreateConversation` with workspace path, title, initial prompt, and model preference.
- **Sending Follow-up Prompts (`POST /api/v1/sessions/:id/prompt`):**
  - Antigravity's `ConversationService` does not expose arbitrary turn injection into an already-running session.
  - The bridge therefore honestly creates a linked continuation conversation tagged `["mobile", "continue:<parentId>"]` carrying parent context (or queues into the local bridge inbox if LS is offline) and returns `{ delivered, mode, conversationId }`.

## Swarm & Subagent Control

- **Detection:** The bridge inspects active swarm directories under `~/.gemini/antigravity/brain/<id>/.system_generated/swarm/` (`plan.json`, board messages, and worker roster state).
- **Live Updates:** Changes propagate to paired phones over SSE (`swarm_update`, `overview`).
- **Posting to a Swarm:** `POST /api/v1/swarms/:id/message` appends or dispatches a mobile operator note with clear attribution and returns exact delivery status.

## Lifecycle Hooks & Phone Alerts

- **`hooks/session-start.mjs`:** Runs on `SessionStart` with a 5-second timeout. Checks whether the local bridge is alive and optionally notes paired phone count without blocking startup. Always exits `0` with valid JSON.
- **`hooks/stop.mjs`:** Runs on `Stop` when a turn completes or errors. Sends a fail-soft loopback POST (`800ms` timeout) to `http://127.0.0.1:<port>/api/v1/internal/notify` so connected Android clients receive a real-time SSE `alert` event immediately.

## Multi-Device Hygiene

- Pair both the Android PWA and native Kotlin app independently if desired — each receives its own `deviceId` and independent hashed Bearer token.
- Revoke lost or old devices immediately from the Antigravity Mobile Control side pane, via `agm_revoke_device({ device_id })`, or via `npx antigravity-mobile revoke <device_id>`.
