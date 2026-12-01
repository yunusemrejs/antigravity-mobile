package io.github.yunusemrejs.antigravitymobile.ui.viewmodel

import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import androidx.compose.runtime.Immutable
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import io.github.yunusemrejs.antigravitymobile.data.AgentInfo
import io.github.yunusemrejs.antigravitymobile.data.AlertItem
import io.github.yunusemrejs.antigravitymobile.data.AlertRespondRequest
import io.github.yunusemrejs.antigravitymobile.data.BridgeApiClient
import io.github.yunusemrejs.antigravitymobile.data.CreateSessionRequest
import io.github.yunusemrejs.antigravitymobile.data.FileDiffResponse
import io.github.yunusemrejs.antigravitymobile.data.FilePreviewResponse
import io.github.yunusemrejs.antigravitymobile.data.McpServer
import io.github.yunusemrejs.antigravitymobile.data.ModelCatalogEntry
import io.github.yunusemrejs.antigravitymobile.data.Overview
import io.github.yunusemrejs.antigravitymobile.data.WorkspaceDiffResponse
import io.github.yunusemrejs.antigravitymobile.data.PairedDevice
import io.github.yunusemrejs.antigravitymobile.data.PairingPayload
import io.github.yunusemrejs.antigravitymobile.data.PairingUriParser
import io.github.yunusemrejs.antigravitymobile.data.PluginInfo
import io.github.yunusemrejs.antigravitymobile.data.ProjectInfo
import io.github.yunusemrejs.antigravitymobile.data.SecureTokenStore
import io.github.yunusemrejs.antigravitymobile.data.Session
import io.github.yunusemrejs.antigravitymobile.data.SessionDetailResponse
import io.github.yunusemrejs.antigravitymobile.data.SkillInfo
import io.github.yunusemrejs.antigravitymobile.data.SseEvent
import io.github.yunusemrejs.antigravitymobile.data.StoredCredentials
import io.github.yunusemrejs.antigravitymobile.data.StreamConnectionState
import io.github.yunusemrejs.antigravitymobile.data.Swarm
import io.github.yunusemrejs.antigravitymobile.data.SwarmDetailResponse
import io.github.yunusemrejs.antigravitymobile.data.TranscriptEvent
import io.github.yunusemrejs.antigravitymobile.data.UnauthorizedBridgeException
import io.github.yunusemrejs.antigravitymobile.data.UpdateSessionRequest
import io.github.yunusemrejs.antigravitymobile.data.WarmStartCache
import io.github.yunusemrejs.antigravitymobile.service.AntigravityMonitorService
import io.github.yunusemrejs.antigravitymobile.ui.components.DEFAULT_ANTIGRAVITY_MODELS
import io.github.yunusemrejs.antigravitymobile.ui.components.DEFAULT_ANTIGRAVITY_MODEL_ID
import io.github.yunusemrejs.antigravitymobile.ui.components.composeModelId
import io.github.yunusemrejs.antigravitymobile.ui.components.splitModelAndEffort
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import okhttp3.sse.EventSource
import java.time.Instant

enum class AppSurface {
    CHAT,
    PROJECT_WORKSPACE,
    SWARMS,
    AGENTS,
    CONTROL,
}

enum class SessionFilter(val label: String) {
    ALL("All"),
    RUNNING("Running"),
    PINNED("Pinned"),
    STARRED("Starred"),
    ARCHIVED("Archived"),
}

@Immutable
data class AntigravityUiState(
    val credentials: StoredCredentials? = null,
    val isPairing: Boolean = false,
    val pairingError: String? = null,
    val pairingAttemptId: Long = 0L,

    val streamState: StreamConnectionState = StreamConnectionState.DISCONNECTED,
    val isRefreshing: Boolean = false,
    val bannerMessage: String? = null,
    val errorMessage: String? = null,

    // Navigation & Composer Preferences (ChatGPT Mobile Chat-First Architecture)
    val activeSurface: AppSurface = AppSurface.CHAT,
    val selectedModel: String = DEFAULT_ANTIGRAVITY_MODEL_ID,
    val composerProject: ProjectInfo? = null,
    val sessionReturnProject: ProjectInfo? = null,

    // Theme & Monitor settings
    val darkTheme: Boolean = true,
    val dynamicColor: Boolean = false,
    val backgroundMonitorActive: Boolean = true,

    // Overview
    val overview: Overview? = null,

    // Sessions & Active Chat
    val sessions: List<Session> = emptyList(),
    val sessionFilter: SessionFilter = SessionFilter.ALL,
    val sessionSearch: String = "",
    val selectedSessionId: String? = null,
    val selectedSessionDetail: SessionDetailResponse? = null,
    val optimisticMessages: List<TranscriptEvent> = emptyList(),
    val activeContinuationNote: String? = null,
    val isLoadingSessionDetail: Boolean = false,
    val isLoadingOlderEvents: Boolean = false,
    val isSendingPrompt: Boolean = false,

    // Project Drill-Down
    val selectedProject: ProjectInfo? = null,
    val projectSessions: List<Session> = emptyList(),
    val isLoadingProjectSessions: Boolean = false,

    // Workspace File-by-File Git Diff Viewer
    val diffSheetVisible: Boolean = false,
    val diffTitle: String = "",
    val diffProjectQuery: String? = null,
    val diffSessionId: String? = null,
    val workspaceDiff: WorkspaceDiffResponse? = null,
    val isLoadingDiff: Boolean = false,
    val diffError: String? = null,
    val expandedDiffFiles: Set<String> = emptySet(),
    val fileDiffCache: Map<String, FileDiffResponse> = emptyMap(),
    val loadingDiffFiles: Set<String> = emptySet(),

    // In-app File & Image Viewer sheet
    val filePreviewVisible: Boolean = false,
    val filePreviewTitle: String = "",
    val filePreviewPath: String = "",
    val filePreviewResponse: FilePreviewResponse? = null,
    val filePreviewImageBytes: ByteArray? = null,
    val isLoadingFilePreview: Boolean = false,
    val filePreviewError: String? = null,

    // Swarms
    val swarms: List<Swarm> = emptyList(),
    val selectedSwarmId: String? = null,
    val selectedSwarmDetail: SwarmDetailResponse? = null,
    val isLoadingSwarmDetail: Boolean = false,
    val isSendingSwarmMessage: Boolean = false,

    // Projects & Agents
    val projects: List<ProjectInfo> = emptyList(),
    val agents: List<AgentInfo> = emptyList(),

    // Control: Plugins, MCP, Devices, Alerts
    val plugins: List<PluginInfo> = emptyList(),
    val standaloneSkills: List<SkillInfo> = emptyList(),
    val mcpServers: List<McpServer> = emptyList(),
    val isRefreshingMcp: Boolean = false,
    val devices: List<PairedDevice> = emptyList(),
    val currentDeviceId: String? = null,
    val maxPairedDevices: Int = 3,
    val alerts: List<AlertItem> = emptyList(),
    val respondingAlertIds: Set<String> = emptySet(),
) {
    val isPaired: Boolean
        get() = credentials != null

    val pendingActionAlerts: List<AlertItem>
        get() = alerts.filter { it.isPendingAction }

    val availableModels: List<ModelCatalogEntry>
        get() = overview?.models?.takeIf { it.isNotEmpty() } ?: DEFAULT_ANTIGRAVITY_MODELS

    val sidebarFilteredProjects: List<ProjectInfo>
        get() {
            val q = sessionSearch.trim().lowercase()
            if (q.isEmpty()) return projects
            return projects.filter { project ->
                project.name.lowercase().contains(q) ||
                    project.branch.orEmpty().lowercase().contains(q)
            }
        }

    val filteredSessions: List<Session>
        get() {
            val q = sessionSearch.trim().lowercase()
            return sessions.filter { session ->
                val matchesFilter = when (sessionFilter) {
                    SessionFilter.ALL -> !session.archived
                    SessionFilter.RUNNING -> session.status == "running" && !session.archived
                    SessionFilter.PINNED -> session.pinned && !session.archived
                    SessionFilter.STARRED -> session.starred && !session.archived
                    SessionFilter.ARCHIVED -> session.archived
                }
                val matchesQuery = q.isEmpty() ||
                    session.title.lowercase().contains(q) ||
                    session.projectName.orEmpty().lowercase().contains(q) ||
                    session.model.orEmpty().lowercase().contains(q) ||
                    session.tags.any { it.lowercase().contains(q) }
                matchesFilter && matchesQuery
            }
        }
}

