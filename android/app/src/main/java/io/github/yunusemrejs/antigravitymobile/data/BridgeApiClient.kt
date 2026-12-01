package io.github.yunusemrejs.antigravitymobile.data

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.withContext
import kotlin.coroutines.coroutineContext
import kotlinx.serialization.encodeToString
import okhttp3.ConnectionPool
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.sse.EventSource
import okhttp3.sse.EventSourceListener
import okhttp3.sse.EventSources
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

class UnauthorizedBridgeException(message: String = "Device token expired or revoked") :
    IOException(message)

class BridgeHttpException(val statusCode: Int, message: String) : IOException(message)

enum class StreamConnectionState {
    DISCONNECTED,
    CONNECTING,
    CONNECTED,
    RECONNECTING,
}

/**
 * OkHttp3 REST + Server-Sent Events (SSE) client for the Antigravity Mobile Bridge (`/api/v1/...`).
 *
 * Security invariants:
 * - Runtime [TransportSecurityInterceptor] rejects cleartext `http://` to any non-RFC1918 / non-loopback host.
 * - Authenticated requests send `Authorization: Bearer <token>` exclusively via HTTP headers.
 * - `DELETE /api/v1/sessions/:id` explicitly sends `X-Confirm-Delete: true`.
 */
class BridgeApiClient(
    private val json: kotlinx.serialization.json.Json = BridgeJson,
) {
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    private val transportSecurityInterceptor = Interceptor { chain ->
        val request = chain.request()
        val url = request.url
        if (url.scheme.equals("http", ignoreCase = true) &&
            !PairingUriParser.isCleartextAllowedHost(url.host)
        ) {
            throw IOException(
                "Blocked cleartext HTTP request to public host '${url.host}'; HTTPS is required"
            )
        }
        chain.proceed(request)
    }

    private data class CachedEtagEntry(
        val etag: String,
        val body: String,
    )

    private val etagCache = ConcurrentHashMap<String, CachedEtagEntry>()

    // OkHttp transparently negotiates and decompresses `Accept-Encoding: gzip` when the header
    // is not overridden manually, while ConnectionPool + HTTP/2 PING frames keep Cloudflare Tunnel
    // and 4G/5G NAT sockets alive without silent idle drops.
    private val restClient: OkHttpClient = OkHttpClient.Builder()
        .addInterceptor(transportSecurityInterceptor)
        .connectionPool(ConnectionPool(5, 5, TimeUnit.MINUTES))
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(20, TimeUnit.SECONDS)
        .pingInterval(20, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    // Server emits SSE `heartbeat` frames every 10s; a 35s readTimeout + 20s HTTP/2 pingInterval
    // detects dead cellular/Cloudflare NAT sockets quickly instead of hanging forever on a zombie stream.
    private val sseClient: OkHttpClient = restClient.newBuilder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(35, TimeUnit.SECONDS)
        .pingInterval(20, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    // Dedicated fail-fast client for QR pairing so unreachable LAN IPs never freeze re-scanning
    private val pairingClient: OkHttpClient = restClient.newBuilder()
        .connectTimeout(6, TimeUnit.SECONDS)
        .readTimeout(8, TimeUnit.SECONDS)
        .writeTimeout(8, TimeUnit.SECONDS)
        .callTimeout(10, TimeUnit.SECONDS)
        .retryOnConnectionFailure(false)
        .build()

    fun clearHttpCache() {
        etagCache.clear()
    }

    // -----------------------------------------------------------------------
    // Public Endpoints
    // -----------------------------------------------------------------------

    suspend fun getHealth(baseUrl: String): Result<HealthResponse> =
        executeJson(
            method = "GET",
            baseUrl = baseUrl,
            path = "/api/v1/health",
            token = null,
        )

    suspend fun exchangePairingCode(
        baseUrl: String,
        code: String,
        deviceName: String,
        platform: String = "android-native",
    ): Result<PairExchangeResponse> =
        executeJson(
            method = "POST",
            baseUrl = baseUrl,
            path = "/api/v1/pair/exchange",
            token = null,
            bodyJson = json.encodeToString(
                PairExchangeRequest(
                    code = code,
                    deviceName = deviceName,
                    platform = platform,
                )
            ),
            httpClient = pairingClient,
        )

    // -----------------------------------------------------------------------
    // Authenticated Dashboard & Sessions
    // -----------------------------------------------------------------------

    suspend fun getOverview(credentials: StoredCredentials): Result<Overview> =
        executeJson(
            method = "GET",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/overview",
            token = credentials.token,
        )

    suspend fun listSessions(
        credentials: StoredCredentials,
        limit: Int = 50,
        includeArchived: Boolean = true,
        status: String? = null,
        query: String? = null,
        projectId: String? = null,
        project: String? = null,
    ): Result<SessionsResponse> {
        val params = buildMap {
            put("limit", limit.coerceIn(1, 120).toString())
            put("includeArchived", includeArchived.toString())
            if (!status.isNullOrBlank() && status != "all") put("status", status)
            if (!query.isNullOrBlank()) put("q", query.trim())
            if (!projectId.isNullOrBlank() && !projectId.contains('/') && !projectId.contains('\\')) {
                put("projectId", projectId)
            }
            if (!project.isNullOrBlank()) {
                put("project", project.trim())
            }
        }
        return executeJson(
            method = "GET",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/sessions",
            queryParams = params,
            token = credentials.token,
        )
    }

    suspend fun createSession(
        credentials: StoredCredentials,
        request: CreateSessionRequest,
    ): Result<SessionMutationResponse> =
        executeJson(
            method = "POST",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/sessions",
            token = credentials.token,
            bodyJson = json.encodeToString(request),
        )

    suspend fun getSessionDetail(
        credentials: StoredCredentials,
        sessionId: String,
        maxEvents: Int = 40,
        before: Int? = null,
    ): Result<SessionDetailResponse> {
        val params = buildMap {
            put("maxEvents", maxEvents.toString())
            if (before != null) put("before", before.toString())
        }
        return executeJson(
            method = "GET",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/sessions/${encodeSegment(sessionId)}",
            queryParams = params,
            token = credentials.token,
        )
    }

    suspend fun updateSession(
        credentials: StoredCredentials,
        sessionId: String,
        patch: UpdateSessionRequest,
    ): Result<SessionMutationResponse> =
        executeJson(
            method = "PATCH",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/sessions/${encodeSegment(sessionId)}",
            token = credentials.token,
            bodyJson = json.encodeToString(patch),
        )

    suspend fun deleteSession(
        credentials: StoredCredentials,
        sessionId: String,
    ): Result<DeleteSessionResponse> =
        executeJson(
            method = "DELETE",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/sessions/${encodeSegment(sessionId)}",
            token = credentials.token,
            extraHeaders = mapOf("X-Confirm-Delete" to "true"),
        )

    suspend fun sendSessionPrompt(
        credentials: StoredCredentials,
        sessionId: String,
        prompt: String,
        model: String? = null,
        effort: String? = null,
    ): Result<SendPromptResponse> =
        executeJson(
            method = "POST",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/sessions/${encodeSegment(sessionId)}/prompt",
            token = credentials.token,
            bodyJson = json.encodeToString(SendPromptRequest(prompt = prompt, model = model, effort = effort)),
        )

    // -----------------------------------------------------------------------
    // Swarms
    // -----------------------------------------------------------------------

    suspend fun listSwarms(
        credentials: StoredCredentials,
        limit: Int = 30,
    ): Result<SwarmsResponse> =
        executeJson(
            method = "GET",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/swarms",
            queryParams = mapOf("limit" to limit.toString()),
            token = credentials.token,
        )

    suspend fun getSwarmDetail(
        credentials: StoredCredentials,
        swarmId: String,
        since: Int = 0,
        limit: Int = 120,
    ): Result<SwarmDetailResponse> =
        executeJson(
            method = "GET",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/swarms/${encodeSegment(swarmId)}",
            queryParams = mapOf(
                "since" to since.toString(),
                "limit" to limit.toString(),
            ),
            token = credentials.token,
        )

    suspend fun postSwarmMessage(
        credentials: StoredCredentials,
        swarmId: String,
        text: String,
        target: String = "coordinator",
        dispatchConversation: Boolean = true,
    ): Result<PostSwarmMessageResponse> =
        executeJson(
            method = "POST",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/swarms/${encodeSegment(swarmId)}/message",
            token = credentials.token,
            bodyJson = json.encodeToString(
                PostSwarmMessageRequest(
                    text = text,
                    target = target,
                    dispatchConversation = dispatchConversation,
                )
            ),
        )

    // -----------------------------------------------------------------------
    // Projects, Agents, Plugins, MCP, Devices, Alerts
    // -----------------------------------------------------------------------

    suspend fun listProjects(
        credentials: StoredCredentials,
        refresh: Boolean = false,
    ): Result<ProjectsResponse> =
        executeJson(
            method = "GET",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/projects",
            queryParams = if (refresh) mapOf("refresh" to "true") else emptyMap(),
            token = credentials.token,
        )

    suspend fun getProjectDiff(
        credentials: StoredCredentials,
        project: String,
    ): Result<WorkspaceDiffResponse> =
        executeJson(
            method = "GET",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/projects/diff",
            queryParams = mapOf("project" to project),
            token = credentials.token,
        )

    suspend fun getProjectFileDiff(
        credentials: StoredCredentials,
        project: String,
        file: String,
    ): Result<FileDiffResponse> =
        executeJson(
            method = "GET",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/projects/diff",
            queryParams = mapOf("project" to project, "file" to file),
            token = credentials.token,
        )

    suspend fun getSessionDiff(
        credentials: StoredCredentials,
        sessionId: String,
    ): Result<WorkspaceDiffResponse> =
        executeJson(
            method = "GET",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/sessions/${encodeSegment(sessionId)}/diff",
            token = credentials.token,
        )

    suspend fun getSessionFileDiff(
        credentials: StoredCredentials,
        sessionId: String,
        file: String,
    ): Result<FileDiffResponse> =
        executeJson(
            method = "GET",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/sessions/${encodeSegment(sessionId)}/diff",
            queryParams = mapOf("file" to file),
            token = credentials.token,
        )

    suspend fun listAgents(credentials: StoredCredentials): Result<AgentsResponse> =
        executeJson(
            method = "GET",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/agents",
            token = credentials.token,
        )

    suspend fun listPlugins(credentials: StoredCredentials): Result<PluginsResponse> =
        executeJson(
            method = "GET",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/plugins",
            token = credentials.token,
        )

    suspend fun listMcpServers(credentials: StoredCredentials): Result<McpServersResponse> =
        executeJson(
            method = "GET",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/mcp",
            token = credentials.token,
        )

    suspend fun refreshMcpServers(
        credentials: StoredCredentials,
        serverName: String? = null,
    ): Result<McpServersResponse> =
        executeJson(
            method = "POST",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/mcp/refresh",
            token = credentials.token,
            bodyJson = json.encodeToString(McpRefreshRequest(serverName = serverName)),
        )

    suspend fun listDevices(credentials: StoredCredentials): Result<DevicesResponse> =
        executeJson(
            method = "GET",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/devices",
            token = credentials.token,
        )

    suspend fun revokeDevice(
        credentials: StoredCredentials,
        deviceId: String,
    ): Result<RevokeDeviceResponse> =
        executeJson(
            method = "DELETE",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/devices/${encodeSegment(deviceId)}",
            token = credentials.token,
        )

    suspend fun listAlerts(
        credentials: StoredCredentials,
        limit: Int = 80,
    ): Result<AlertsResponse> =
        executeJson(
            method = "GET",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/alerts",
            queryParams = mapOf("limit" to limit.coerceIn(1, 200).toString()),
            token = credentials.token,
        )

    suspend fun getFilePreview(
        credentials: StoredCredentials,
        path: String,
        startLine: Int? = null,
        endLine: Int? = null,
    ): Result<FilePreviewResponse> {
        val params = buildMap {
            put("path", path)
            if (startLine != null && startLine > 0) put("startLine", startLine.toString())
            if (endLine != null && endLine > 0) put("endLine", endLine.toString())
        }
        return executeJson(
            method = "GET",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/files",
            queryParams = params,
            token = credentials.token,
        )
    }

    suspend fun fetchRawFileBytes(
        credentials: StoredCredentials,
        path: String,
    ): Result<ByteArray> = withContext(Dispatchers.IO) {
        var lastError: Throwable? = null
        for (attempt in 0..2) {
            val res = runCatching {
                val normalizedBase = PairingUriParser.normalizeBaseUrl(credentials.baseUrl).getOrThrow()
                val url = buildUrl(normalizedBase, "/api/v1/files/raw", mapOf("path" to path))
                val req = Request.Builder()
                    .url(url)
                    .header("Authorization", "Bearer ${credentials.token}")
                    .get()
                    .build()
                restClient.newCall(req).execute().use { response ->
                    if (response.code == 401) {
                        throw UnauthorizedBridgeException("Unauthorized (HTTP 401)")
                    }
                    if (!response.isSuccessful) {
                        throw BridgeHttpException(response.code, "Image load failed (HTTP ${response.code})")
                    }
                    response.body?.bytes() ?: ByteArray(0)
                }
            }
            if (res.isSuccess) return@withContext res
            val ex = res.exceptionOrNull()
            if (ex is CancellationException) throw ex
            lastError = ex
            val retryable = attempt < 2 && (ex is IOException || (ex is BridgeHttpException && isRetryableHttpCode(ex.statusCode)))
            if (!retryable) return@withContext res
            kotlinx.coroutines.delay(450L * (1L shl attempt))
        }
        Result.failure(lastError ?: IOException("Image load failed"))
    }

    suspend fun respondToAlert(
        credentials: StoredCredentials,
        alertId: String,
        request: AlertRespondRequest,
    ): Result<AlertRespondResponse> =
        executeJson(
            method = "POST",
            baseUrl = credentials.baseUrl,
            path = "/api/v1/alerts/${encodeSegment(alertId)}/respond",
            token = credentials.token,
            bodyJson = json.encodeToString(request),
            maxRetries = 3,
        )

    // -----------------------------------------------------------------------
    // Real-Time SSE EventSource (`/api/v1/stream`)
    // -----------------------------------------------------------------------

    fun openEventStream(
        credentials: StoredCredentials,
        onOpen: () -> Unit,
        onEvent: (SseEvent) -> Unit,
        onFailure: (Throwable?, Int?) -> Unit,
        onClosed: () -> Unit,
        lastEventId: String? = null,
        onEventId: (String) -> Unit = {},
    ): EventSource {
        val streamUrl = buildUrl(credentials.baseUrl, "/api/v1/stream", emptyMap())
        val reqBuilder = Request.Builder()
            .url(streamUrl)
            .header("Authorization", "Bearer ${credentials.token}")
            .header("Accept", "text/event-stream")
            .header("Cache-Control", "no-cache")
        if (!lastEventId.isNullOrBlank()) {
            reqBuilder.header("Last-Event-ID", lastEventId)
        }
        val request = reqBuilder.build()

        val listener = object : EventSourceListener() {
            override fun onOpen(eventSource: EventSource, response: Response) {
                onOpen()
            }

            override fun onEvent(
                eventSource: EventSource,
                id: String?,
                type: String?,
                data: String,
            ) {
                if (!id.isNullOrBlank()) {
                    onEventId(id)
                }
                if (data.isBlank()) return
                SseEvent.decode(type, data, json).onSuccess(onEvent)
            }

            override fun onClosed(eventSource: EventSource) {
                onClosed()
            }

            override fun onFailure(eventSource: EventSource, t: Throwable?, response: Response?) {
                onFailure(t, response?.code)
            }
        }

        return EventSources.createFactory(sseClient).newEventSource(request, listener)
    }

    // -----------------------------------------------------------------------
    // Internal HTTP Execution (with Flaky-5G Jittered Retry for Safe/Idempotent Calls)
    // -----------------------------------------------------------------------

    private fun isRetryableHttpCode(code: Int): Boolean =
        code == 408 || code == 502 || code == 503 || code == 504

    private suspend inline fun <reified T> executeJson(
        method: String,
        baseUrl: String,
        path: String,
        token: String?,
        queryParams: Map<String, String> = emptyMap(),
        bodyJson: String? = null,
        extraHeaders: Map<String, String> = emptyMap(),
        httpClient: OkHttpClient = restClient,
        maxRetries: Int = if (method == "GET") 2 else 0,
    ): Result<T> = withContext(Dispatchers.IO) {
        var lastError: Throwable? = null
        val totalAttempts = maxRetries.coerceIn(0, 4) + 1
        for (attempt in 0 until totalAttempts) {
            val result = runCatching {
                val normalizedBase = PairingUriParser.normalizeBaseUrl(baseUrl).getOrThrow()
                val url = buildUrl(normalizedBase, path, queryParams)
                val requestBody = when {
                    bodyJson != null -> bodyJson.toRequestBody(jsonMediaType)
                    method == "POST" || method == "PATCH" || method == "PUT" -> "{}".toRequestBody(jsonMediaType)
                    else -> null
                }

                val builder = Request.Builder()
                    .url(url)
                    .header("Accept", "application/json")
                    .method(method, requestBody)

                if (!token.isNullOrBlank()) {
                    builder.header("Authorization", "Bearer $token")
                }
                val cachedEntry = if (method == "GET") etagCache[url] else null
                if (cachedEntry != null) {
                    builder.header("If-None-Match", cachedEntry.etag)
                }
                for ((k, v) in extraHeaders) {
                    builder.header(k, v)
                }

                if (method != "GET") {
                    etagCache.clear()
                }

                val call = httpClient.newCall(builder.build())
                val cancelHandle = coroutineContext[Job]?.invokeOnCompletion { cause ->
                    if (cause is CancellationException) {
                        call.cancel()
                    }
                }
                try {
                    call.execute().use { response ->
                        if (response.code == 304 && cachedEntry != null) {
                            return@use json.decodeFromString<T>(cachedEntry.body)
                        }
                        val rawBody = response.body?.string().orEmpty()
                        if (response.code == 401) {
                            etagCache.clear()
                            val serverMsg = parseErrorMessage(rawBody)
                            throw UnauthorizedBridgeException(serverMsg ?: "Unauthorized (HTTP 401)")
                        }
                        if (!response.isSuccessful) {
                            val serverMsg = parseErrorMessage(rawBody)
                            throw BridgeHttpException(
                                response.code,
                                serverMsg ?: "Bridge request failed (HTTP ${response.code})",
                            )
                        }
                        if (method == "GET") {
                            val responseEtag = response.header("ETag")
                            if (!responseEtag.isNullOrBlank() && rawBody.isNotBlank()) {
                                if (etagCache.size > 48) etagCache.clear()
                                etagCache[url] = CachedEtagEntry(responseEtag, rawBody)
                            }
                        }
                        json.decodeFromString<T>(rawBody)
                    }
                } finally {
                    cancelHandle?.dispose()
                }
            }
            if (result.isSuccess) return@withContext result
            val ex = result.exceptionOrNull()
            if (ex is CancellationException) throw ex
            lastError = ex
            val canRetry = attempt + 1 < totalAttempts && (
                ex is IOException ||
                    (ex is BridgeHttpException && isRetryableHttpCode(ex.statusCode))
                )
            if (!canRetry) {
                return@withContext result
            }
            val backoffMs = (450L * (1L shl attempt)) + kotlin.random.Random.nextLong(80L, 280L)
            kotlinx.coroutines.delay(backoffMs)
        }
        Result.failure(lastError ?: IOException("Bridge request failed"))
    }

    private fun parseErrorMessage(rawBody: String): String? {
        if (rawBody.isBlank()) return null
        return runCatching {
            val err = json.decodeFromString<ApiErrorResponse>(rawBody)
            err.error ?: err.message
        }.getOrNull()
    }

    private fun buildUrl(
        baseUrl: String,
        path: String,
        queryParams: Map<String, String>,
    ): String {
        val cleanBase = baseUrl.trimEnd('/')
        val cleanPath = if (path.startsWith("/")) path else "/$path"
        val httpUrl = "$cleanBase$cleanPath".toHttpUrlOrNull()
            ?: throw IllegalArgumentException("Invalid bridge endpoint URL: $cleanBase$cleanPath")
        if (queryParams.isEmpty()) return httpUrl.toString()
        val builder = httpUrl.newBuilder()
        for ((key, value) in queryParams) {
            builder.addQueryParameter(key, value)
        }
        return builder.build().toString()
    }

    private fun encodeSegment(value: String): String =
        java.net.URLEncoder.encode(value, "UTF-8").replace("+", "%20")
}
