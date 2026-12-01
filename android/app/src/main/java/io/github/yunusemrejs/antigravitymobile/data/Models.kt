package io.github.yunusemrejs.antigravitymobile.data

import androidx.compose.runtime.Immutable
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.longOrNull

/**
 * Tolerates both integer JSON numbers and floating-point epoch timestamps
 * (such as macOS APFS `fs.statSync().mtimeMs` values like `1795998623021.0103`).
 */
object FlexibleLongSerializer : KSerializer<Long> {
    override val descriptor: SerialDescriptor =
        PrimitiveSerialDescriptor("FlexibleLong", PrimitiveKind.LONG)

    override fun deserialize(decoder: Decoder): Long {
        if (decoder is JsonDecoder) {
            val primitive = decoder.decodeJsonElement() as? JsonPrimitive ?: return 0L
            primitive.longOrNull?.let { return it }
            primitive.doubleOrNull?.let { return it.toLong() }
            return primitive.content.toDoubleOrNull()?.toLong() ?: 0L
        }
        return decoder.decodeLong()
    }

    override fun serialize(encoder: Encoder, value: Long) {
        encoder.encodeLong(value)
    }
}

val BridgeJson: Json = Json {
    ignoreUnknownKeys = true
    isLenient = true
    coerceInputValues = true
    encodeDefaults = false
}

// ---------------------------------------------------------------------------
// Generic Error & Health
// ---------------------------------------------------------------------------

@Serializable
data class ApiErrorResponse(
    val ok: Boolean = false,
    val status: Int? = null,
    val error: String? = null,
    val message: String? = null,
)

@Serializable
data class HealthResponse(
    val ok: Boolean = false,
    val service: String = "antigravity-mobile",
    val version: String = "1.0.0",
    val hostName: String = "",
    val fingerprint: String? = null,
    val lsConfigured: Boolean = false,
    val lsConnected: Boolean = false,
    val tunnelActive: Boolean = false,
    @Serializable(with = FlexibleLongSerializer::class)
    val uptimeSec: Long = 0,
    val time: String? = null,
)

// ---------------------------------------------------------------------------
// Pairing Exchange
// ---------------------------------------------------------------------------

@Serializable
data class PairExchangeRequest(
    val code: String,
    val deviceName: String,
    val platform: String = "android-native",
)

@Serializable
data class PairExchangeResponse(
    val ok: Boolean = false,
    val status: Int = 200,
    val deviceId: String = "",
    val token: String = "",
    val hostName: String = "",
    val fingerprint: String? = null,
    val pairedAt: String = "",
    val error: String? = null,
)

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

@Immutable
@Serializable
data class OverviewCounts(
    val sessionsTotal: Int = 0,
    val sessionsRunning: Int = 0,
    val swarmsTotal: Int = 0,
    val swarmsActive: Int = 0,
    val agentsWorking: Int = 0,
    val projectsTotal: Int = 0,
    val pluginsTotal: Int = 0,
    val skillsTotal: Int = 0,
    val mcpReady: Int = 0,
    val mcpTotal: Int = 0,
    val devicesPaired: Int = 0,
    val alertsCount: Int = 0,
)

@Immutable
@Serializable
data class ModelCatalogEntry(
    val id: String,
    val label: String,
    val provider: String = "Google",
    val subtitle: String = "",
    val efforts: List<String> = emptyList(),
    val defaultEffort: String = "",
)

@Immutable
@Serializable
data class Overview(
    val hostName: String = "",
    val lsConnected: Boolean = false,
    val lsAddressConfigured: Boolean = false,
    val lsVersion: String? = null,
    @Serializable(with = FlexibleLongSerializer::class)
    val uptimeSec: Long = 0,
    val counts: OverviewCounts = OverviewCounts(),
    val models: List<ModelCatalogEntry> = emptyList(),
    val defaultModel: String? = null,
    val activeSessions: List<Session> = emptyList(),
    val activeSwarms: List<Swarm> = emptyList(),
    val updatedAt: String? = null,
)

// ---------------------------------------------------------------------------
// Sessions & Transcripts
// ---------------------------------------------------------------------------