class AntigravityViewModel(application: Application) : AndroidViewModel(application) {
    private val tokenStore = SecureTokenStore(application)
    private val warmCache = WarmStartCache(application)
    private val api = BridgeApiClient()
    private val prefs = application.getSharedPreferences("agm_prefs", Context.MODE_PRIVATE)

    private val _uiState = MutableStateFlow(
        AntigravityUiState(
            backgroundMonitorActive = prefs.getBoolean("background_monitor_enabled", true),
        )
    )
    val uiState: StateFlow<AntigravityUiState> = _uiState.asStateFlow()

    private var activeEventSource: EventSource? = null
    private var reconnectJob: Job? = null
    private var pairingJob: Job? = null
    private var continuationPollJob: Job? = null
    private var silentSessionRefreshJob: Job? = null
    private var silentSessionsListJob: Job? = null
    private var reconnectAttempt: Int = 0
    @Volatile
    private var lastSseActivityMs: Long = 0L
    @Volatile
    private var lastSseEventId: String? = null
    @Volatile
    private var hasConnectedStreamOnce: Boolean = false
    private var networkCallbackRegistered: Boolean = false
    private val connectivityManager: ConnectivityManager? =
        application.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            viewModelScope.launch {
                val creds = _uiState.value.credentials ?: return@launch
                val stale = System.currentTimeMillis() - lastSseActivityMs > 15_000L
                if (_uiState.value.streamState != StreamConnectionState.CONNECTED || stale) {
                    reconnectAttempt = 0
                    startStream(creds)
                    refreshAll()
                }
            }
        }
    }

    init {
        AntigravityMonitorService.ensureChannels(application)
        runCatching {
            connectivityManager?.registerDefaultNetworkCallback(networkCallback)
            networkCallbackRegistered = true
        }
        val saved = tokenStore.load()
        if (saved != null) {
            val cached = warmCache.load()
            _uiState.update {
                it.copy(
                    credentials = saved,
                    currentDeviceId = saved.deviceId,
                    overview = cached?.overview,
                    sessions = cached?.sessions.orEmpty(),
                    swarms = cached?.overview?.activeSwarms.orEmpty(),
                )
            }
            connectAndHydrate(saved)
        }
    }

    // -----------------------------------------------------------------------
    // Pairing & Deep Links
    // -----------------------------------------------------------------------

    fun handleIncomingPairingUri(rawUri: String) {
        PairingUriParser.parse(rawUri)
            .onSuccess { payload -> pairWithPayload(payload) }
            .onFailure { err ->
                _uiState.update {
                    it.copy(
                        isPairing = false,
                        pairingError = err.message ?: "Invalid pairing link",
                        pairingAttemptId = it.pairingAttemptId + 1L,
                    )
                }
            }
    }

    fun cancelPairing() {
        pairingJob?.cancel()
        pairingJob = null
        _uiState.update {
            it.copy(
                isPairing = false,
                pairingError = null,
                pairingAttemptId = it.pairingAttemptId + 1L,
            )
        }
    }

    fun pairWithPayload(payload: PairingPayload) {
        // Cancel any lingering slow/stale pairing request so scanning a second QR always works immediately
        pairingJob?.cancel()
        val attemptId = _uiState.value.pairingAttemptId + 1L
        pairingJob = viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isPairing = true,
                    pairingError = null,
                    pairingAttemptId = attemptId,
                )
            }
            val deviceLabel = buildDeviceDisplayName()
            api.exchangePairingCode(
                baseUrl = payload.baseUrl,
                code = payload.code,
                deviceName = deviceLabel,
                platform = "android-native",
            ).onSuccess { res ->
                if (!res.ok || res.token.isBlank()) {
                    _uiState.update {
                        it.copy(
                            isPairing = false,
                            pairingError = res.error ?: "Bridge rejected pairing code",
                            pairingAttemptId = it.pairingAttemptId + 1L,
                        )
                    }
                    return@onSuccess
                }
                val creds = StoredCredentials(
                    baseUrl = payload.baseUrl,
                    token = res.token,
                    deviceId = res.deviceId,
                    hostName = res.hostName.ifBlank { payload.hostName ?: "Antigravity Host" },
                    fingerprint = res.fingerprint ?: payload.fingerprint,
                )
                tokenStore.save(creds)
                _uiState.update {
                    it.copy(
                        credentials = creds,
                        currentDeviceId = creds.deviceId,
                        isPairing = false,
                        pairingError = null,
                        pairingAttemptId = it.pairingAttemptId + 1L,
                        bannerMessage = "Paired with ${creds.hostName}",
                    )
                }
                connectAndHydrate(creds)
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isPairing = false,
                        pairingError = err.message ?: "Unable to connect to Antigravity bridge",
                        pairingAttemptId = it.pairingAttemptId + 1L,
                    )
                }
            }
        }
    }

    fun pairManually(baseUrl: String, code: String) {
        val normalizedUrl = PairingUriParser.normalizeBaseUrl(baseUrl).getOrElse { err ->
            _uiState.update {
                it.copy(
                    pairingError = err.message,
                    pairingAttemptId = it.pairingAttemptId + 1L,
                )
            }
            return
        }
        val normalizedCode = PairingUriParser.normalizePairingCode(code).getOrElse { err ->
            _uiState.update {
                it.copy(
                    pairingError = err.message,
                    pairingAttemptId = it.pairingAttemptId + 1L,
                )
            }
            return
        }
        pairWithPayload(PairingPayload(baseUrl = normalizedUrl, code = normalizedCode))
    }

    fun clearPairingError() {
        _uiState.update {
            it.copy(
                pairingError = null,
                pairingAttemptId = it.pairingAttemptId + 1L,
            )
        }
    }

    fun dismissMessages() {
        _uiState.update { it.copy(bannerMessage = null, errorMessage = null) }
    }

    fun unpair() {
        continuationPollJob?.cancel()
        stopStream()
        if (_uiState.value.backgroundMonitorActive) {
            AntigravityMonitorService.stopMonitor(getApplication())
        }
        api.clearHttpCache()
        warmCache.clear()
        tokenStore.clear()
        lastSseEventId = null
        hasConnectedStreamOnce = false
        _uiState.value = AntigravityUiState(
            darkTheme = _uiState.value.darkTheme,
            dynamicColor = _uiState.value.dynamicColor,
        )
    }

    // -----------------------------------------------------------------------
    // Theme & Monitor Service Toggles
    // -----------------------------------------------------------------------

    fun toggleDarkTheme() {
        _uiState.update { it.copy(darkTheme = !it.darkTheme) }
    }

    fun toggleDynamicColor() {
        _uiState.update { it.copy(dynamicColor = !it.dynamicColor) }
    }

    fun ensureBackgroundMonitorIfEnabled() {
        val creds = _uiState.value.credentials ?: return
        if (!_uiState.value.backgroundMonitorActive) return
        val app = getApplication<Application>()
        if (!AntigravityMonitorService.hasNotificationPermission(app)) return
        if (!AntigravityMonitorService.isRunning) {
            AntigravityMonitorService.startMonitor(app, creds.hostName)
        }
    }

    fun toggleBackgroundMonitor() {
        val creds = _uiState.value.credentials ?: return
        val next = !_uiState.value.backgroundMonitorActive
        prefs.edit().putBoolean("background_monitor_enabled", next).apply()
        if (next) {
            AntigravityMonitorService.startMonitor(getApplication(), creds.hostName)
        } else {
            AntigravityMonitorService.stopMonitor(getApplication())
        }
        _uiState.update { it.copy(backgroundMonitorActive = next) }
    }

    // -----------------------------------------------------------------------
    // Data Refresh & Hydration
    // -----------------------------------------------------------------------

    fun refreshAll(forceProjectsRefresh: Boolean = false) {
        val creds = _uiState.value.credentials ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(isRefreshing = true, errorMessage = null) }
            try {
                coroutineScope {
                    val overviewJob = async(Dispatchers.IO) { api.getOverview(creds) }
                    val sessionsJob = async(Dispatchers.IO) { api.listSessions(creds, limit = 100, includeArchived = true) }
                    val swarmsJob = async(Dispatchers.IO) { api.listSwarms(creds, limit = 30) }
                    val projectsJob = async(Dispatchers.IO) { api.listProjects(creds, refresh = forceProjectsRefresh) }
                    val agentsJob = async(Dispatchers.IO) { api.listAgents(creds) }
                    val pluginsJob = async(Dispatchers.IO) { api.listPlugins(creds) }
                    val mcpJob = async(Dispatchers.IO) { api.listMcpServers(creds) }
                    val devicesJob = async(Dispatchers.IO) { api.listDevices(creds) }
                    val alertsJob = async(Dispatchers.IO) { api.listAlerts(creds, limit = 80) }

                    val overviewRes = overviewJob.await()
                    val sessionsRes = sessionsJob.await()
                    val swarmsRes = swarmsJob.await()
                    val projectsRes = projectsJob.await()
                    val agentsRes = agentsJob.await()
                    val pluginsRes = pluginsJob.await()
                    val mcpRes = mcpJob.await()
                    val devicesRes = devicesJob.await()
                    val alertsRes = alertsJob.await()

                    val anyUnauthorized = listOf(
                        overviewRes, sessionsRes, swarmsRes, projectsRes,
                        agentsRes, pluginsRes, mcpRes, devicesRes, alertsRes,
                    ).any { it.exceptionOrNull() is UnauthorizedBridgeException }

                    if (anyUnauthorized) {
                        handleUnauthorizedRevocation()
                        return@coroutineScope
                    }

                    val nextOverview = overviewRes.getOrNull() ?: _uiState.value.overview
                    val nextSessions = sessionsRes.getOrNull()?.sessions ?: _uiState.value.sessions
                    warmCache.save(nextOverview, nextSessions)

                    _uiState.update { current ->
                        current.copy(
                            isRefreshing = false,
                            overview = nextOverview,
                            sessions = nextSessions,
                            swarms = swarmsRes.getOrNull()?.swarms ?: current.swarms,
                            projects = projectsRes.getOrNull()?.projects ?: current.projects,
                            agents = agentsRes.getOrNull()?.agents ?: current.agents,
                            plugins = pluginsRes.getOrNull()?.plugins ?: current.plugins,
                            standaloneSkills = pluginsRes.getOrNull()?.standaloneSkills ?: current.standaloneSkills,
                            mcpServers = mcpRes.getOrNull()?.servers ?: current.mcpServers,
                            devices = devicesRes.getOrNull()?.devices ?: current.devices,
                            currentDeviceId = devicesRes.getOrNull()?.currentDeviceId ?: current.currentDeviceId,
                            maxPairedDevices = devicesRes.getOrNull()?.maxPairedDevices ?: current.maxPairedDevices,
                            alerts = alertsRes.getOrNull()?.alerts ?: current.alerts,
                            errorMessage = overviewRes.exceptionOrNull()?.message,
                        )
                    }
                }
            } finally {
                _uiState.update { it.copy(isRefreshing = false) }
            }
        }
    }

    // -----------------------------------------------------------------------
    // Surface Navigation & Composer Selection
    // -----------------------------------------------------------------------

    fun selectSurface(surface: AppSurface) {
        if (surface != AppSurface.SWARMS && _uiState.value.selectedSwarmId != null) {
            closeSwarmDetail()
        }
        _uiState.update { current ->
            current.copy(activeSurface = surface)
        }
    }

    fun setSelectedModel(model: String) {
        val catalog = _uiState.value.availableModels
        val split = splitModelAndEffort(model, catalog)
        val resolved = composeModelId(split.baseId, split.effort, catalog)
        _uiState.update { it.copy(selectedModel = resolved) }
    }

    fun setComposerProject(project: ProjectInfo?) {
        _uiState.update { it.copy(composerProject = project) }
    }

    // -----------------------------------------------------------------------
    // File-by-File Git Diff Viewer
    // -----------------------------------------------------------------------

    fun openProjectDiff(project: ProjectInfo) {
        val creds = _uiState.value.credentials ?: return
        val query = project.path.ifBlank { project.name }
        _uiState.update {
            it.copy(
                diffSheetVisible = true,
                diffTitle = project.name,
                diffProjectQuery = query,
                diffSessionId = null,
                workspaceDiff = null,
                isLoadingDiff = true,
                diffError = null,
                expandedDiffFiles = emptySet(),
                fileDiffCache = emptyMap(),
                loadingDiffFiles = emptySet(),
            )
        }
        viewModelScope.launch {
            api.getProjectDiff(creds, query)
                .onSuccess { res ->
                    _uiState.update { it.copy(workspaceDiff = res, isLoadingDiff = false, diffError = null) }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(isLoadingDiff = false, diffError = err.message ?: "Unable to load git changes")
                    }
                }
        }
    }

    fun openSessionDiff(sessionId: String, title: String = "Workspace") {
        val creds = _uiState.value.credentials ?: return
        _uiState.update {
            it.copy(
                diffSheetVisible = true,
                diffTitle = title,
                diffProjectQuery = null,
                diffSessionId = sessionId,
                workspaceDiff = null,
                isLoadingDiff = true,
                diffError = null,
                expandedDiffFiles = emptySet(),
                fileDiffCache = emptyMap(),
                loadingDiffFiles = emptySet(),
            )
        }
        viewModelScope.launch {
            api.getSessionDiff(creds, sessionId)
                .onSuccess { res ->
                    _uiState.update { it.copy(workspaceDiff = res, isLoadingDiff = false, diffError = null) }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(isLoadingDiff = false, diffError = err.message ?: "Unable to load git changes")
                    }
                }
        }
    }

    fun refreshWorkspaceDiff() {
        val st = _uiState.value
        val creds = st.credentials ?: return
        val projectQuery = st.diffProjectQuery
        val sessionId = st.diffSessionId
        if (projectQuery == null && sessionId == null) return

        _uiState.update {
            it.copy(
                isLoadingDiff = true,
                diffError = null,
                fileDiffCache = emptyMap(),
                loadingDiffFiles = emptySet(),
            )
        }
        viewModelScope.launch {
            val res = if (projectQuery != null) {
                api.getProjectDiff(creds, projectQuery)
            } else {
                api.getSessionDiff(creds, sessionId!!)
            }
            res.onSuccess { summary ->
                _uiState.update { it.copy(workspaceDiff = summary, isLoadingDiff = false, diffError = null) }
                // Re-fetch any currently expanded file diffs so they stay fresh
                val expanded = _uiState.value.expandedDiffFiles.toList()
                for (relPath in expanded) {
                    loadSingleFileDiff(relPath)
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(isLoadingDiff = false, diffError = err.message ?: "Unable to refresh git changes")
                }
            }
        }
    }

    fun toggleDiffFile(relPath: String) {
        val currentlyExpanded = relPath in _uiState.value.expandedDiffFiles
        if (currentlyExpanded) {
            _uiState.update { it.copy(expandedDiffFiles = it.expandedDiffFiles - relPath) }
            return
        }
        _uiState.update { it.copy(expandedDiffFiles = it.expandedDiffFiles + relPath) }
        if (relPath !in _uiState.value.fileDiffCache && relPath !in _uiState.value.loadingDiffFiles) {
            loadSingleFileDiff(relPath)
        }
    }

    private fun loadSingleFileDiff(relPath: String) {
        val st = _uiState.value
        val creds = st.credentials ?: return
        val projectQuery = st.diffProjectQuery
        val sessionId = st.diffSessionId
        if (projectQuery == null && sessionId == null) return

        _uiState.update { it.copy(loadingDiffFiles = it.loadingDiffFiles + relPath) }
        viewModelScope.launch {
            val res = if (projectQuery != null) {
                api.getProjectFileDiff(creds, projectQuery, relPath)
            } else {
                api.getSessionFileDiff(creds, sessionId!!, relPath)
            }
            res.onSuccess { fileDiff ->
                _uiState.update { current ->
                    current.copy(
                        fileDiffCache = current.fileDiffCache + (relPath to fileDiff),
                        loadingDiffFiles = current.loadingDiffFiles - relPath,
                    )
                }
            }.onFailure { err ->
                _uiState.update { current ->
                    current.copy(
                        fileDiffCache = current.fileDiffCache + (
                            relPath to FileDiffResponse(
                                ok = false,
                                path = relPath,
                                error = err.message ?: "Failed to load file diff",
                            )
                        ),
                        loadingDiffFiles = current.loadingDiffFiles - relPath,
                    )
                }
            }
        }
    }

    fun closeDiffViewer() {
        _uiState.update { it.copy(diffSheetVisible = false) }
    }

    // -----------------------------------------------------------------------
    // In-App File & Image Preview Viewer (`file://`, local paths, inline images)
    // -----------------------------------------------------------------------

    private val inlineImageCache = object : LinkedHashMap<String, ByteArray>(16, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, ByteArray>?): Boolean = size > 12
    }

    suspend fun loadInlineImageBytes(rawTarget: String): ByteArray? {
        val creds = _uiState.value.credentials ?: return null
        val clean = rawTarget.trim()
        if (clean.isEmpty()) return null
        synchronized(inlineImageCache) {
            inlineImageCache[clean]?.let { return it }
        }
        val fetched = api.fetchRawFileBytes(creds, clean).getOrNull() ?: return null
        if (fetched.isNotEmpty()) {
            synchronized(inlineImageCache) {
                inlineImageCache[clean] = fetched
            }
        }
        return fetched
    }

    fun openFilePreview(rawTarget: String, displayLabel: String = "") {
        val creds = _uiState.value.credentials ?: return
        val trimmed = rawTarget.trim()
        if (trimmed.isEmpty()) return
        val fallbackName = displayLabel.ifBlank {
            trimmed.substringBefore('#').substringAfterLast('/').ifBlank { "File" }
        }
        _uiState.update {
            it.copy(
                filePreviewVisible = true,
                filePreviewTitle = fallbackName,
                filePreviewPath = trimmed,
                filePreviewResponse = null,
                filePreviewImageBytes = null,
                isLoadingFilePreview = true,
                filePreviewError = null,
            )
        }
        viewModelScope.launch {
            api.getFilePreview(creds, trimmed)
                .onSuccess { res ->
                    if (res.kind == "image") {
                        val imgBytes = loadInlineImageBytes(res.path.ifBlank { trimmed })
                        _uiState.update {
                            it.copy(
                                filePreviewResponse = res,
                                filePreviewImageBytes = imgBytes,
                                isLoadingFilePreview = false,
                                filePreviewError = if (imgBytes == null && res.mimeType != "image/svg+xml") {
                                    "Could not load image from host."
                                } else {
                                    null
                                },
                            )
                        }
                    } else {
                        _uiState.update {
                            it.copy(
                                filePreviewResponse = res,
                                isLoadingFilePreview = false,
                                filePreviewError = null,
                            )
                        }
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isLoadingFilePreview = false,
                            filePreviewError = err.message ?: "Unable to open file preview",
                        )
                    }
                }
        }
    }

    fun closeFilePreview() {
        _uiState.update {
            it.copy(
                filePreviewVisible = false,
                filePreviewImageBytes = null,
            )
        }
    }

    fun startNewChat(project: ProjectInfo? = null) {
        continuationPollJob?.cancel()
        continuationPollJob = null
        silentSessionRefreshJob?.cancel()
        silentSessionRefreshJob = null
        _uiState.update { current ->
            current.copy(
                activeSurface = AppSurface.CHAT,
                selectedSessionId = null,
                selectedSessionDetail = null,
                optimisticMessages = emptyList(),
                activeContinuationNote = null,
                isLoadingSessionDetail = false,
                isLoadingOlderEvents = false,
                sessionReturnProject = null,
                composerProject = project,
            )
        }
    }

    fun openSwarmFromSession(swarmId: String) {
        continuationPollJob?.cancel()
        continuationPollJob = null
        _uiState.update {
            it.copy(
                activeSurface = AppSurface.SWARMS,
                selectedSessionId = null,
                selectedSessionDetail = null,
                optimisticMessages = emptyList(),
                activeContinuationNote = null,
                isLoadingOlderEvents = false,
                sessionReturnProject = null,
            )
        }
        selectSwarm(swarmId)
    }

    // -----------------------------------------------------------------------
    // Project Drill-Down (`Projects -> Project Workspace -> Session Chat`)
    // -----------------------------------------------------------------------

    fun openProject(project: ProjectInfo) {
        val creds = _uiState.value.credentials ?: return
        continuationPollJob?.cancel()
        continuationPollJob = null
        val localMatches = matchSessionsForProject(_uiState.value.sessions, project)
            .ifEmpty { project.sessionsPreview }

        _uiState.update {
            it.copy(
                activeSurface = AppSurface.PROJECT_WORKSPACE,
                selectedProject = project,
                projectSessions = localMatches,
                isLoadingProjectSessions = true,
                selectedSessionId = null,
                selectedSessionDetail = null,
                sessionReturnProject = null,
                errorMessage = null,
            )
        }

        val projectQuery = project.projectId?.takeIf { isValidProjectUuid(it) }
            ?: project.path.takeIf { it.isNotBlank() }
            ?: project.name

        viewModelScope.launch {
            api.listSessions(
                credentials = creds,
                limit = 120,
                includeArchived = true,
                project = projectQuery,
            ).onSuccess { res ->
                val merged = res.sessions.ifEmpty {
                    matchSessionsForProject(_uiState.value.sessions, project)
                }
                _uiState.update { current ->
                    if (current.selectedProject?.id != project.id) current
                    else current.copy(
                        projectSessions = merged,
                        isLoadingProjectSessions = false,
                    )
                }
            }.onFailure { err ->
                handleApiFailure(err, "Failed to load project sessions")
                _uiState.update { it.copy(isLoadingProjectSessions = false) }
            }
        }
    }

    fun closeProject() {
        _uiState.update {
            it.copy(
                activeSurface = AppSurface.CHAT,
                selectedProject = null,
                composerProject = null,
                projectSessions = emptyList(),
                isLoadingProjectSessions = false,
            )
        }
    }

    // -----------------------------------------------------------------------
    // Sessions Actions & Live Chat Continuation
    // -----------------------------------------------------------------------

    fun setSessionFilter(filter: SessionFilter) {
        _uiState.update { it.copy(sessionFilter = filter) }
    }

    fun setSessionSearch(query: String) {
        _uiState.update { it.copy(sessionSearch = query) }
    }

    private fun eventStableKey(event: TranscriptEvent): String =
        "${event.conversationId.orEmpty()}|${event.stepIndex}|${event.role}|${event.timestamp.orEmpty()}|${event.text.hashCode()}"

    fun openSession(
        sessionId: String,
        silent: Boolean = false,
        fromProject: ProjectInfo? = null,
    ) {
        val creds = _uiState.value.credentials ?: return
        val switchingSession = _uiState.value.selectedSessionId != sessionId
        if (switchingSession) {
            continuationPollJob?.cancel()
            silentSessionRefreshJob?.cancel()
        }
        _uiState.update { current ->
            val resolvedReturnProject = when {
                fromProject != null -> fromProject
                silent -> current.sessionReturnProject
                switchingSession -> null
                else -> current.sessionReturnProject
            }
            current.copy(
                activeSurface = AppSurface.CHAT,
                selectedSessionId = sessionId,
                selectedSessionDetail = if (switchingSession) null else current.selectedSessionDetail,
                optimisticMessages = if (switchingSession) emptyList() else current.optimisticMessages,
                activeContinuationNote = if (switchingSession) null else current.activeContinuationNote,
                isLoadingSessionDetail = !silent && (switchingSession || current.selectedSessionDetail == null),
                isLoadingOlderEvents = if (switchingSession) false else current.isLoadingOlderEvents,
                sessionReturnProject = resolvedReturnProject,
                errorMessage = null,
            )
        }
        viewModelScope.launch {
            api.getSessionDetail(creds, sessionId, maxEvents = 40)
                .onSuccess { detail ->
                    _uiState.update { current ->
                        if (current.selectedSessionId != sessionId) return@update current
                        // Preserve already-paginated older events during background silent refreshes
                        val prev = current.selectedSessionDetail
                        val mergedDetail = if (
                            !switchingSession &&
                            prev != null &&
                            prev.session.id == sessionId &&
                            prev.events.isNotEmpty() &&
                            prev.oldestIndex < detail.oldestIndex
                        ) {
                            val freshKeys = detail.events.mapTo(HashSet()) { eventStableKey(it) }
                            val prefixLimit = (detail.oldestIndex - prev.oldestIndex).coerceIn(0, prev.events.size)
                            val preservedPrefix = prev.events
                                .take(prefixLimit)
                                .filterNot { freshKeys.contains(eventStableKey(it)) }
                            detail.copy(
                                events = preservedPrefix + detail.events,
                                oldestIndex = prev.oldestIndex,
                                hasMore = prev.hasMore,
                            )
                        } else {
                            detail
                        }
                        // Drop optimistic messages once mirrored in real transcript events or outbox
                        val mirroredTexts = buildSet {
                            mergedDetail.events.filter { it.role.equals("user", ignoreCase = true) }
                                .forEach { add(it.text.trim()) }
                            mergedDetail.outbox.forEach { add(it.text.trim()) }
                        }
                        val remainingOptimistic = current.optimisticMessages.filterNot { opt ->
                            mirroredTexts.contains(opt.text.trim())
                        }
                        current.copy(
                            selectedSessionDetail = mergedDetail,
                            optimisticMessages = remainingOptimistic,
                            isLoadingSessionDetail = false,
                        )
                    }
                    val isRunning = detail.activeStatus == "running" || detail.session.status == "running"
                    if (isRunning && continuationPollJob?.isActive != true) {
                        startSessionContinuationPoll(sessionId, baselineAssistantCount = -1)
                    }
                }
                .onFailure { err ->
                    if (err is UnauthorizedBridgeException) {
                        handleUnauthorizedRevocation()
                    } else {
                        _uiState.update {
                            it.copy(
                                isLoadingSessionDetail = false,
                                errorMessage = if (silent) it.errorMessage else (err.message ?: "Failed to load session history"),
                            )
                        }
                    }
                }
        }
    }

    fun loadOlderSessionEvents() {
        val state = _uiState.value
        val creds = state.credentials ?: return
        val sessionId = state.selectedSessionId ?: return
        val detail = state.selectedSessionDetail ?: return
        if (state.isLoadingOlderEvents || !detail.hasMore || detail.oldestIndex <= 0) return

        val cursor = detail.oldestIndex
        _uiState.update { it.copy(isLoadingOlderEvents = true) }
        viewModelScope.launch {
            api.getSessionDetail(creds, sessionId, maxEvents = 40, before = cursor)
                .onSuccess { older ->
                    _uiState.update { current ->
                        val curDetail = current.selectedSessionDetail
                        if (current.selectedSessionId != sessionId || curDetail == null) {
                            return@update current.copy(isLoadingOlderEvents = false)
                        }
                        val existingKeys = curDetail.events.mapTo(HashSet()) { eventStableKey(it) }
                        val freshOlder = older.events.filterNot { existingKeys.contains(eventStableKey(it)) }
                        val nextOldest = minOf(curDetail.oldestIndex, older.oldestIndex)
                        current.copy(
                            selectedSessionDetail = curDetail.copy(
                                events = freshOlder + curDetail.events,
                                totalEvents = maxOf(curDetail.totalEvents, older.totalEvents),
                                oldestIndex = nextOldest,
                                hasMore = older.hasMore && nextOldest > 0 && freshOlder.isNotEmpty(),
                            ),
                            isLoadingOlderEvents = false,
                        )
                    }
                }
                .onFailure { err ->
                    if (err is UnauthorizedBridgeException) {
                        handleUnauthorizedRevocation()
                    } else {
                        _uiState.update { it.copy(isLoadingOlderEvents = false) }
                    }
                }
        }
    }

    fun closeSessionDetail() {
        continuationPollJob?.cancel()
        continuationPollJob = null
        silentSessionRefreshJob?.cancel()
        silentSessionRefreshJob = null
        _uiState.update { current ->
            val returnProj = current.sessionReturnProject
            current.copy(
                activeSurface = if (returnProj != null) AppSurface.PROJECT_WORKSPACE else AppSurface.CHAT,
                selectedProject = returnProj ?: current.selectedProject,
                selectedSessionId = null,
                selectedSessionDetail = null,
                optimisticMessages = emptyList(),
                activeContinuationNote = null,
                sessionReturnProject = null,
                isLoadingSessionDetail = false,
                isLoadingOlderEvents = false,
            )
        }
    }

    fun createSession(
        title: String,
        prompt: String,
        model: String,
        project: ProjectInfo?,
        onCreated: (Session) -> Unit = {},
    ) {
        val creds = _uiState.value.credentials ?: return
        val cleanPrompt = prompt.trim()
        if (cleanPrompt.isEmpty()) return

        // NEVER send a filesystem path (/Users/...) as projectId to ConversationService
        val safeProjectId = project?.projectId?.takeIf { isValidProjectUuid(it) }
        val workspacePath = project?.path?.takeIf { it.isNotBlank() }

        val catalog = _uiState.value.availableModels
        val split = splitModelAndEffort(model, catalog)
        val resolvedModel = composeModelId(split.baseId, split.effort, catalog)

        viewModelScope.launch {
            _uiState.update { it.copy(isSendingPrompt = true, errorMessage = null) }
            api.createSession(
                creds,
                CreateSessionRequest(
                    title = title.trim().takeIf { it.isNotEmpty() },
                    prompt = cleanPrompt,
                    model = resolvedModel,
                    effort = split.effort.takeIf { it.isNotEmpty() },
                    projectId = safeProjectId,
                    workspacePath = workspacePath,
                    tags = buildList {
                        add("mobile")
                        if (!project?.name.isNullOrBlank()) add("workspace:${project!!.name}")
                    },
                ),
            ).onSuccess { res ->
                val created = res.session
                _uiState.update { current ->
                    val nextSessions = if (created != null) {
                        listOf(created) + current.sessions.filterNot { it.id == created.id }
                    } else {
                        current.sessions
                    }
                    val nextProjectSessions = if (created != null && current.selectedProject != null &&
                        project?.id == current.selectedProject.id
                    ) {
                        listOf(created) + current.projectSessions.filterNot { it.id == created.id }
                    } else {
                        current.projectSessions
                    }
                    current.copy(
                        isSendingPrompt = false,
                        sessions = nextSessions,
                        projectSessions = nextProjectSessions,
                    )
                }
                if (created != null) {
                    onCreated(created)
                    startSessionContinuationPoll(created.id, baselineAssistantCount = 0)
                }
            }.onFailure { err ->
                handleApiFailure(err, "Could not start session")
                _uiState.update { it.copy(isSendingPrompt = false) }
            }
        }
    }

    fun sendFollowUpPrompt(sessionId: String, prompt: String, model: String) {
        val creds = _uiState.value.credentials ?: return
        val cleanPrompt = prompt.trim()
        if (cleanPrompt.isEmpty()) return

        val optimistic = TranscriptEvent(
            stepIndex = 100_000 + _uiState.value.optimisticMessages.size,
            role = "user",
            type = "USER_INPUT",
            text = cleanPrompt,
            model = model.takeIf { it.isNotBlank() },
            timestamp = Instant.now().toString(),
            status = "SENDING",
        )

        val baselineAssistantCount = _uiState.value.selectedSessionDetail?.events
            ?.count { !it.role.equals("user", ignoreCase = true) } ?: 0

        _uiState.update { current ->
            current.copy(
                isSendingPrompt = true,
                errorMessage = null,
                optimisticMessages = current.optimisticMessages + optimistic,
            )
        }

        val catalog = _uiState.value.availableModels
        val split = splitModelAndEffort(model, catalog)
        val resolvedModel = composeModelId(split.baseId, split.effort, catalog)

        viewModelScope.launch {
            api.sendSessionPrompt(
                credentials = creds,
                sessionId = sessionId,
                prompt = cleanPrompt,
                model = resolvedModel,
                effort = split.effort.takeIf { it.isNotEmpty() },
            )
                .onSuccess { res ->
                    val caption = when {
                        res.delivered -> "Continued via linked Antigravity turn"
                        else -> res.note ?: "Queued in local bridge outbox (Antigravity LS offline)"
                    }
                    _uiState.update { current ->
                        val updatedOptimistic = current.optimisticMessages.map { msg ->
                            if (msg.stepIndex == optimistic.stepIndex) msg.copy(status = "DONE") else msg
                        }
                        current.copy(
                            isSendingPrompt = false,
                            optimisticMessages = updatedOptimistic,
                            activeContinuationNote = caption,
                            sessions = if (res.session != null) {
                                listOf(res.session) + current.sessions.filterNot { it.id == res.session.id }
                            } else {
                                current.sessions
                            },
                        )
                    }
                    openSession(sessionId, silent = true)
                    if (res.delivered) {
                        startSessionContinuationPoll(sessionId, baselineAssistantCount)
                    }
                }
                .onFailure { err ->
                    _uiState.update { current ->
                        current.copy(
                            isSendingPrompt = false,
                            optimisticMessages = current.optimisticMessages.filterNot { it.stepIndex == optimistic.stepIndex },
                        )
                    }
                    handleApiFailure(err, "Failed to send message")
                }
        }
    }

    private fun startSessionContinuationPoll(sessionId: String, baselineAssistantCount: Int) {
        continuationPollJob?.cancel()
        continuationPollJob = viewModelScope.launch {
            repeat(90) {
                delay(1500L)
                if (_uiState.value.selectedSessionId != sessionId) return@launch
                val creds = _uiState.value.credentials ?: return@launch
                val detail = api.getSessionDetail(creds, sessionId, maxEvents = 40).getOrNull()
                    ?: return@repeat
                val assistantCount = detail.events.count { !it.role.equals("user", ignoreCase = true) }
                _uiState.update { current ->
                    if (current.selectedSessionId != sessionId) return@update current
                    val prev = current.selectedSessionDetail
                    val mergedDetail = if (
                        prev != null &&
                        prev.session.id == sessionId &&
                        prev.events.isNotEmpty() &&
                        prev.oldestIndex < detail.oldestIndex
                    ) {
                        val freshKeys = detail.events.mapTo(HashSet()) { eventStableKey(it) }
                        val prefixLimit = (detail.oldestIndex - prev.oldestIndex).coerceIn(0, prev.events.size)
                        val preservedPrefix = prev.events
                            .take(prefixLimit)
                            .filterNot { freshKeys.contains(eventStableKey(it)) }
                        detail.copy(
                            events = preservedPrefix + detail.events,
                            oldestIndex = prev.oldestIndex,
                            hasMore = prev.hasMore,
                        )
                    } else {
                        detail
                    }
                    val mirroredTexts = buildSet {
                        mergedDetail.events.filter { it.role.equals("user", ignoreCase = true) }
                            .forEach { add(it.text.trim()) }
                        mergedDetail.outbox.forEach { add(it.text.trim()) }
                    }
                    current.copy(
                        selectedSessionDetail = mergedDetail,
                        optimisticMessages = current.optimisticMessages.filterNot { mirroredTexts.contains(it.text.trim()) },
                    )
                }
                val stillRunning = detail.activeStatus == "running" || detail.session.status == "running"
                if (!stillRunning && (baselineAssistantCount < 0 || assistantCount > baselineAssistantCount)) {
                    return@launch
                }
            }
        }
    }

    private fun scheduleSilentSessionRefresh(sessionId: String) {
        silentSessionRefreshJob?.cancel()
        silentSessionRefreshJob = viewModelScope.launch {
            delay(120L)
            if (_uiState.value.selectedSessionId == sessionId) {
                openSession(sessionId, silent = true)
            }
        }
    }

    private fun scheduleSilentSessionsListRefresh() {
        val creds = _uiState.value.credentials ?: return
        silentSessionsListJob?.cancel()
        silentSessionsListJob = viewModelScope.launch {
            delay(400L)
            api.listSessions(creds, limit = 100, includeArchived = true)
                .onSuccess { res ->
                    _uiState.update { current ->
                        current.copy(sessions = res.sessions)
                    }
                }
        }
    }

    fun updateSessionAnnotation(
        sessionId: String,
        title: String? = null,
        pinned: Boolean? = null,
        starred: Boolean? = null,
        archived: Boolean? = null,
    ) {
        val creds = _uiState.value.credentials ?: return
        viewModelScope.launch {
            api.updateSession(
                creds,
                sessionId,
                UpdateSessionRequest(
                    title = title,
                    pinned = pinned,
                    starred = starred,
                    archived = archived,
                ),
            ).onSuccess { res ->
                val updated = res.session ?: return@onSuccess
                _uiState.update { current ->
                    val nextList = current.sessions.map { if (it.id == updated.id) updated else it }
                    val nextProjectList = current.projectSessions.map { if (it.id == updated.id) updated else it }
                    val nextDetail = current.selectedSessionDetail?.let { detail ->
                        if (detail.session.id == updated.id) detail.copy(session = updated) else detail
                    }
                    current.copy(
                        sessions = nextList,
                        projectSessions = nextProjectList,
                        selectedSessionDetail = nextDetail,
                    )
                }
            }.onFailure { err ->
                handleApiFailure(err, "Failed to update session")
            }
        }
    }

    fun deleteSession(sessionId: String, onDeleted: () -> Unit = {}) {
        val creds = _uiState.value.credentials ?: return
        viewModelScope.launch {
            api.deleteSession(creds, sessionId)
                .onSuccess {
                    continuationPollJob?.cancel()
                    _uiState.update { current ->
                        current.copy(
                            sessions = current.sessions.filterNot { it.id == sessionId },
                            projectSessions = current.projectSessions.filterNot { it.id == sessionId },
                            selectedSessionId = if (current.selectedSessionId == sessionId) null else current.selectedSessionId,
                            selectedSessionDetail = if (current.selectedSessionId == sessionId) null else current.selectedSessionDetail,
                            optimisticMessages = emptyList(),
                            activeContinuationNote = null,
                            bannerMessage = "Session deleted",
                        )
                    }
                    onDeleted()
                }
                .onFailure { err ->
                    handleApiFailure(err, "Failed to delete session")
                }
        }
    }

    // -----------------------------------------------------------------------
    // Swarm Actions
    // -----------------------------------------------------------------------

    fun selectSwarm(swarmId: String) {
        val creds = _uiState.value.credentials ?: return
        _uiState.update {
            it.copy(
                selectedSwarmId = swarmId,
                isLoadingSwarmDetail = true,
                errorMessage = null,
            )
        }
        viewModelScope.launch {
            api.getSwarmDetail(creds, swarmId)
                .onSuccess { detail ->
                    _uiState.update {
                        it.copy(
                            selectedSwarmDetail = detail,
                            isLoadingSwarmDetail = false,
                        )
                    }
                }
                .onFailure { err ->
                    handleApiFailure(err, "Failed to load swarm board")
                    _uiState.update { it.copy(isLoadingSwarmDetail = false) }
                }
        }
    }

    fun closeSwarmDetail() {
        _uiState.update {
            it.copy(
                selectedSwarmId = null,
                selectedSwarmDetail = null,
                isLoadingSwarmDetail = false,
            )
        }
    }

    fun postSwarmMessage(swarmId: String, text: String, target: String) {
        val creds = _uiState.value.credentials ?: return
        val cleanText = text.trim()
        if (cleanText.isEmpty()) return

        viewModelScope.launch {
            _uiState.update { it.copy(isSendingSwarmMessage = true, errorMessage = null) }
            api.postSwarmMessage(
                credentials = creds,
                swarmId = swarmId,
                text = cleanText,
                target = target.ifBlank { "coordinator" },
                dispatchConversation = true,
            ).onSuccess { res ->
                _uiState.update {
                    it.copy(
                        isSendingSwarmMessage = false,
                        bannerMessage = if (res.delivered) {
                            "Relayed @$target message via Antigravity turn"
                        } else {
                            "Saved @$target message to bridge outbox"
                        },
                    )
                }
                selectSwarm(swarmId)
            }.onFailure { err ->
                handleApiFailure(err, "Failed to relay swarm message")
                _uiState.update { it.copy(isSendingSwarmMessage = false) }
            }
        }
    }

    // -----------------------------------------------------------------------
    // Control Actions (MCP & Devices)
    // -----------------------------------------------------------------------

    fun refreshMcpServers(serverName: String? = null) {
        val creds = _uiState.value.credentials ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(isRefreshingMcp = true, errorMessage = null) }
            api.refreshMcpServers(creds, serverName)
                .onSuccess { res ->
                    _uiState.update {
                        it.copy(
                            isRefreshingMcp = false,
                            mcpServers = res.servers,
                            bannerMessage = "MCP refreshed (${res.servers.count { s -> s.ready }}/${res.servers.size} ready)",
                        )
                    }
                }
                .onFailure { err ->
                    handleApiFailure(err, "MCP refresh failed")
                    _uiState.update { it.copy(isRefreshingMcp = false) }
                }
        }
    }

    fun revokeDevice(deviceId: String) {
        val creds = _uiState.value.credentials ?: return
        viewModelScope.launch {
            api.revokeDevice(creds, deviceId)
                .onSuccess {
                    if (deviceId == creds.deviceId) {
                        unpair()
                    } else {
                        _uiState.update { current ->
                            current.copy(
                                devices = current.devices.map { d ->
                                    if (d.deviceId == deviceId) d.copy(revoked = true) else d
                                },
                                bannerMessage = "Device revoked",
                            )
                        }
                    }
                }
                .onFailure { err ->
                    handleApiFailure(err, "Failed to revoke device")
                }
        }
    }

    // -----------------------------------------------------------------------
    // Live SSE Stream Lifecycle
    // -----------------------------------------------------------------------

    fun onAppForegrounded() {
        val creds = _uiState.value.credentials ?: return
        ensureBackgroundMonitorIfEnabled()
        val isStale = lastSseActivityMs == 0L || System.currentTimeMillis() - lastSseActivityMs > 25_000L
        if (_uiState.value.streamState != StreamConnectionState.CONNECTED || isStale) {
            reconnectAttempt = 0
            startStream(creds)
        }
        refreshAll()
    }

    private fun connectAndHydrate(creds: StoredCredentials) {
        refreshAll()
        startStream(creds)
    }

    private fun startStream(creds: StoredCredentials) {
        stopStream()
        _uiState.update {
            it.copy(
                streamState = if (reconnectAttempt > 0) {
                    StreamConnectionState.RECONNECTING
                } else {
                    StreamConnectionState.CONNECTING
                }
            )
        }

        activeEventSource = api.openEventStream(
            credentials = creds,
            lastEventId = lastSseEventId,
            onEventId = { id -> lastSseEventId = id },
            onOpen = {
                val isReconnect = hasConnectedStreamOnce
                hasConnectedStreamOnce = true
                reconnectAttempt = 0
                lastSseActivityMs = System.currentTimeMillis()
                _uiState.update { it.copy(streamState = StreamConnectionState.CONNECTED) }
                if (isReconnect) {
                    // Catch up any missed sessions, swarms, or alerts after a spotty 5G dead zone
                    viewModelScope.launch {
                        refreshAll()
                        _uiState.value.selectedSessionId?.let(::scheduleSilentSessionRefresh)
                        _uiState.value.selectedSwarmId?.let(::selectSwarm)
                    }
                }
            },
            onEvent = { event ->
                lastSseActivityMs = System.currentTimeMillis()
                viewModelScope.launch { ingestSseEvent(event) }
            },
            onFailure = { _, statusCode ->
                viewModelScope.launch {
                    if (statusCode == 401) {
                        handleUnauthorizedRevocation()
                    } else {
                        scheduleReconnect(creds)
                    }
                }
            },
            onClosed = {
                viewModelScope.launch { scheduleReconnect(creds) }
            },
        )
    }

    private fun scheduleReconnect(creds: StoredCredentials) {
        if (_uiState.value.credentials?.deviceId != creds.deviceId) return
        activeEventSource?.cancel()
        activeEventSource = null
        reconnectJob?.cancel()
        val baseDelay = (1000L * (1L shl reconnectAttempt.coerceAtMost(4))).coerceAtMost(15_000L)
        val delayMs = baseDelay + kotlin.random.Random.nextLong(100L, 550L)
        reconnectAttempt += 1
        _uiState.update { it.copy(streamState = StreamConnectionState.RECONNECTING) }
        reconnectJob = viewModelScope.launch {
            delay(delayMs)
            val activeCreds = _uiState.value.credentials
            if (activeCreds != null && activeCreds.deviceId == creds.deviceId) {
                startStream(activeCreds)
            }
        }
    }

    private fun stopStream() {
        reconnectJob?.cancel()
        reconnectJob = null
        activeEventSource?.cancel()
        activeEventSource = null
        _uiState.update { it.copy(streamState = StreamConnectionState.DISCONNECTED) }
    }

    private fun ingestSseEvent(event: SseEvent) {
        when (event) {
            is SseEvent.OverviewUpdated -> {
                warmCache.save(event.overview, _uiState.value.sessions)
                _uiState.update { current ->
                    current.copy(
                        overview = event.overview,
                        swarms = if (current.swarms.isEmpty() && event.overview.activeSwarms.isNotEmpty()) {
                            event.overview.activeSwarms
                        } else {
                            current.swarms
                        },
                    )
                }
            }
            is SseEvent.SessionUpdated -> {
                val payload = event.payload
                _uiState.update { current ->
                    val updatedList = when {
                        payload.action == "deleted" && !payload.id.isNullOrBlank() ->
                            current.sessions.filterNot { it.id == payload.id }
                        payload.session != null ->
                            listOf(payload.session) + current.sessions.filterNot { it.id == payload.session.id }
                        else -> current.sessions
                    }
                    val nextOverview = if (payload.counts != null && current.overview != null) {
                        current.overview.copy(
                            counts = payload.counts,
                            activeSessions = payload.activeSessions ?: current.overview.activeSessions,
                            updatedAt = payload.updatedAt ?: current.overview.updatedAt,
                        )
                    } else {
                        current.overview
                    }
                    current.copy(sessions = updatedList, overview = nextOverview)
                }
                val openId = _uiState.value.selectedSessionId
                if (openId != null) {
                    val detail = _uiState.value.selectedSessionDetail
                    val watchedIds = buildSet {
                        add(openId)
                        detail?.activeConversationId?.takeIf { it.isNotBlank() }?.let(::add)
                        detail?.continuations?.forEach { c -> if (c.id.isNotBlank()) add(c.id) }
                    }
                    val targetIds = buildSet {
                        payload.id?.takeIf { it.isNotBlank() }?.let(::add)
                        payload.sessionId?.takeIf { it.isNotBlank() }?.let(::add)
                        payload.parentSessionId?.takeIf { it.isNotBlank() }?.let(::add)
                        payload.conversationId?.takeIf { it.isNotBlank() }?.let(::add)
                        payload.activeConversationId?.takeIf { it.isNotBlank() }?.let(::add)
                        payload.session?.id?.takeIf { it.isNotBlank() }?.let(::add)
                        payload.changedSessionIds?.forEach { cid -> if (cid.isNotBlank()) add(cid) }
                    }
                    val isBroadcastUpdate = targetIds.isEmpty() && payload.action != "deleted"
                    if (targetIds.any { it in watchedIds } || isBroadcastUpdate) {
                        scheduleSilentSessionRefresh(openId)
                    }
                }
                if (payload.action == "updated" || payload.action == "transcript_updated" || payload.action == "created" || payload.action == "prompt_sent") {
                    scheduleSilentSessionsListRefresh()
                }
            }
            is SseEvent.SwarmUpdated -> {
                val payload = event.payload
                if (!payload.activeSwarms.isNullOrEmpty()) {
                    _uiState.update { current ->
                        val merged = payload.activeSwarms +
                            current.swarms.filterNot { existing ->
                                payload.activeSwarms.any { it.id == existing.id }
                            }
                        current.copy(swarms = merged)
                    }
                }
                val openSwarmId = _uiState.value.selectedSwarmId
                if (openSwarmId != null && (payload.swarmId == null || payload.swarmId == openSwarmId)) {
                    selectSwarm(openSwarmId)
                }
            }
            is SseEvent.AlertReceived -> {
                val alert = event.alert
                _uiState.update { current ->
                    val deduped = listOf(alert) + current.alerts.filterNot { it.id == alert.id }
                    current.copy(alerts = deduped.take(100))
                }
                AntigravityMonitorService.postAlertNotification(
                    context = getApplication(),
                    alert = alert,
                )
                val openId = _uiState.value.selectedSessionId
                val alertConvId = alert.conversationId?.takeIf { it.isNotBlank() }
                if (openId != null && alertConvId != null) {
                    val detail = _uiState.value.selectedSessionDetail
                    val matchesOpen = alertConvId == openId ||
                        alertConvId == detail?.activeConversationId ||
                        detail?.continuations?.any { it.id == alertConvId } == true
                    if (matchesOpen) {
                        scheduleSilentSessionRefresh(openId)
                    }
                }
            }
            is SseEvent.AlertResolved -> {
                val resolved = event.alert
                _uiState.update { current ->
                    val replaced = if (current.alerts.any { it.id == resolved.id }) {
                        current.alerts.map { if (it.id == resolved.id) resolved else it }
                    } else {
                        listOf(resolved) + current.alerts
                    }
                    current.copy(
                        alerts = replaced.take(100),
                        respondingAlertIds = current.respondingAlertIds - resolved.id,
                    )
                }
                AntigravityMonitorService.cancelAlertNotification(getApplication(), resolved.id)
            }
            is SseEvent.Heartbeat -> Unit
            is SseEvent.Unknown -> Unit
        }
    }

    fun respondToAlert(
        alert: AlertItem,
        decision: String? = null,
        answer: String? = null,
    ) {
        val creds = _uiState.value.credentials ?: return
        val alertId = alert.id.trim()
        if (alertId.isEmpty() || _uiState.value.respondingAlertIds.contains(alertId)) return

        _uiState.update { it.copy(respondingAlertIds = it.respondingAlertIds + alertId, errorMessage = null) }
        viewModelScope.launch {
            try {
                val res = api.respondToAlert(
                    credentials = creds,
                    alertId = alertId,
                    request = AlertRespondRequest(
                        decision = decision,
                        answer = answer?.trim()?.takeIf { it.isNotEmpty() },
                        model = _uiState.value.selectedModel,
                    ),
                )
                res.onSuccess { body ->
                    AntigravityMonitorService.cancelAlertNotification(getApplication(), alertId)
                    val banner = when {
                        decision.equals("dismiss", ignoreCase = true) -> "Prompt dismissed"
                        body.deliveryMode == "hook_direct" && body.decision == "deny" ->
                            "Command denied remotely"
                        body.deliveryMode == "hook_direct" ->
                            "Command approved remotely"
                        body.deliveryMode == "continuation_conversation" ->
                            "Answer sent to Antigravity"
                        body.deliveryMode == "queued_outbox" ->
                            "Answer queued in local outbox"
                        else -> body.note ?: "Response sent"
                    }
                    _uiState.update { current ->
                        val nextAlerts = body.alert?.let { updated ->
                            current.alerts.map { if (it.id == updated.id) updated else it }
                        } ?: current.alerts
                        current.copy(
                            alerts = nextAlerts,
                            bannerMessage = banner,
                        )
                    }
                    val activeConv = body.conversationId ?: alert.conversationId
                    if (!activeConv.isNullOrBlank() && _uiState.value.selectedSessionId == activeConv) {
                        openSession(activeConv, silent = true)
                    }
                }.onFailure { err ->
                    handleApiFailure(err, "Failed to send alert response")
                }
            } finally {
                _uiState.update { it.copy(respondingAlertIds = it.respondingAlertIds - alertId) }
            }
        }
    }

    private fun handleApiFailure(err: Throwable, fallback: String) {
        if (err is UnauthorizedBridgeException) {
            handleUnauthorizedRevocation()
        } else {
            _uiState.update { it.copy(errorMessage = err.message ?: fallback) }
        }
    }

    private fun handleUnauthorizedRevocation() {
        continuationPollJob?.cancel()
        stopStream()
        if (_uiState.value.backgroundMonitorActive) {
            AntigravityMonitorService.stopMonitor(getApplication())
        }
        api.clearHttpCache()
        warmCache.clear()
        tokenStore.clear()
        lastSseEventId = null
        hasConnectedStreamOnce = false
        _uiState.update { current ->
            AntigravityUiState(
                darkTheme = current.darkTheme,
                dynamicColor = current.dynamicColor,
                pairingError = "This device token was revoked or expired. Scan a fresh QR code to pair again.",
            )
        }
    }

    private fun isValidProjectUuid(candidate: String): Boolean {
        val trimmed = candidate.trim()
        return trimmed.isNotEmpty() && !trimmed.startsWith("/") && !trimmed.contains('/') && !trimmed.contains('\\')
    }

    private fun matchSessionsForProject(allSessions: List<Session>, project: ProjectInfo): List<Session> {
        val normPath = project.path.trimEnd('/').lowercase()
        val normName = project.name.trim().lowercase()
        val projUuid = project.projectId?.takeIf { isValidProjectUuid(it) }
        val recentSet = project.recentSessionIds.toSet()

        return allSessions.filter { s ->
            (projUuid != null && s.projectId == projUuid) ||
                (normPath.isNotEmpty() && s.workspacePath.orEmpty().trimEnd('/').lowercase() == normPath) ||
                (normName.isNotEmpty() && s.projectName.orEmpty().trim().lowercase() == normName) ||
                recentSet.contains(s.id)
        }
    }

    private fun buildDeviceDisplayName(): String {
        val manufacturer = Build.MANUFACTURER.orEmpty().trim()
        val model = Build.MODEL.orEmpty().trim()
        val combined = when {
            model.isEmpty() -> "Android Device"
            manufacturer.isEmpty() || model.startsWith(manufacturer, ignoreCase = true) -> model
            else -> "$manufacturer $model"
        }
        return combined.replaceFirstChar { it.uppercaseChar() }.take(40)
    }

    override fun onCleared() {
        if (networkCallbackRegistered) {
            runCatching { connectivityManager?.unregisterNetworkCallback(networkCallback) }
            networkCallbackRegistered = false
        }
        continuationPollJob?.cancel()
        stopStream()
        super.onCleared()
    }
}
