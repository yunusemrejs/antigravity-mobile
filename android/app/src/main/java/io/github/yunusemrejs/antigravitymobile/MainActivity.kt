package io.github.yunusemrejs.antigravitymobile

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.ui.platform.LocalContext
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.yunusemrejs.antigravitymobile.service.AntigravityMonitorService
import io.github.yunusemrejs.antigravitymobile.ui.components.ActionPromptBanner
import io.github.yunusemrejs.antigravitymobile.ui.components.ChatSidebarSheet
import io.github.yunusemrejs.antigravitymobile.ui.components.FilePreviewBottomSheet
import io.github.yunusemrejs.antigravitymobile.ui.components.ModelPickerBottomSheet
import io.github.yunusemrejs.antigravitymobile.ui.components.WorkspaceDiffBottomSheet
import io.github.yunusemrejs.antigravitymobile.ui.screens.AgentsScreen
import io.github.yunusemrejs.antigravitymobile.ui.screens.ChatScreen
import io.github.yunusemrejs.antigravitymobile.ui.screens.ControlScreen
import io.github.yunusemrejs.antigravitymobile.ui.screens.ProjectWorkspaceScreen
import io.github.yunusemrejs.antigravitymobile.ui.screens.QrPairScreen
import io.github.yunusemrejs.antigravitymobile.ui.screens.SwarmScreen
import io.github.yunusemrejs.antigravitymobile.ui.theme.AntigravityMobileTheme
import io.github.yunusemrejs.antigravitymobile.ui.viewmodel.AntigravityViewModel
import io.github.yunusemrejs.antigravitymobile.ui.viewmodel.AppSurface
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private val viewModel: AntigravityViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleIntent(intent)

        setContent {
            val uiState by viewModel.uiState.collectAsStateWithLifecycle()

            AntigravityMobileTheme(
                darkTheme = uiState.darkTheme,
                dynamicColor = uiState.dynamicColor,
            ) {
                Surface(
                    color = MaterialTheme.colorScheme.background,
                    modifier = Modifier.fillMaxSize(),
                ) {
                    if (!uiState.isPaired) {
                        QrPairScreen(
                            isPairing = uiState.isPairing,
                            errorMessage = uiState.pairingError,
                            pairingAttemptId = uiState.pairingAttemptId,
                            onPairPayload = viewModel::pairWithPayload,
                            onManualPair = viewModel::pairManually,
                            onCancelPairing = viewModel::cancelPairing,
                            onClearError = viewModel::clearPairingError,
                        )
                    } else {
                        AntigravityChatRootShell(viewModel = viewModel)
                    }
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        viewModel.onAppForegrounded()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIntent(intent)
    }

    private fun handleIntent(intent: Intent?) {
        if (intent == null) return
        val dataUri = intent.dataString
        if (!dataUri.isNullOrBlank()) {
            val lower = dataUri.lowercase()
            if (lower.startsWith("agmobile://") || lower.contains("#pair=") || lower.contains("code=")) {
                viewModel.handleIncomingPairingUri(dataUri)
                return
            }
        }

        val notifConversationId = intent.getStringExtra(AntigravityMonitorService.EXTRA_CONVERSATION_ID)
        if (!notifConversationId.isNullOrBlank()) {
            viewModel.openSession(notifConversationId)
        }
    }
}

/**
 * ChatGPT Mobile-caliber Chat-First Root Shell using Material 3 `ModalNavigationDrawer`
 * (zero bottom tab bar):
 * - Left slide-out drawer (`ChatSidebarSheet`) with Search, Swarms, Agents, Control & MCP,
 *   Projects folders, Chronological Chats (Pinned / Today / Yesterday / Previous 7 Days / Older),
 *   and Host live footer + Theme & Alerts toggles.
 * - Full-screen active surface: ChatScreen, ProjectWorkspaceScreen, SwarmScreen,
 *   AgentsScreen, or ControlScreen.
 */
@Composable
private fun AntigravityChatRootShell(
    viewModel: AntigravityViewModel,
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val drawerState = rememberDrawerState(initialValue = DrawerValue.Closed)
    val snackbarHostState = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()

    var showModelPicker by rememberSaveable { mutableStateOf(false) }
    var askedNotifPermission by rememberSaveable { mutableStateOf(false) }

    val notifPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) {
            viewModel.ensureBackgroundMonitorIfEnabled()
        }
    }

    LaunchedEffect(uiState.isPaired) {
        if (!uiState.isPaired) return@LaunchedEffect
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !AntigravityMonitorService.hasNotificationPermission(context) &&
            !askedNotifPermission
        ) {
            askedNotifPermission = true
            notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            viewModel.ensureBackgroundMonitorIfEnabled()
        }
    }

    val hasRunningActivity = (uiState.overview?.counts?.sessionsRunning ?: 0) > 0 ||
        (uiState.overview?.counts?.swarmsActive ?: 0) > 0
    val pendingActions = uiState.pendingActionAlerts
    val hasUnreadAlerts = pendingActions.isNotEmpty() || uiState.alerts.isNotEmpty()
    val hostName = uiState.credentials?.hostName
        ?: uiState.overview?.hostName.orEmpty().ifBlank { "Antigravity-Host" }

    LaunchedEffect(uiState.bannerMessage, uiState.errorMessage) {
        val msg = uiState.errorMessage ?: uiState.bannerMessage
        if (!msg.isNullOrBlank()) {
            snackbarHostState.showSnackbar(msg)
            viewModel.dismissMessages()
        }
    }

    fun openDrawer() {
        scope.launch { drawerState.open() }
    }

    fun closeDrawerAndRun(action: () -> Unit) {
        scope.launch {
            drawerState.close()
            action()
        }
    }

    fun handleMarkdownLink(href: String, label: String) {
        val raw = href.trim()
        val lower = raw.lowercase()
        when {
            lower.startsWith("sidecar://swarm") -> {
                val swarmId = uiState.selectedSessionDetail?.swarm?.id
                    ?: uiState.selectedSessionDetail?.session?.takeIf { it.hasSwarm }?.id
                    ?: uiState.selectedSessionId?.takeIf { sid -> uiState.swarms.any { it.id == sid } }
                    ?: uiState.swarms.firstOrNull()?.id
                if (!swarmId.isNullOrBlank()) {
                    viewModel.openSwarmFromSession(swarmId)
                } else {
                    viewModel.selectSurface(AppSurface.SWARMS)
                }
            }
            lower.startsWith("conversation://") -> {
                val convId = raw.removePrefix("conversation://").substringBefore('?').trim('/')
                if (convId.isNotBlank()) {
                    viewModel.openSession(convId)
                }
            }
            lower.startsWith("file://") || raw.startsWith("/") || raw.startsWith("~/") -> {
                viewModel.openFilePreview(raw, label)
            }
            lower.startsWith("https://") || lower.startsWith("http://") -> {
                runCatching {
                    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(raw)).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    context.startActivity(intent)
                }
            }
        }
    }

    // Native Android back gesture routing matching ChatGPT Mobile
    BackHandler(
        enabled = drawerState.isOpen ||
            uiState.selectedSwarmId != null ||
            uiState.sessionReturnProject != null ||
            uiState.activeSurface != AppSurface.CHAT,
    ) {
        when {
            drawerState.isOpen -> scope.launch { drawerState.close() }
            uiState.selectedSwarmId != null -> viewModel.closeSwarmDetail()
            uiState.activeSurface == AppSurface.CHAT && uiState.sessionReturnProject != null ->
                viewModel.closeSessionDetail()
            uiState.activeSurface != AppSurface.CHAT -> viewModel.selectSurface(AppSurface.CHAT)
        }
    }

    ModalNavigationDrawer(
        drawerState = drawerState,
        gesturesEnabled = true,
        drawerContent = {
            ChatSidebarSheet(
                hostName = hostName,
                bridgeUrl = uiState.credentials?.baseUrl,
                streamState = uiState.streamState,
                overview = uiState.overview,
                activeSurface = uiState.activeSurface,
                selectedSessionId = uiState.selectedSessionId,
                selectedProjectId = uiState.selectedProject?.id,
                searchQuery = uiState.sessionSearch,
                projects = uiState.sidebarFilteredProjects,
                sessions = uiState.filteredSessions,
                swarmsTotal = uiState.swarms.size,
                agentsTotal = uiState.agents.size,
                alertsCount = uiState.alerts.size,
                darkTheme = uiState.darkTheme,
                onSearchChanged = viewModel::setSessionSearch,
                onNewChat = { closeDrawerAndRun { viewModel.startNewChat() } },
                onSelectSwarms = { closeDrawerAndRun { viewModel.selectSurface(AppSurface.SWARMS) } },
                onSelectAgents = { closeDrawerAndRun { viewModel.selectSurface(AppSurface.AGENTS) } },
                onSelectControl = { closeDrawerAndRun { viewModel.selectSurface(AppSurface.CONTROL) } },
                onSelectProject = { project -> closeDrawerAndRun { viewModel.openProject(project) } },
                onSelectSession = { sessionId -> closeDrawerAndRun { viewModel.openSession(sessionId) } },
                onToggleDarkTheme = viewModel::toggleDarkTheme,
                onOpenAlerts = { closeDrawerAndRun { viewModel.selectSurface(AppSurface.CONTROL) } },
                onUnpair = { closeDrawerAndRun { viewModel.unpair() } },
            )
        },
    ) {
        val sharedSnackbarHost: @Composable () -> Unit = {
            SnackbarHost(hostState = snackbarHostState)
        }

        Box(modifier = Modifier.fillMaxSize()) {
            when (uiState.activeSurface) {
            AppSurface.CHAT -> {
                val activeSessionId = uiState.selectedSessionId
                ChatScreen(
                    selectedSessionId = activeSessionId,
                    detail = uiState.selectedSessionDetail,
                    optimisticMessages = uiState.optimisticMessages,
                    continuationNote = uiState.activeContinuationNote,
                    selectedModel = uiState.selectedModel,
                    availableModels = uiState.availableModels,
                    projects = uiState.projects,
                    composerProject = uiState.composerProject,
                    returnToProject = uiState.sessionReturnProject,
                    hasRunningActivity = hasRunningActivity,
                    hasUnreadAlerts = hasUnreadAlerts,
                    isLoading = uiState.isLoadingSessionDetail,
                    isLoadingOlderEvents = uiState.isLoadingOlderEvents,
                    isSendingPrompt = uiState.isSendingPrompt,
                    onOpenMenu = ::openDrawer,
                    onBackToProject = viewModel::closeSessionDetail,
                    onOpenModelPicker = { showModelPicker = true },
                    onSelectModel = viewModel::setSelectedModel,
                    onSelectComposerProject = viewModel::setComposerProject,
                    onNewChat = { viewModel.startNewChat() },
                    onRefreshSession = {
                        if (activeSessionId != null) {
                            viewModel.openSession(activeSessionId)
                        } else {
                            viewModel.refreshAll()
                        }
                    },
                    onLoadOlderMessages = viewModel::loadOlderSessionEvents,
                    onStartNewSession = { prompt, model, project ->
                        viewModel.createSession(
                            title = "",
                            prompt = prompt,
                            model = model,
                            project = project,
                        ) { created ->
                            viewModel.openSession(created.id)
                        }
                    },
                    onSendFollowUp = { prompt, model ->
                        if (activeSessionId != null) {
                            viewModel.sendFollowUpPrompt(activeSessionId, prompt, model)
                        }
                    },
                    onTogglePin = { pinned ->
                        if (activeSessionId != null) {
                            viewModel.updateSessionAnnotation(activeSessionId, pinned = pinned)
                        }
                    },
                    onToggleStar = { starred ->
                        if (activeSessionId != null) {
                            viewModel.updateSessionAnnotation(activeSessionId, starred = starred)
                        }
                    },
                    onToggleArchive = { archived ->
                        if (activeSessionId != null) {
                            viewModel.updateSessionAnnotation(activeSessionId, archived = archived)
                        }
                    },
                    onRename = { newTitle ->
                        if (activeSessionId != null) {
                            viewModel.updateSessionAnnotation(activeSessionId, title = newTitle)
                        }
                    },
                    onDelete = {
                        if (activeSessionId != null) {
                            viewModel.deleteSession(activeSessionId)
                        }
                    },
                    onOpenAttachedSwarm = viewModel::openSwarmFromSession,
                    onOpenWorkspaceDiff = {
                        if (activeSessionId != null) {
                            val title = uiState.selectedSessionDetail?.session?.projectName
                                ?: uiState.selectedSessionDetail?.session?.title
                                ?: "Workspace"
                            viewModel.openSessionDiff(activeSessionId, title)
                        }
                    },
                    onLinkClick = ::handleMarkdownLink,
                    onLoadImageBytes = viewModel::loadInlineImageBytes,
                    snackbarHost = sharedSnackbarHost,
                )
            }

            AppSurface.PROJECT_WORKSPACE -> {
                val activeProject = uiState.selectedProject
                if (activeProject != null) {
                    ProjectWorkspaceScreen(
                        project = activeProject,
                        sessions = uiState.projectSessions,
                        selectedModel = uiState.selectedModel,
                        availableModels = uiState.availableModels,
                        isLoading = uiState.isLoadingProjectSessions,
                        isSendingPrompt = uiState.isSendingPrompt,
                        hasRunningActivity = hasRunningActivity,
                        hasUnreadAlerts = hasUnreadAlerts,
                        onOpenMenu = ::openDrawer,
                        onRefresh = { viewModel.openProject(activeProject) },
                        onOpenDiff = { viewModel.openProjectDiff(activeProject) },
                        onSelectModel = viewModel::setSelectedModel,
                        onStartProjectChat = { prompt, model ->
                            viewModel.createSession(
                                title = "",
                                prompt = prompt,
                                model = model,
                                project = activeProject,
                            ) { created ->
                                viewModel.openSession(created.id, fromProject = activeProject)
                            }
                        },
                        onOpenSession = { sessionId ->
                            viewModel.openSession(sessionId, fromProject = activeProject)
                        },
                        snackbarHost = sharedSnackbarHost,
                    )
                } else {
                    LaunchedEffect(Unit) {
                        viewModel.selectSurface(AppSurface.CHAT)
                    }
                }
            }

            AppSurface.SWARMS -> {
                SwarmScreen(
                    swarms = uiState.swarms,
                    selectedSwarmDetail = uiState.selectedSwarmDetail,
                    selectedModel = uiState.selectedModel,
                    isLoadingDetail = uiState.isLoadingSwarmDetail,
                    isSendingMessage = uiState.isSendingSwarmMessage,
                    hasRunningActivity = hasRunningActivity,
                    hasUnreadAlerts = hasUnreadAlerts,
                    onOpenMenu = ::openDrawer,
                    onSelectSwarm = viewModel::selectSwarm,
                    onCloseSwarmDetail = viewModel::closeSwarmDetail,
                    onRefreshSwarms = { viewModel.refreshAll() },
                    onRefreshSwarmDetail = viewModel::selectSwarm,
                    onPostSwarmMessage = viewModel::postSwarmMessage,
                    onLinkClick = ::handleMarkdownLink,
                    onLoadImageBytes = viewModel::loadInlineImageBytes,
                    snackbarHost = sharedSnackbarHost,
                )
            }

            AppSurface.AGENTS -> {
                AgentsScreen(
                    agents = uiState.agents,
                    selectedModel = uiState.selectedModel,
                    hasRunningActivity = hasRunningActivity,
                    hasUnreadAlerts = hasUnreadAlerts,
                    onOpenMenu = ::openDrawer,
                    onRefresh = { viewModel.refreshAll() },
                    onOpenConversation = viewModel::openSession,
                    snackbarHost = sharedSnackbarHost,
                )
            }

            AppSurface.CONTROL -> {
                ControlScreen(
                    credentials = uiState.credentials,
                    selectedModel = uiState.selectedModel,
                    plugins = uiState.plugins,
                    standaloneSkills = uiState.standaloneSkills,
                    mcpServers = uiState.mcpServers,
                    isRefreshingMcp = uiState.isRefreshingMcp,
                    devices = uiState.devices,
                    currentDeviceId = uiState.currentDeviceId,
                    maxPairedDevices = uiState.maxPairedDevices,
                    alerts = uiState.alerts,
                    respondingAlertIds = uiState.respondingAlertIds,
                    darkTheme = uiState.darkTheme,
                    dynamicColor = uiState.dynamicColor,
                    backgroundMonitorActive = uiState.backgroundMonitorActive,
                    hasRunningActivity = hasRunningActivity,
                    hasUnreadAlerts = hasUnreadAlerts,
                    onOpenMenu = ::openDrawer,
                    onRefreshControl = { viewModel.refreshAll() },
                    onRefreshMcp = { viewModel.refreshMcpServers() },
                    onRevokeDevice = viewModel::revokeDevice,
                    onOpenAlertConversation = viewModel::openSession,
                    onRespondAlert = viewModel::respondToAlert,
                    onToggleDarkTheme = viewModel::toggleDarkTheme,
                    onToggleDynamicColor = viewModel::toggleDynamicColor,
                    onToggleBackgroundMonitor = viewModel::toggleBackgroundMonitor,
                    onUnpair = viewModel::unpair,
                    snackbarHost = sharedSnackbarHost,
                )
            }
        }

            val topPending = pendingActions.firstOrNull()
            if (topPending != null) {
                ActionPromptBanner(
                    alert = topPending,
                    pendingCount = pendingActions.size,
                    isResponding = uiState.respondingAlertIds.contains(topPending.id),
                    onApprove = { viewModel.respondToAlert(topPending, decision = "allow") },
                    onDeny = { viewModel.respondToAlert(topPending, decision = "deny") },
                    onAnswer = { answerText ->
                        viewModel.respondToAlert(topPending, decision = "answer", answer = answerText)
                    },
                    onDismiss = { viewModel.respondToAlert(topPending, decision = "dismiss") },
                    onOpenSession = { convId -> viewModel.openSession(convId) },
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .statusBarsPadding()
                        .padding(top = 56.dp, start = 12.dp, end = 12.dp),
                )
            }
        }
    }

    if (showModelPicker) {
        ModelPickerBottomSheet(
            selectedModel = uiState.selectedModel,
            models = uiState.availableModels,
            hostName = hostName,
            streamState = uiState.streamState,
            overview = uiState.overview,
            onSelectModel = viewModel::setSelectedModel,
            onDismiss = { showModelPicker = false },
        )
    }

    if (uiState.diffSheetVisible) {
        WorkspaceDiffBottomSheet(
            title = uiState.diffTitle,
            diffSummary = uiState.workspaceDiff,
            isLoadingList = uiState.isLoadingDiff,
            errorMessage = uiState.diffError,
            expandedFiles = uiState.expandedDiffFiles,
            fileDiffCache = uiState.fileDiffCache,
            loadingFiles = uiState.loadingDiffFiles,
            onToggleFile = viewModel::toggleDiffFile,
            onRefresh = viewModel::refreshWorkspaceDiff,
            onDismiss = viewModel::closeDiffViewer,
        )
    }

    if (uiState.filePreviewVisible) {
        FilePreviewBottomSheet(
            title = uiState.filePreviewTitle,
            path = uiState.filePreviewPath,
            preview = uiState.filePreviewResponse,
            imageBytes = uiState.filePreviewImageBytes,
            isLoading = uiState.isLoadingFilePreview,
            errorMessage = uiState.filePreviewError,
            onDismiss = viewModel::closeFilePreview,
        )
    }
}