@Immutable
@Serializable
data class Session(
    val id: String,
    val title: String = "Untitled session",
    val summary: String? = null,
    val lastMessage: String? = null,
    val status: String = "idle",
    val runState: String? = null,
    val projectId: String? = null,
    val projectName: String? = null,
    val workspacePath: String? = null,
    val parentConversationId: String? = null,
    val rootConversationId: String? = null,
    val tags: List<String> = emptyList(),
    val pinned: Boolean = false,
    val starred: Boolean = false,
    val archived: Boolean = false,
    val model: String? = null,
    val userTurns: Int = 0,
    val totalErrors: Int = 0,
    val hasSwarm: Boolean = false,
    val createdAt: String? = null,
    val updatedAt: String? = null,
    val day: String? = null,
    val source: String = "ls",
)

@Serializable
data class SessionsResponse(
    val sessions: List<Session> = emptyList(),
    val total: Int = 0,
    val source: String = "ls",
    val lsConnected: Boolean = false,
)

@Serializable
data class CreateSessionRequest(
    val title: String? = null,
    val prompt: String,
    val model: String? = null,
    val effort: String? = null,
    val projectId: String? = null,
    val workspacePath: String? = null,
    val tags: List<String> = listOf("mobile"),
)

@Serializable
data class SessionMutationResponse(
    val ok: Boolean = false,
    val status: Int = 200,
    val session: Session? = null,
    val error: String? = null,
)

@Serializable
data class UpdateSessionRequest(
    val title: String? = null,
    val pinned: Boolean? = null,
    val starred: Boolean? = null,
    val archived: Boolean? = null,
    val tags: List<String>? = null,
    val conversationGroupId: String? = null,
)

@Serializable
data class DeleteSessionResponse(
    val ok: Boolean = false,
    val status: Int = 200,
    val deleted: Boolean = false,
    val id: String = "",
    val error: String? = null,
)

@Immutable
@Serializable
data class ToolCallSummary(
    val name: String = "tool",
    val status: String = "DONE",
    val summary: String? = null,
)

@Immutable
@Serializable
data class TranscriptEvent(
    val stepIndex: Int = 0,
    val role: String = "assistant",
    val type: String = "PLANNER_RESPONSE",
    val text: String = "",
    val thinking: String? = null,
    val model: String? = null,
    val inputTokens: Int? = null,
    val outputTokens: Int? = null,
    val toolCalls: List<ToolCallSummary> = emptyList(),
    val timestamp: String? = null,
    val status: String = "DONE",
    val conversationId: String? = null,
    val isContinuation: Boolean = false,
)

@Immutable
@Serializable
data class ContinuationSummary(
    val id: String,
    val status: String = "idle",
    val runState: String? = null,
    val createdAt: String? = null,
    val updatedAt: String? = null,
    val model: String? = null,
)

@Immutable
@Serializable
data class OutboxEntry(
    val id: String = "",
    val kind: String = "session_prompt",
    val sessionId: String? = null,
    val swarmId: String? = null,
    val target: String? = null,
    val sender: String = "mobile-user",
    val text: String = "",
    val model: String? = null,
    val conversationId: String? = null,
    val delivered: Boolean = false,
    val mode: String = "queued_outbox",
    val createdAt: String? = null,
)

@Immutable
@Serializable
data class SessionDetailResponse(
    val ok: Boolean = true,
    val session: Session,
    val activeConversationId: String? = null,
    val activeStatus: String? = null,
    val continuations: List<ContinuationSummary> = emptyList(),
    val events: List<TranscriptEvent> = emptyList(),
    val totalEvents: Int = 0,
    val oldestIndex: Int = 0,
    val hasMore: Boolean = false,
    val children: List<Session> = emptyList(),
    val swarm: Swarm? = null,
    val outbox: List<OutboxEntry> = emptyList(),
)

@Serializable
data class SendPromptRequest(
    val prompt: String,
    val model: String? = null,
    val effort: String? = null,
)

@Serializable
data class SendPromptResponse(
    val ok: Boolean = false,
    val status: Int = 201,
    val delivered: Boolean = false,
    val mode: String = "queued_outbox",
    val parentSessionId: String? = null,
    val conversationId: String? = null,
    val activeConversationId: String? = null,
    val session: Session? = null,
    val outboxId: String? = null,
    val note: String? = null,
    val error: String? = null,
)

