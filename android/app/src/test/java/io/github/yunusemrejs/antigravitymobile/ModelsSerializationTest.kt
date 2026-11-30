package io.github.yunusemrejs.antigravitymobile.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ModelsSerializationTest {

    @Test
    fun `deserializes Overview response with counts and active sessions`() {
        val raw = """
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
              "activeSessions": [
                {
                  "id": "b1cc71fd-31bb-4707-a1f1-93733fc3ac18",
                  "title": "Build Antigravity Mobile",
                  "status": "running",
                  "projectName": "antigravity-mobile",
                  "model": "gemini-4-neon-xhigh",
                  "hasSwarm": true
                }
              ],
              "activeSwarms": [],
              "updatedAt": "2026-11-29T20:30:05.000Z"
            }
        """.trimIndent()

        val overview = BridgeJson.decodeFromString<Overview>(raw)
        assertEquals("MacBook-Pro", overview.hostName)
        assertTrue(overview.lsConnected)
        assertEquals(24, overview.counts.sessionsTotal)
        assertEquals(2, overview.counts.sessionsRunning)
        assertEquals(3, overview.counts.agentsWorking)
        assertEquals(1, overview.activeSessions.size)
        assertEquals("Build Antigravity Mobile", overview.activeSessions.first().title)
    }

    @Test
    fun `deserializes Session and SessionDetailResponse including tool call summaries`() {
        val raw = """
            {
              "ok": true,
              "session": {
                "id": "conv-123",
                "title": "Fix auth tests",
                "summary": "Hardening token store",
                "status": "running",
                "runState": "RUN_STATE_RUNNING",
                "projectId": "proj-1",
                "projectName": "antigravity-mobile",
                "tags": ["mobile", "security"],
                "pinned": true,
                "starred": false,
                "archived": false,
                "model": "flash",
                "userTurns": 4,
                "totalErrors": 0,
                "hasSwarm": false,
                "source": "ls"
              },
              "events": [
                {
                  "stepIndex": 0,
                  "role": "user",
                  "type": "USER_INPUT",
                  "text": "Run unit tests",
                  "timestamp": "2026-11-29T20:12:58Z",
                  "status": "DONE"
                },
                {
                  "stepIndex": 1,
                  "role": "assistant",
                  "type": "PLANNER_RESPONSE",
                  "text": "All tests passed.",
                  "thinking": "Checking test runner output",
                  "model": "flash",
                  "inputTokens": 4200,
                  "outputTokens": 128,
                  "toolCalls": [
                    { "name": "run_command", "status": "DONE", "summary": "npm test" }
                  ],
                  "timestamp": "2026-11-29T20:13:02Z",
                  "status": "DONE"
                }
              ],
              "totalEvents": 42,
              "oldestIndex": 40,
              "hasMore": true,
              "children": [],
              "swarm": null,
              "outbox": []
            }
        """.trimIndent()

        val detail = BridgeJson.decodeFromString<SessionDetailResponse>(raw)
        assertTrue(detail.ok)
        assertEquals("conv-123", detail.session.id)
        assertTrue(detail.session.pinned)
        assertEquals(2, detail.events.size)
        assertEquals(42, detail.totalEvents)
        assertEquals(40, detail.oldestIndex)
        assertTrue(detail.hasMore)
        val assistantEvent = detail.events[1]
        assertEquals(1, assistantEvent.toolCalls.size)
        assertEquals("run_command", assistantEvent.toolCalls.first().name)
        assertEquals("npm test", assistantEvent.toolCalls.first().summary)
    }

    @Test
    fun `deserializes Swarm with goal threads roster and string tasks`() {
        val raw = """
            {
              "id": "54e7d703-27bf-4549-b935-5f975c3a417c",
              "title": "Antigravity Mobile",
              "goal": { "title": "Ship v1", "line": "Full Android remote controller" },
              "threads": [
                { "id": "t-1", "title": "Core Bridge", "goal": "REST + SSE", "tasks": ["architect"] }
              ],
              "tasks": { "architect": "Build bridge HTTP + SSE", "android": "Build Kotlin Compose app" },
              "status": "active",
              "activeCount": 2,
              "memberCount": 4,
              "messageCount": 14,
              "lastSeq": 14,
              "members": [
                {
                  "name": "architect",
                  "conversationId": "5ff0f8b8-1111",
                  "role": "worker",
                  "state": "working",
                  "phase": "RUNNING",
                  "model": "gemini-4-neon-xhigh",
                  "workspaceMode": "inherit",
                  "lastReadSeq": 13,
                  "killed": false,
                  "task": "Build bridge HTTP + SSE"
                }
              ]
            }
        """.trimIndent()

        val swarm = BridgeJson.decodeFromString<Swarm>(raw)
        assertEquals("Antigravity Mobile", swarm.title)
        assertEquals("Full Android remote controller", swarm.goal?.line)
        assertEquals(1, swarm.threads.size)
        assertEquals(1, swarm.members.size)
        assertEquals("working", swarm.members.first().state)
        assertEquals("Build bridge HTTP + SSE", swarm.members.first().taskSummary)
    }

    @Test
    fun `deserializes McpServersResponse from local-config source and DevicesResponse with cap`() {
        val mcpRaw = """
            {
              "source": "local-config",
              "lsConnected": true,
              "servers": [
                {
                  "name": "antigravity-mobile_mobile",
                  "originalName": "mobile",
                  "pluginName": "antigravity-mobile",
                  "pluginVersion": "1.0.0",
                  "isGlobal": true,
                  "transport": "stdio",
                  "status": "READY",
                  "ready": true,
                  "toolCount": 6,
                  "tools": [{ "name": "agm_pair_device", "description": "Generate QR code" }],
                  "lastSeenAt": "2026-11-29T20:35:00Z",
                  "error": null
                }
              ]
            }
        """.trimIndent()

        val mcp = BridgeJson.decodeFromString<McpServersResponse>(mcpRaw)
        assertEquals("local-config", mcp.source)
        assertTrue(mcp.lsConnected)
        assertEquals(1, mcp.servers.size)
        val server = mcp.servers.first()
        assertEquals("READY", server.status)
        assertEquals("stdio", server.transport)
        assertTrue(server.ready)
        assertEquals(6, server.toolCount)

        val devicesRaw = """
            {
              "devices": [
                {
                  "deviceId": "dev_01",
                  "deviceName": "Pixel 9 Pro",
                  "platform": "android-native",
                  "revoked": false,
                  "ipMasked": "192.168.1.*"
                }
              ],
              "currentDeviceId": "dev_01",
              "activeCount": 1,
              "maxPairedDevices": 3
            }
        """.trimIndent()

        val devices = BridgeJson.decodeFromString<DevicesResponse>(devicesRaw)
        assertEquals("dev_01", devices.currentDeviceId)
        assertEquals(1, devices.activeCount)
        assertEquals(3, devices.maxPairedDevices)
        assertFalse(devices.devices.first().revoked)
    }

    @Test
    fun `decodes all SseEvent variants including alert session_update swarm_update and overview`() {
        val alertEvent = SseEvent.decode(
            "alert",
            """{"id":"al_1","title":"Build passed","body":"All tests green","severity":"success","conversationId":"c1"}""",
        ).getOrThrow()
        assertTrue(alertEvent is SseEvent.AlertReceived)
        assertEquals("Build passed", (alertEvent as SseEvent.AlertReceived).alert.title)

        val sessionEvent = SseEvent.decode(
            "session_update",
            """{"action":"created","session":{"id":"s1","title":"New Task","status":"running"}}""",
        ).getOrThrow()
        assertTrue(sessionEvent is SseEvent.SessionUpdated)
        assertEquals("s1", (sessionEvent as SseEvent.SessionUpdated).payload.session?.id)

        val swarmEvent = SseEvent.decode(
            "swarm_update",
            """{"action":"mobile_message","swarmId":"sw1","updatedAt":"2026-11-29T20:36:00Z"}""",
        ).getOrThrow()
        assertTrue(swarmEvent is SseEvent.SwarmUpdated)
        assertEquals("sw1", (swarmEvent as SseEvent.SwarmUpdated).payload.swarmId)

        val overviewEvent = SseEvent.decode(
            "overview",
            """{"hostName":"Studio","lsConnected":true,"counts":{"sessionsTotal":3}}""",
        ).getOrThrow()
        assertTrue(overviewEvent is SseEvent.OverviewUpdated)
        assertNotNull((overviewEvent as SseEvent.OverviewUpdated).overview.counts)

        val unknownEvent = SseEvent.decode("custom_ping", """{"ok":true}""").getOrThrow()
        assertTrue(unknownEvent is SseEvent.Unknown)
    }

    @Test
    fun `round-trips WarmStartSnapshot cleanly for instant cold-start hydration`() {
        val snapshot = WarmStartSnapshot(
            overview = Overview(hostName = "Studio-Mac", lsConnected = true),
            sessions = listOf(Session(id = "s-1", title = "Fast Boot", status = "running")),
            savedAtMs = 1764440000000L,
        )
        val encoded = BridgeJson.encodeToString(WarmStartSnapshot.serializer(), snapshot)
        val decoded = BridgeJson.decodeFromString<WarmStartSnapshot>(encoded)
        assertEquals("Studio-Mac", decoded.overview?.hostName)
        assertEquals(1, decoded.sessions.size)
        assertEquals("s-1", decoded.sessions.first().id)
        assertEquals(1764440000000L, decoded.savedAtMs)
    }

    @Test
    fun `deserializes project sessionsPreview and merged continuation session detail`() {
        val projRaw = """
            {
              "projects": [
                {
                  "id": "/home/dev/antigravity-mobile",
                  "projectId": null,
                  "name": "antigravity-mobile",
                  "path": "/home/dev/antigravity-mobile",
                  "isGit": true,
                  "branch": "main",
                  "dirty": true,
                  "dirtyCount": 2,
                  "sessionCount": 12,
                  "runningCount": 1,
                  "recentSessionIds": ["sess-1"],
                  "sessionsPreview": [
                    {
                      "id": "sess-1",
                      "title": "Fix project drill-down",
                      "status": "running",
                      "userTurns": 3,
                      "lastMessage": "All tests passed."
                    }
                  ]
                }
              ],
              "total": 1
            }
        """.trimIndent()
        val projects = BridgeJson.decodeFromString<ProjectsResponse>(projRaw)
        assertEquals(1, projects.projects.size)
        assertEquals(1, projects.projects.first().sessionsPreview.size)
        assertEquals("All tests passed.", projects.projects.first().sessionsPreview.first().lastMessage)

        val detailRaw = """
            {
              "ok": true,
              "session": { "id": "sess-1", "title": "Parent", "status": "idle" },
              "activeConversationId": "cont-2",
              "activeStatus": "running",
              "continuations": [
                { "id": "cont-2", "status": "running", "model": "flash" }
              ],
              "events": [
                {
                  "stepIndex": 0,
                  "role": "user",
                  "type": "USER_INPUT",
                  "text": "Follow up",
                  "conversationId": "cont-2",
                  "isContinuation": true
                }
              ],
              "children": [],
              "outbox": []
            }
        """.trimIndent()
        val detail = BridgeJson.decodeFromString<SessionDetailResponse>(detailRaw)
        assertEquals("cont-2", detail.activeConversationId)
        assertEquals("running", detail.activeStatus)
        assertEquals(1, detail.continuations.size)
        assertTrue(detail.events.first().isContinuation)
    }

    @Test
    fun `tolerates sub-millisecond floating-point mtimeMs and uptimeSec values`() {
        val raw = """
            {
              "ok": true,
              "session": { "id": "sess-swarm", "title": "Swarm session", "status": "idle" },
              "events": [],
              "children": [],
              "swarm": {
                "id": "sess-swarm",
                "title": "APFS Float Timestamp Swarm",
                "updatedAt": "2026-11-30T00:30:23.021Z",
                "mtimeMs": 1795998623021.0103,
                "status": "idle",
                "activeCount": 0,
                "memberCount": 1,
                "messageCount": 5,
                "lastSeq": 5,
                "members": []
              },
              "outbox": []
            }
        """.trimIndent()

        val detail = BridgeJson.decodeFromString<SessionDetailResponse>(raw)
        assertEquals(1795998623021L, detail.swarm?.mtimeMs)

        val healthRaw = """{"ok":true,"uptimeSec":42.85}"""
        val health = BridgeJson.decodeFromString<HealthResponse>(healthRaw)
        assertEquals(42L, health.uptimeSec)

        val overviewRaw = """{"hostName":"Mac","uptimeSec":99.12,"models":[{"id":"gemini-4-neon","label":"Gemini 4 Neon","provider":"Google","subtitle":"Frontier","efforts":["low","medium","high","xhigh"],"defaultEffort":"high"}],"defaultModel":"gemini-4-neon-high","activeSwarms":[{"id":"sw-1","mtimeMs":null}]}"""
        val overview = BridgeJson.decodeFromString<Overview>(overviewRaw)
        assertEquals(99L, overview.uptimeSec)
        assertEquals(null, overview.activeSwarms.first().mtimeMs)
        assertEquals(1, overview.models.size)
        assertEquals("gemini-4-neon", overview.models.first().id)
        assertEquals(listOf("low", "medium", "high", "xhigh"), overview.models.first().efforts)
        assertEquals("gemini-4-neon-high", overview.defaultModel)
    }

    @Test
    fun `deserializes WorkspaceDiffResponse and FileDiffResponse cleanly`() {
        val listRaw = """
            {
              "ok": true,
              "isGit": true,
              "projectName": "antigravity-mobile",
              "workspacePath": "/home/dev/antigravity-mobile",
              "branch": "main",
              "totalFiles": 2,
              "totalAdditions": 14,
              "totalDeletions": 3,
              "files": [
                {
                  "path": "server/antigravity-client.mjs",
                  "status": "M",
                  "staged": false,
                  "unstaged": true,
                  "additions": 14,
                  "deletions": 3,
                  "binary": false,
                  "sensitive": false
                },
                {
                  "path": ".env",
                  "status": "U",
                  "additions": 0,
                  "deletions": 0,
                  "sensitive": true
                }
              ]
            }
        """.trimIndent()
        val wsDiff = BridgeJson.decodeFromString<WorkspaceDiffResponse>(listRaw)
        assertTrue(wsDiff.ok)
        assertEquals("main", wsDiff.branch)
        assertEquals(2, wsDiff.files.size)
        assertEquals(14, wsDiff.totalAdditions)
        assertTrue(wsDiff.files[1].sensitive)

        val fileRaw = """
            {
              "ok": true,
              "path": "server/antigravity-client.mjs",
              "status": "M",
              "additions": 14,
              "deletions": 3,
              "diff": "@@ -1,1 +1,1 @@\n-old\n+new\n"
            }
        """.trimIndent()
        val fDiff = BridgeJson.decodeFromString<FileDiffResponse>(fileRaw)
        assertTrue(fDiff.ok)
        assertEquals("server/antigravity-client.mjs", fDiff.path)
        assertTrue(fDiff.diff.contains("+new"))
    }

    @Test
    fun `deserializes interactive approval and question AlertItem and alert_resolved SSE event`() {
        val approvalRaw = """
            {
              "id": "alrt_101",
              "title": "Approve command · antigravity-mobile",
              "body": "Antigravity wants to run a high-impact shell command.",
              "severity": "warning",
              "kind": "approval",
              "actionable": true,
              "status": "pending",
              "conversationId": "conv-99",
              "projectName": "antigravity-mobile",
              "toolName": "run_command",
              "commandPreview": "git push origin main",
              "approvalId": "appr_101",
              "expiresAt": "2026-11-30T05:40:00.000Z",
              "source": "hook:pre_tool_use"
            }
        """.trimIndent()
        val approval = BridgeJson.decodeFromString<AlertItem>(approvalRaw)
        assertEquals("approval", approval.kind)
        assertTrue(approval.isPendingAction)
        assertEquals("git push origin main", approval.commandPreview)
        assertEquals("appr_101", approval.approvalId)

        val resolvedRaw = """
            {
              "id": "alrt_102",
              "title": "Question · antigravity-mobile",
              "body": "Which deployment mode should we use?",
              "severity": "warning",
              "kind": "question",
              "actionable": true,
              "status": "resolved",
              "options": ["LAN Wi-Fi", "Cloudflare Tunnel"],
              "resolution": {
                "decision": "answer",
                "answer": "LAN Wi-Fi",
                "respondedBy": "Pixel 9 Pro",
                "deliveryMode": "continuation_conversation"
              }
            }
        """.trimIndent()
        val event = SseEvent.decode("alert_resolved", resolvedRaw).getOrThrow()
        assertTrue(event is SseEvent.AlertResolved)
        val resolvedAlert = (event as SseEvent.AlertResolved).alert
        assertFalse(resolvedAlert.isPendingAction)
        assertEquals(listOf("LAN Wi-Fi", "Cloudflare Tunnel"), resolvedAlert.options)
        assertEquals("LAN Wi-Fi", resolvedAlert.resolution?.answer)
        assertEquals("continuation_conversation", resolvedAlert.resolution?.deliveryMode)

        val hb = SseEvent.decode("heartbeat", """{"ts":1795998623021}""").getOrThrow()
        assertTrue(hb is SseEvent.Heartbeat)
    }
}