@Immutable
@Serializable
data class FilePreviewResponse(
    val ok: Boolean = true,
    val kind: String = "text", // text | image | binary
    val name: String = "",
    val path: String = "",
    val language: String? = null,
    val mimeType: String? = null,
    val size: Long = 0L,
    val totalLines: Int = 0,
    val startLine: Int? = null,
    val endLine: Int? = null,
    val content: String = "",
    val truncated: Boolean = false,
    val rawUrl: String? = null,
    val message: String? = null,
    val error: String? = null,
)

// ---------------------------------------------------------------------------
// Swarms & Shared Message Board
// ---------------------------------------------------------------------------

@Immutable
@Serializable
data class SwarmGoal(
    val title: String? = null,
    val line: String? = null,
)

@Immutable
@Serializable
data class SwarmThread(
    val id: String = "",
    val title: String? = null,
    val goal: String? = null,
    val tasks: List<String> = emptyList(),
)

@Immutable
@Serializable
data class SwarmMember(
    val name: String,
    val conversationId: String? = null,
    val role: String = "worker",
    val state: String = "waiting",
    val phase: String? = null,
    val wakeMode: String? = null,
    val model: String? = null,
    val workspaceMode: String = "inherit",
    val lastReadSeq: Int = 0,
    val killed: Boolean = false,
    val task: JsonElement? = null,
) {
    val taskSummary: String?
        get() = task?.toReadableTaskText()
}

@Immutable
@Serializable
data class Swarm(
    val id: String,
    val title: String = "Swarm",
    val goal: SwarmGoal? = null,
    val threads: List<SwarmThread> = emptyList(),
    val tasks: Map<String, JsonElement> = emptyMap(),
    val createdAt: String? = null,
    val updatedAt: String? = null,
    @Serializable(with = FlexibleLongSerializer::class)
    val mtimeMs: Long? = null,
    val status: String = "idle",
    val activeCount: Int = 0,
    val memberCount: Int = 0,
    val messageCount: Int = 0,
    val lastSeq: Int = 0,
    val members: List<SwarmMember> = emptyList(),
)

@Serializable
data class SwarmsResponse(
    val swarms: List<Swarm> = emptyList(),
    val total: Int = 0,
)

@Immutable
@Serializable
data class SwarmBoardMessage(
    val seq: Int = 0,
    val agent: String = "unknown",
    val text: String = "",
    val time: String? = null,
    val kind: String = "message",
    val mentions: List<String> = emptyList(),
    val source: String = "board",
)

@Immutable
@Serializable
data class SwarmDetailResponse(
    val ok: Boolean = true,
    val swarm: Swarm,
    val messages: List<SwarmBoardMessage> = emptyList(),
    val outbox: List<OutboxEntry> = emptyList(),
)

@Serializable
data class PostSwarmMessageRequest(
    val text: String,
    val target: String = "coordinator",
    val dispatchConversation: Boolean = true,
)

@Serializable
data class PostSwarmMessageResponse(
    val ok: Boolean = false,
    val status: Int = 201,
    val delivered: Boolean = false,
    val mode: String = "queued_outbox",
    val swarmId: String = "",
    val target: String? = null,
    val conversationId: String? = null,
    val message: OutboxEntry? = null,
    val note: String? = null,
    val error: String? = null,
)

// ---------------------------------------------------------------------------
// Projects & Agents
// ---------------------------------------------------------------------------

@Immutable
@Serializable
data class GitCommitInfo(
    val hash: String? = null,
    val subject: String? = null,
    val date: String? = null,
)

@Immutable
@Serializable
data class ProjectInfo(
    val id: String,
    val projectId: String? = null,
    val name: String,
    val path: String = "",
    val isGit: Boolean = false,
    val branch: String? = null,
    val dirty: Boolean = false,
    val dirtyCount: Int = 0,
    val lastCommit: GitCommitInfo? = null,
    val sessionCount: Int = 0,
    val runningCount: Int = 0,
    val lastActivityAt: String? = null,
    val recentSessionIds: List<String> = emptyList(),
    val sessionsPreview: List<Session> = emptyList(),
)

@Serializable
data class ProjectsResponse(
    val projects: List<ProjectInfo> = emptyList(),
    val total: Int = 0,
)

@Immutable
@Serializable
data class DiffFileSummary(
    val path: String,
    val oldPath: String? = null,
    val status: String = "M",
    val staged: Boolean = false,
    val unstaged: Boolean = false,
    val additions: Int = 0,
    val deletions: Int = 0,
    val binary: Boolean = false,
    val sensitive: Boolean = false,
)

@Immutable
@Serializable
data class WorkspaceDiffResponse(
    val ok: Boolean = true,
    val isGit: Boolean = true,
    val projectName: String = "",
    val workspacePath: String = "",
    val branch: String? = null,
    val totalFiles: Int = 0,
    val truncatedFiles: Boolean = false,
    val totalAdditions: Int = 0,
    val totalDeletions: Int = 0,
    val files: List<DiffFileSummary> = emptyList(),
    val error: String? = null,
)

@Immutable
@Serializable
data class FileDiffResponse(
    val ok: Boolean = true,
    val projectName: String = "",
    val workspacePath: String = "",
    val branch: String? = null,
    val path: String = "",
    val oldPath: String? = null,
    val status: String = "M",
    val additions: Int = 0,
    val deletions: Int = 0,
    val binary: Boolean = false,
    val sensitive: Boolean = false,
    val truncated: Boolean = false,
    val diff: String = "",
    val error: String? = null,
)

@Immutable
@Serializable
data class AgentInfo(
    val id: String,
    val name: String,
    val conversationId: String? = null,
    val parentId: String? = null,
    val swarmId: String? = null,
    val swarmTitle: String? = null,
    val role: String = "worker",
    val type: String = "swarm_worker",
    val state: String = "waiting",
    val model: String? = null,
    val task: JsonElement? = null,
    val workspaceMode: String? = null,
    val updatedAt: String? = null,
) {
    val taskSummary: String?
        get() = task?.toReadableTaskText()
}

@Serializable
data class AgentsResponse(
    val agents: List<AgentInfo> = emptyList(),
    val total: Int = 0,
)

// ---------------------------------------------------------------------------
// Plugins, Skills, MCP Servers, Paired Devices, Alerts
// ---------------------------------------------------------------------------

@Immutable
@Serializable
data class SkillInfo(
    val name: String,
    val description: String = "",
)

@Immutable
@Serializable
data class PluginInfo(
    val name: String,
    val displayName: String = name,
    val version: String? = null,
    val description: String = "",
    val path: String? = null,
    val isGlobal: Boolean = true,
    val enabled: Boolean = true,
    val skillCount: Int = 0,
    val skills: List<SkillInfo> = emptyList(),
)

@Serializable
data class PluginsResponse(
    val source: String = "ls",
    val plugins: List<PluginInfo> = emptyList(),
    val standaloneSkills: List<SkillInfo> = emptyList(),
)

@Immutable
@Serializable
data class McpToolInfo(
    val name: String,
    val description: String = "",
)

@Immutable
@Serializable
data class McpServer(
    val name: String,
    val originalName: String? = null,
    val pluginName: String? = null,
    val pluginVersion: String? = null,
    val isGlobal: Boolean = false,
    val transport: String? = null,
    val status: String = "CONFIGURED",
    val ready: Boolean = false,
    val toolCount: Int = 0,
    val tools: List<McpToolInfo> = emptyList(),
    val lastSeenAt: String? = null,
    val error: String? = null,
)

@Serializable
data class McpServersResponse(
    val ok: Boolean = true,
    val source: String = "local-config",
    val lsConnected: Boolean = false,
    val refreshed: String? = null,
    val servers: List<McpServer> = emptyList(),
    val error: String? = null,
)

@Serializable
data class McpRefreshRequest(
    val serverName: String? = null,
)

@Immutable
@Serializable
data class PairedDevice(
    val deviceId: String,
    val deviceName: String = "Unknown Device",
    val platform: String = "android",
    val pairedAt: String? = null,
    val lastSeenAt: String? = null,
    val revoked: Boolean = false,
    val revokedAt: String? = null,
    val ipMasked: String? = null,
)

@Serializable
data class DevicesResponse(
    val devices: List<PairedDevice> = emptyList(),
    val currentDeviceId: String? = null,
    val activeCount: Int = 0,
    val maxPairedDevices: Int = 3,
)

@Serializable
data class RevokeDeviceResponse(
    val ok: Boolean = false,
    val revoked: Boolean = false,
    val deviceId: String = "",
    val error: String? = null,
)

@Immutable
@Serializable
data class AlertResolution(
    val decision: String? = null,
    val answer: String? = null,
    val respondedBy: String? = null,
    val respondedAt: String? = null,
    val deliveryMode: String? = null,
    val conversationId: String? = null,
)

@Immutable
@Serializable
data class AlertItem(
    val id: String = "",
    val title: String = "Antigravity Alert",
    val body: String = "",
    val severity: String = "info",
    val kind: String = "info",
    val actionable: Boolean = false,
    val status: String = "info",
    val conversationId: String? = null,
    val swarmId: String? = null,
    val projectName: String? = null,
    val sessionTitle: String? = null,
    val toolName: String? = null,
    val commandPreview: String? = null,
    val options: List<String> = emptyList(),
    val approvalId: String? = null,
    val expiresAt: String? = null,
    val resolution: AlertResolution? = null,
    val source: String = "bridge",
    val createdAt: String? = null,
) {
    val isPendingAction: Boolean
        get() = actionable && status.equals("pending", ignoreCase = true)
}

@Serializable
data class AlertsResponse(
    val alerts: List<AlertItem> = emptyList(),
    val total: Int = 0,
)

@Serializable
data class AlertRespondRequest(
    val decision: String? = null,
    val answer: String? = null,
    val model: String? = null,
)

@Serializable
data class AlertRespondResponse(
    val ok: Boolean = false,
    val alert: AlertItem? = null,
    val decision: String? = null,
    val answer: String? = null,
    val deliveryMode: String? = null,
    val delivered: Boolean = false,
    val conversationId: String? = null,
    val note: String? = null,
    val error: String? = null,
)

// ---------------------------------------------------------------------------
// SSE Stream Events (`GET /api/v1/stream`)
// ---------------------------------------------------------------------------

@Serializable
data class SessionUpdatePayload(
    val action: String? = null,
    val id: String? = null,
    val sessionId: String? = null,
    val parentSessionId: String? = null,
    val conversationId: String? = null,
    val activeConversationId: String? = null,
    val changedSessionIds: List<String>? = null,
    val session: Session? = null,
    val activeSessions: List<Session>? = null,
    val counts: OverviewCounts? = null,
    val updatedAt: String? = null,
)

@Serializable
data class SwarmUpdatePayload(
    val action: String? = null,
    val swarmId: String? = null,
    val message: OutboxEntry? = null,
    val activeSwarms: List<Swarm>? = null,
    val updatedAt: String? = null,
)

sealed interface SseEvent {
    data class OverviewUpdated(val overview: Overview) : SseEvent
    data class SessionUpdated(val payload: SessionUpdatePayload) : SseEvent
    data class SwarmUpdated(val payload: SwarmUpdatePayload) : SseEvent
    data class AlertReceived(val alert: AlertItem) : SseEvent
    data class AlertResolved(val alert: AlertItem) : SseEvent
    data class Heartbeat(val rawData: String) : SseEvent
    data class Unknown(val eventName: String, val rawData: String) : SseEvent

    companion object {
        fun decode(eventType: String?, data: String, json: Json = BridgeJson): Result<SseEvent> =
            runCatching {
                when (eventType?.trim()?.lowercase()) {
                    "overview" -> OverviewUpdated(json.decodeFromString<Overview>(data))
                    "session_update" -> SessionUpdated(json.decodeFromString<SessionUpdatePayload>(data))
                    "swarm_update" -> SwarmUpdated(json.decodeFromString<SwarmUpdatePayload>(data))
                    "alert" -> AlertReceived(json.decodeFromString<AlertItem>(data))
                    "alert_resolved" -> AlertResolved(json.decodeFromString<AlertItem>(data))
                    "heartbeat" -> Heartbeat(data)
                    else -> Unknown(eventType.orEmpty().ifBlank { "message" }, data)
                }
            }
    }
}

private fun JsonElement.toReadableTaskText(): String? = when (this) {
    is JsonPrimitive -> contentOrNull?.takeIf { it.isNotBlank() }
    is JsonObject -> {
        (this["title"] as? JsonPrimitive)?.contentOrNull
            ?: (this["summary"] as? JsonPrimitive)?.contentOrNull
            ?: (this["description"] as? JsonPrimitive)?.contentOrNull
            ?: toString()
    }
    else -> toString().takeIf { it.isNotBlank() }
}
