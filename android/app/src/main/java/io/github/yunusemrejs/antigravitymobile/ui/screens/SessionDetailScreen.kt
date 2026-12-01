package io.github.yunusemrejs.antigravitymobile.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Archive
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Difference
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.Hub
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.PushPin
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.StarOutline
import androidx.compose.material.icons.rounded.Terminal
import androidx.compose.material.icons.rounded.Unarchive
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.yunusemrejs.antigravitymobile.data.ModelCatalogEntry
import io.github.yunusemrejs.antigravitymobile.data.OutboxEntry
import io.github.yunusemrejs.antigravitymobile.data.ProjectInfo
import io.github.yunusemrejs.antigravitymobile.data.SessionDetailResponse
import io.github.yunusemrejs.antigravitymobile.data.Swarm
import io.github.yunusemrejs.antigravitymobile.data.ToolCallSummary
import io.github.yunusemrejs.antigravitymobile.data.TranscriptEvent
import io.github.yunusemrejs.antigravitymobile.ui.components.AntigravityLogoMark
import io.github.yunusemrejs.antigravitymobile.ui.components.ChatComposerPill
import io.github.yunusemrejs.antigravitymobile.ui.components.ChatTopBar
import io.github.yunusemrejs.antigravitymobile.ui.components.ComposerOptionsBottomSheet
import io.github.yunusemrejs.antigravitymobile.ui.components.DEFAULT_ANTIGRAVITY_MODELS
import io.github.yunusemrejs.antigravitymobile.ui.components.MarkdownText
import io.github.yunusemrejs.antigravitymobile.ui.components.PulsingLiveDot
import io.github.yunusemrejs.antigravitymobile.ui.components.formatRelativeTime
import io.github.yunusemrejs.antigravitymobile.ui.components.shortModelName
import io.github.yunusemrejs.antigravitymobile.ui.theme.LocalAntigravityStatusColors
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.launch

@Immutable
private data class StarterPromptCard(
    val title: String,
    val subtitle: String,
    val prompt: String,
)

private val EMPTY_CHAT_STARTERS = listOf(
    StarterPromptCard(
        title = "Workspace status",
        subtitle = "Active sessions & open tasks",
        prompt = "Give me a concise status summary of the current workspace and open tasks.",
    ),
    StarterPromptCard(
        title = "Run test suite",
        subtitle = "Verify builds & flag failures",
        prompt = "Run the project's test suite and report any failures with file and line numbers.",
    ),
    StarterPromptCard(
        title = "Review git diff",
        subtitle = "Inspect uncommitted changes",
        prompt = "Summarize the uncommitted git diff and flag any edge cases or regressions.",
    ),
    StarterPromptCard(
        title = "Continue work",
        subtitle = "Pick up the latest open task",
        prompt = "Continue the most recent unfinished task from where it left off.",
    ),
)

@Immutable
private data class KeyedTranscriptEvent(
    val key: String,
    val event: TranscriptEvent,
)

/**
 * ChatGPT Mobile-caliber Unified Chat Surface (`ChatScreen`):
 * - When `selectedSessionId == null`: serene Empty Chat welcome canvas with geometric Antigravity
 *   mark, `"What are we building?"`, and 4 aligned 2x2 starter cards.
 * - When `selectedSessionId != null`: bottom-anchored virtualized transcript (`reverseLayout = true`)
 *   with upward cursor pagination, 1-tap Pinned Swarm Banner + top-bar Swarm shortcut, syntax-highlighted
 *   code blocks, GFM Markdown tables, interactive tool/thinking pill chips, and Floating Pill Composer.
 */
@Composable
fun ChatScreen(
    selectedSessionId: String?,
    detail: SessionDetailResponse?,
    optimisticMessages: List<TranscriptEvent>,
    continuationNote: String?,
    selectedModel: String,
    availableModels: List<ModelCatalogEntry> = DEFAULT_ANTIGRAVITY_MODELS,
    projects: List<ProjectInfo>,
    composerProject: ProjectInfo?,
    returnToProject: ProjectInfo?,
    hasRunningActivity: Boolean,
    hasUnreadAlerts: Boolean,
    isLoading: Boolean,
    isLoadingOlderEvents: Boolean = false,
    isSendingPrompt: Boolean,
    onOpenMenu: () -> Unit,
    onBackToProject: () -> Unit,
    onOpenModelPicker: () -> Unit,
    onSelectModel: (String) -> Unit,
    onSelectComposerProject: (ProjectInfo?) -> Unit,
    onNewChat: () -> Unit,
    onRefreshSession: () -> Unit,
    onLoadOlderMessages: () -> Unit = {},
    onStartNewSession: (prompt: String, model: String, project: ProjectInfo?) -> Unit,
    onSendFollowUp: (prompt: String, model: String) -> Unit,
    onTogglePin: (Boolean) -> Unit,
    onToggleStar: (Boolean) -> Unit,
    onToggleArchive: (Boolean) -> Unit,
    onRename: (String) -> Unit,
    onDelete: () -> Unit,
    onOpenAttachedSwarm: (String) -> Unit,
    onOpenWorkspaceDiff: () -> Unit = {},
    onLinkClick: (href: String, label: String) -> Unit = { _, _ -> },
    onLoadImageBytes: (suspend (String) -> ByteArray?)? = null,
    snackbarHost: @Composable () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val session = detail?.session
    val attachedSwarm = detail?.swarm
    val statusColors = LocalAntigravityStatusColors.current
    val listState = rememberLazyListState()
    val scope = rememberCoroutineScope()

    var promptText by rememberSaveable { mutableStateOf("") }
    var showMenu by remember { mutableStateOf(false) }
    var showComposerOptions by remember { mutableStateOf(false) }
    var showDeleteDialog by remember { mutableStateOf(false) }
    var showRenameDialog by remember { mutableStateOf(false) }
    var renameInput by remember(session?.title) { mutableStateOf(session?.title.orEmpty()) }

    val isExistingChat = selectedSessionId != null
    val mergedEvents = remember(detail?.events, optimisticMessages) {
        (detail?.events.orEmpty()) + optimisticMessages
    }
    val reversedKeyedEvents = remember(mergedEvents) {
        val seen = HashMap<String, Int>(mergedEvents.size)
        mergedEvents.asReversed().map { ev ->
            val base = "${ev.conversationId.orEmpty()}-${ev.stepIndex}-${ev.role}-${ev.timestamp.orEmpty()}-${ev.text.hashCode()}"
            val occurrence = (seen[base] ?: 0) + 1
            seen[base] = occurrence
            val uniqueKey = if (occurrence == 1) base else "$base#$occurrence"
            KeyedTranscriptEvent(key = uniqueKey, event = ev)
        }
    }
    val pendingOutbox = remember(detail?.outbox, mergedEvents) {
        val seenTexts = mergedEvents.map { it.text.trim() }.toSet()
        detail?.outbox.orEmpty().filter { !it.delivered && !seenTexts.contains(it.text.trim()) }
    }
    val reversedOutbox = remember(pendingOutbox) { pendingOutbox.asReversed() }
    val isLiveWorking = isExistingChat && (
        isSendingPrompt ||
            detail?.activeStatus.equals("running", ignoreCase = true) ||
            session?.status.equals("running", ignoreCase = true)
        )
    val hasMoreOlder = detail?.hasMore == true
    val totalItems = reversedKeyedEvents.size + reversedOutbox.size + if (isLiveWorking) 1 else 0

    // With reverseLayout = true, item index 0 is anchored at the bottom (latest message)
    val showScrollToBottom by remember {
        derivedStateOf {
            listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > 220
        }
    }

    // Always snap cleanly to the newest message at the bottom when opening/switching a session
    LaunchedEffect(selectedSessionId) {
        if (selectedSessionId != null) {
            listState.scrollToItem(0)
        }
    }

    // Keep pinned to newest message when a fresh turn arrives while user is already at the bottom
    LaunchedEffect(totalItems) {
        if (isExistingChat && totalItems > 0 && !showScrollToBottom && listState.firstVisibleItemIndex <= 1) {
            listState.scrollToItem(0)
        }
    }

    // Upward virtualized infinite scroll: fetch older page when approaching top of transcript
    LaunchedEffect(listState, selectedSessionId, hasMoreOlder, isLoadingOlderEvents) {
        if (!isExistingChat || !hasMoreOlder) return@LaunchedEffect
        snapshotFlow {
            val info = listState.layoutInfo
            val lastVisibleIdx = info.visibleItemsInfo.lastOrNull()?.index ?: 0
            val count = info.totalItemsCount
            count > 0 && lastVisibleIdx >= count - 5
        }
            .distinctUntilChanged()
            .collect { nearOlderEdge ->
                if (nearOlderEdge && !isLoadingOlderEvents) {
                    onLoadOlderMessages()
                }
            }
    }

    fun submitCurrentPrompt() {
        val clean = promptText.trim()
        if (clean.isEmpty() || isSendingPrompt) return
        promptText = ""
        if (isExistingChat) {
            onSendFollowUp(clean, selectedModel)
        } else {
            onStartNewSession(clean, selectedModel, composerProject)
        }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = snackbarHost,
        topBar = {
            ChatTopBar(
                selectedModel = selectedModel,
                models = availableModels,
                showBackArrow = isExistingChat && returnToProject != null,
                backLabel = returnToProject?.let { "Back to ${it.name}" } ?: "Back",
                hasRunningActivity = hasRunningActivity,
                hasUnreadAlerts = hasUnreadAlerts,
                onOpenMenu = onOpenMenu,
                onBack = onBackToProject,
                onOpenModelPicker = onOpenModelPicker,
                onNewChat = if (isExistingChat) null else onNewChat,
                extraActions = {
                    if (isExistingChat && session != null) {
                        if (attachedSwarm != null) {
                            val swarmActive = attachedSwarm.status.equals("active", ignoreCase = true) ||
                                attachedSwarm.activeCount > 0
                            IconButton(
                                onClick = { onOpenAttachedSwarm(attachedSwarm.id) },
                                modifier = Modifier.size(44.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(
                                        imageVector = Icons.Rounded.Hub,
                                        contentDescription = "Open Swarm",
                                        tint = if (swarmActive) statusColors.running else MaterialTheme.colorScheme.onSurface,
                                        modifier = Modifier.size(20.dp),
                                    )
                                    if (swarmActive) {
                                        Box(
                                            modifier = Modifier
                                                .align(Alignment.TopEnd)
                                                .size(7.dp)
                                                .clip(CircleShape)
                                                .background(statusColors.running),
                                        )
                                    }
                                }
                            }
                        }
                        if (!session.workspacePath.isNullOrBlank()) {
                            IconButton(
                                onClick = onOpenWorkspaceDiff,
                                modifier = Modifier.size(44.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Difference,
                                    contentDescription = "Files changed",
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                        }
                        Box {
                            IconButton(
                                onClick = { showMenu = true },
                                modifier = Modifier.size(44.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.MoreVert,
                                    contentDescription = "Chat actions",
                                    modifier = Modifier.size(21.dp),
                                )
                            }
                            DropdownMenu(
                                expanded = showMenu,
                                onDismissRequest = { showMenu = false },
                                containerColor = statusColors.sidebarSurface,
                            ) {
                                if (!session.workspacePath.isNullOrBlank()) {
                                    DropdownMenuItem(
                                        text = { Text("Files changed (Git diff)") },
                                        leadingIcon = { Icon(Icons.Rounded.Difference, contentDescription = null) },
                                        onClick = {
                                            showMenu = false
                                            onOpenWorkspaceDiff()
                                        },
                                    )
                                }
                                DropdownMenuItem(
                                    text = { Text("Refresh history") },
                                    leadingIcon = { Icon(Icons.Rounded.Refresh, contentDescription = null) },
                                    onClick = {
                                        showMenu = false
                                        onRefreshSession()
                                    },
                                )
                                val attachedSwarmId = attachedSwarm?.id
                                if (!attachedSwarmId.isNullOrBlank()) {
                                    DropdownMenuItem(
                                        text = { Text("Open attached Swarm") },
                                        leadingIcon = { Icon(Icons.Rounded.Hub, contentDescription = null) },
                                        onClick = {
                                            showMenu = false
                                            onOpenAttachedSwarm(attachedSwarmId)
                                        },
                                    )
                                }
                                DropdownMenuItem(
                                    text = { Text(if (session.pinned) "Unpin chat" else "Pin chat") },
                                    leadingIcon = { Icon(Icons.Rounded.PushPin, contentDescription = null) },
                                    onClick = {
                                        showMenu = false
                                        onTogglePin(!session.pinned)
                                    },
                                )
                                DropdownMenuItem(
                                    text = { Text(if (session.starred) "Remove star" else "Star chat") },
                                    leadingIcon = {
                                        Icon(
                                            if (session.starred) Icons.Rounded.Star else Icons.Rounded.StarOutline,
                                            contentDescription = null,
                                            tint = if (session.starred) statusColors.waiting else MaterialTheme.colorScheme.onSurface,
                                        )
                                    },
                                    onClick = {
                                        showMenu = false
                                        onToggleStar(!session.starred)
                                    },
                                )
                                DropdownMenuItem(
                                    text = { Text("Rename") },
                                    leadingIcon = { Icon(Icons.Rounded.Edit, contentDescription = null) },
                                    onClick = {
                                        showMenu = false
                                        renameInput = session.title
                                        showRenameDialog = true
                                    },
                                )
                                DropdownMenuItem(
                                    text = { Text(if (session.archived) "Unarchive" else "Archive") },
                                    leadingIcon = {
                                        Icon(
                                            if (session.archived) Icons.Rounded.Unarchive else Icons.Rounded.Archive,
                                            contentDescription = null,
                                        )
                                    },
                                    onClick = {
                                        showMenu = false
                                        onToggleArchive(!session.archived)
                                    },
                                )
                                HorizontalDivider(color = statusColors.borderSubtle)
                                DropdownMenuItem(
                                    text = { Text("Delete", color = MaterialTheme.colorScheme.error) },
                                    leadingIcon = {
                                        Icon(
                                            Icons.Rounded.DeleteOutline,
                                            contentDescription = null,
                                            tint = MaterialTheme.colorScheme.error,
                                        )
                                    },
                                    onClick = {
                                        showMenu = false
                                        showDeleteDialog = true
                                    },
                                )
                            }
                        }
                    }
                },
            )
        },
        modifier = modifier.fillMaxSize(),
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(top = innerPadding.calculateTopPadding()),
        ) {
            // 1-tap Pinned Live Swarm Strip whenever this session has an attached Swarm
            if (isExistingChat && attachedSwarm != null) {
                AttachedSwarmBanner(
                    swarm = attachedSwarm,
                    onOpen = { onOpenAttachedSwarm(attachedSwarm.id) },
                )
            }

            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
            ) {
                when {
                    !isExistingChat -> {
                        EmptyChatWelcomeCanvas(
                            selectedProject = composerProject,
                            onPickStarter = { starterPrompt ->
                                onStartNewSession(starterPrompt, selectedModel, composerProject)
                            },
                        )
                    }

                    isLoading && detail == null -> {
                        Box(contentAlignment = Alignment.Center, modifier = Modifier.fillMaxSize()) {
                            CircularProgressIndicator(strokeWidth = 2.dp)
                        }
                    }

                    detail == null && mergedEvents.isEmpty() -> {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center,
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(24.dp),
                        ) {
                            Text(
                                text = "Unable to load conversation history.",
                                style = MaterialTheme.typography.bodyLarge,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                textAlign = TextAlign.Center,
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            TextButton(onClick = onRefreshSession) {
                                Text("Retry")
                            }
                        }
                    }

                    else -> {
                        LazyColumn(
                            state = listState,
                            reverseLayout = true,
                            contentPadding = PaddingValues(
                                start = 16.dp,
                                end = 16.dp,
                                top = 12.dp,
                                bottom = 22.dp,
                            ),
                            verticalArrangement = Arrangement.spacedBy(20.dp),
                            modifier = Modifier.fillMaxSize(),
                        ) {
                            // Bottom-most item (index 0): live working indicator
                            if (isLiveWorking) {
                                item(
                                    key = "live_working_indicator",
                                    contentType = "working",
                                ) {
                                    Surface(
                                        color = statusColors.runningContainer.copy(alpha = 0.7f),
                                        border = BorderStroke(1.dp, statusColors.running.copy(alpha = 0.28f)),
                                        shape = RoundedCornerShape(999.dp),
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
                                        ) {
                                            PulsingLiveDot(
                                                color = statusColors.running,
                                                size = 8.dp,
                                                pulsing = true,
                                            )
                                            Text(
                                                text = "Antigravity is working…",
                                                style = MaterialTheme.typography.labelMedium,
                                                color = MaterialTheme.colorScheme.onSurface,
                                            )
                                        }
                                    }
                                }
                            }

                            // Pending queued outbox messages (newest at bottom)
                            if (reversedOutbox.isNotEmpty()) {
                                items(
                                    items = reversedOutbox,
                                    key = { "outbox_${it.id}" },
                                    contentType = { "outbox" },
                                ) { entry ->
                                    QueuedOutboxBubble(entry = entry)
                                }
                            }

                            // Virtualized transcript messages (newest at bottom, oldest at top)
                            if (reversedKeyedEvents.isEmpty() && !isLiveWorking) {
                                item(
                                    key = "empty_session_transcript",
                                    contentType = "empty",
                                ) {
                                    Text(
                                        text = "No messages yet. Send a message below to continue this session.",
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        textAlign = TextAlign.Center,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(vertical = 32.dp),
                                    )
                                }
                            } else {
                                items(
                                    items = reversedKeyedEvents,
                                    key = { it.key },
                                    contentType = { it.event.role.lowercase() },
                                ) { keyed ->
                                    EditorialChatMessageRow(
                                        event = keyed.event,
                                        availableModels = availableModels,
                                        onLinkClick = onLinkClick,
                                        onLoadImageBytes = onLoadImageBytes,
                                    )
                                }
                            }

                            // Upward pagination loader / trigger pill at top of transcript
                            if (hasMoreOlder || isLoadingOlderEvents) {
                                item(
                                    key = "older_messages_loader",
                                    contentType = "loader",
                                ) {
                                    Box(
                                        contentAlignment = Alignment.Center,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(vertical = 4.dp),
                                    ) {
                                        Surface(
                                            onClick = { if (!isLoadingOlderEvents) onLoadOlderMessages() },
                                            color = statusColors.surfaceElevated,
                                            border = BorderStroke(1.dp, statusColors.borderSubtle),
                                            shape = RoundedCornerShape(999.dp),
                                        ) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp),
                                            ) {
                                                if (isLoadingOlderEvents) {
                                                    CircularProgressIndicator(
                                                        strokeWidth = 2.dp,
                                                        modifier = Modifier.size(13.dp),
                                                    )
                                                    Text(
                                                        text = "Loading earlier messages…",
                                                        style = MaterialTheme.typography.labelMedium,
                                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                    )
                                                } else {
                                                    val remaining = detail?.oldestIndex ?: 0
                                                    Text(
                                                        text = if (remaining > 0) {
                                                            "Load earlier messages ($remaining older)"
                                                        } else {
                                                            "Load earlier messages"
                                                        },
                                                        style = MaterialTheme.typography.labelMedium,
                                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            // Subtle top context header for active session
                            if (session != null) {
                                item(
                                    key = "chat_context_caption",
                                    contentType = "caption",
                                ) {
                                    val totalCount = detail?.totalEvents?.takeIf { it > 0 } ?: mergedEvents.size
                                    val contextMeta = buildList {
                                        add(session.title.ifBlank { "Untitled chat" })
                                        session.projectName?.takeIf { it.isNotBlank() }?.let { add(it) }
                                        if (totalCount > 0) add("$totalCount turns")
                                    }.joinToString(" · ")
                                    Text(
                                        text = contextMeta,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        textAlign = TextAlign.Center,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(top = 2.dp, bottom = 4.dp),
                                    )
                                }
                            }
                        }

                        // Centered floating scroll-to-bottom pill right above composer
                        androidx.compose.animation.AnimatedVisibility(
                            visible = showScrollToBottom,
                            enter = fadeIn(),
                            exit = fadeOut(),
                            modifier = Modifier
                                .align(Alignment.BottomCenter)
                                .padding(bottom = 10.dp),
                        ) {
                            Surface(
                                onClick = {
                                    scope.launch {
                                        listState.animateScrollToItem(0)
                                    }
                                },
                                shape = CircleShape,
                                color = statusColors.composerPill,
                                border = BorderStroke(1.dp, statusColors.borderSubtle),
                                shadowElevation = 4.dp,
                                modifier = Modifier.size(38.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(
                                        imageVector = Icons.Rounded.KeyboardArrowDown,
                                        contentDescription = "Scroll to latest message",
                                        tint = MaterialTheme.colorScheme.onSurface,
                                        modifier = Modifier.size(20.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // Signature ChatGPT Floating Rounded Pill Composer
            ChatComposerPill(
                value = promptText,
                onValueChange = { promptText = it },
                onSend = ::submitCurrentPrompt,
                placeholder = if (!isExistingChat && composerProject != null) {
                    "Message in ${composerProject.name}"
                } else {
                    "Message Antigravity"
                },
                isSending = isSendingPrompt,
                onPlusClick = { showComposerOptions = true },
                selectedProjectBadge = if (!isExistingChat) composerProject?.name else null,
                onClearProjectBadge = if (!isExistingChat && composerProject != null) {
                    { onSelectComposerProject(null) }
                } else {
                    null
                },
                captionNote = if (isExistingChat) continuationNote else null,
            )
        }
    }

    if (showComposerOptions) {
        ComposerOptionsBottomSheet(
            selectedModel = selectedModel,
            models = availableModels,
            projects = projects,
            selectedProject = composerProject,
            showProjectPicker = !isExistingChat,
            onSelectModel = onSelectModel,
            onSelectProject = onSelectComposerProject,
            onPickQuickPrompt = { quickPrompt ->
                promptText = quickPrompt
            },
            onDismiss = { showComposerOptions = false },
        )
    }

    if (showDeleteDialog && session != null) {
        AlertDialog(
            onDismissRequest = { showDeleteDialog = false },
            containerColor = statusColors.sidebarSurface,
            title = { Text("Delete chat?") },
            text = {
                Text(
                    "Permanently delete \"${session.title}\"? This sends X-Confirm-Delete: true to Antigravity and cannot be undone."
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showDeleteDialog = false
                        onDelete()
                    },
                    colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
                ) {
                    Text("Delete")
                }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteDialog = false }) { Text("Cancel") }
            },
        )
    }

    if (showRenameDialog && session != null) {
        AlertDialog(
            onDismissRequest = { showRenameDialog = false },
            containerColor = statusColors.sidebarSurface,
            title = { Text("Rename chat") },
            text = {
                OutlinedTextField(
                    value = renameInput,
                    onValueChange = { renameInput = it },
                    label = { Text("Title") },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        val trimmed = renameInput.trim()
                        if (trimmed.isNotEmpty()) onRename(trimmed)
                        showRenameDialog = false
                    },
                ) {
                    Text("Save")
                }
            },
            dismissButton = {
                TextButton(onClick = { showRenameDialog = false }) { Text("Cancel") }
            },
        )
    }
}

/**
 * Serene ChatGPT Mobile Empty Chat Welcome Canvas:
 * Centered geometric Antigravity orbital delta mark + `"What are we building?"`
 * + 4 subtle 2×2 starter cards.
 */
@Composable
private fun EmptyChatWelcomeCanvas(
    selectedProject: ProjectInfo?,
    onPickStarter: (String) -> Unit,
) {
    val statusColors = LocalAntigravityStatusColors.current

    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 20.dp),
    ) {
        AntigravityLogoMark(size = 50.dp)
        Spacer(modifier = Modifier.height(16.dp))
        Text(
            text = "What are we building?",
            style = MaterialTheme.typography.headlineMedium,
            color = MaterialTheme.colorScheme.onBackground,
            textAlign = TextAlign.Center,
        )

        if (selectedProject != null) {
            Spacer(modifier = Modifier.height(8.dp))
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.FolderOpen,
                    contentDescription = null,
                    tint = statusColors.running,
                    modifier = Modifier.size(15.dp),
                )
                Text(
                    text = selectedProject.name,
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        Spacer(modifier = Modifier.height(28.dp))

        // Clean 2x2 starter prompt cards with uniform aligned geometry
        Column(
            verticalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            for (rowPair in EMPTY_CHAT_STARTERS.chunked(2)) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(IntrinsicSize.Min),
                ) {
                    for (card in rowPair) {
                        Surface(
                            onClick = { onPickStarter(card.prompt) },
                            color = statusColors.surfaceElevated,
                            border = BorderStroke(1.dp, statusColors.borderSubtle),
                            shape = RoundedCornerShape(16.dp),
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                                .heightIn(min = 84.dp),
                        ) {
                            Column(
                                verticalArrangement = Arrangement.Top,
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(horizontal = 14.dp, vertical = 13.dp),
                            ) {
                                Text(
                                    text = card.title,
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Medium,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    text = card.subtitle,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    minLines = 2,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

/**
 * Pinned 1-tap Live Swarm Banner directly beneath the Chat Top Bar whenever a session
 * has an attached Swarm. Eliminates hunting through overflow menus.
 */
@Composable
private fun AttachedSwarmBanner(
    swarm: Swarm,
    onOpen: () -> Unit,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val isActive = swarm.status.equals("active", ignoreCase = true) || swarm.activeCount > 0
    val bgColor = if (isActive) statusColors.runningContainer else statusColors.surfaceElevated
    val borderColor = if (isActive) {
        statusColors.running.copy(alpha = 0.42f)
    } else {
        statusColors.borderSubtle
    }
    val metaLine = buildString {
        if (swarm.activeCount > 0) {
            append("${swarm.activeCount} working")
            if (swarm.memberCount > 0) append(" / ${swarm.memberCount}")
        } else if (swarm.memberCount > 0) {
            append("${swarm.memberCount} workers")
        }
        if (swarm.messageCount > 0) {
            if (isNotEmpty()) append(" · ")
            append("${swarm.messageCount} posts")
        }
        if (isEmpty()) {
            append(if (isActive) "Live board active" else "View swarm board")
        }
    }

    Surface(
        onClick = onOpen,
        color = bgColor,
        border = BorderStroke(1.dp, borderColor),
        shape = RoundedCornerShape(14.dp),
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 6.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 9.dp),
        ) {
            Box(contentAlignment = Alignment.Center) {
                Surface(
                    color = if (isActive) {
                        statusColors.running.copy(alpha = 0.16f)
                    } else {
                        statusColors.neutralContainer
                    },
                    shape = CircleShape,
                    modifier = Modifier.size(30.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.Rounded.Hub,
                            contentDescription = null,
                            tint = if (isActive) statusColors.running else MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(16.dp),
                        )
                    }
                }
            }

            Column(modifier = Modifier.weight(1f)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    PulsingLiveDot(
                        color = if (isActive) statusColors.running else statusColors.neutral,
                        size = 7.dp,
                        pulsing = isActive,
                    )
                    Text(
                        text = swarm.title.ifBlank { "Active Swarm" },
                        style = MaterialTheme.typography.titleMedium.copy(
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                        ),
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Text(
                    text = metaLine,
                    style = MaterialTheme.typography.labelMedium,
                    color = if (isActive) {
                        statusColors.running
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    },
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Surface(
                color = if (isActive) {
                    statusColors.running.copy(alpha = 0.18f)
                } else {
                    statusColors.composerPill
                },
                shape = RoundedCornerShape(999.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                    modifier = Modifier.padding(start = 10.dp, end = 6.dp, top = 5.dp, bottom = 5.dp),
                ) {
                    Text(
                        text = "Swarm",
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = if (isActive) statusColors.running else MaterialTheme.colorScheme.onSurface,
                    )
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.KeyboardArrowRight,
                        contentDescription = null,
                        tint = if (isActive) statusColors.running else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(15.dp),
                    )
                }
            }
        }
    }
}

/**
 * Editorial ChatGPT Mobile Message Row:
 * - User message: right-aligned asymmetric pill bubble (`maxWidth = 84%`) with subtle border.
 * - Assistant message: full-width editorial prose with syntax-highlighted code blocks, GFM tables,
 *   interactive bordered tool/thinking pill chip, and model + timestamp + Copy footer.
 * - Error message: calm rose hairline callout.
 */
@Composable
private fun EditorialChatMessageRow(
    event: TranscriptEvent,
    availableModels: List<ModelCatalogEntry> = DEFAULT_ANTIGRAVITY_MODELS,
    onLinkClick: (href: String, label: String) -> Unit = { _, _ -> },
    onLoadImageBytes: (suspend (String) -> ByteArray?)? = null,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val clipboardManager = LocalClipboardManager.current
    val isUser = event.role.equals("user", ignoreCase = true)
    val isError = event.role.equals("error", ignoreCase = true) ||
        event.status.equals("ERROR", ignoreCase = true)

    if (isUser) {
        BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
            val maxBubbleWidth = maxWidth * 0.84f
            Box(
                contentAlignment = Alignment.CenterEnd,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Surface(
                    color = statusColors.userBubble,
                    border = BorderStroke(1.dp, statusColors.borderSubtle),
                    shape = RoundedCornerShape(
                        topStart = 20.dp,
                        topEnd = 20.dp,
                        bottomStart = 20.dp,
                        bottomEnd = 6.dp,
                    ),
                    modifier = Modifier.widthIn(max = maxBubbleWidth),
                ) {
                    Column(modifier = Modifier.padding(horizontal = 15.dp, vertical = 10.dp)) {
                        Text(
                            text = event.text,
                            style = MaterialTheme.typography.bodyLarge,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                        if (event.status == "SENDING") {
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = "Sending…",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }
        }
        return
    }

    if (isError) {
        Surface(
            color = statusColors.errorContainer,
            border = BorderStroke(1.dp, statusColors.error.copy(alpha = 0.4f)),
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                verticalAlignment = Alignment.Top,
                modifier = Modifier.padding(12.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.ErrorOutline,
                    contentDescription = null,
                    tint = statusColors.error,
                    modifier = Modifier
                        .padding(top = 3.dp)
                        .size(16.dp),
                )
                Spacer(modifier = Modifier.width(8.dp))
                MarkdownText(
                    markdown = event.text.ifBlank { "Turn encountered an error." },
                    onLinkClick = onLinkClick,
                    onLoadImageBytes = onLoadImageBytes,
                    modifier = Modifier.weight(1f),
                )
            }
        }
        return
    }

    // Assistant edge-to-edge editorial prose (zero heavy outer card clutter)
    var expandedDisclosure by remember { mutableStateOf(false) }
    var copiedReply by remember(event.text) { mutableStateOf(false) }

    LaunchedEffect(copiedReply) {
        if (copiedReply) {
            delay(1800L)
            copiedReply = false
        }
    }

    Column(
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        val hasThinking = !event.thinking.isNullOrBlank()
        val hasTools = event.toolCalls.isNotEmpty()
        if (hasThinking || hasTools) {
            WorkDisclosurePill(
                thinking = event.thinking,
                toolCalls = event.toolCalls,
                expanded = expandedDisclosure,
                onToggle = { expandedDisclosure = !expandedDisclosure },
            )
        }

        if (event.text.isNotBlank()) {
            MarkdownText(
                markdown = event.text,
                textStyle = MaterialTheme.typography.bodyLarge,
                onLinkClick = onLinkClick,
                onLoadImageBytes = onLoadImageBytes,
                modifier = Modifier.fillMaxWidth(),
            )

            // Crisp assistant footer: subtle model badge + timestamp + Copy button
            val modelLabel = remember(event.model, availableModels) {
                event.model?.takeIf { it.isNotBlank() }?.let { shortModelName(it, availableModels) }
            }
            val relativeTs = remember(event.timestamp) { formatRelativeTime(event.timestamp) }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 2.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .clickable {
                            clipboardManager.setText(AnnotatedString(event.text))
                            copiedReply = true
                        }
                        .padding(horizontal = 6.dp, vertical = 4.dp),
                ) {
                    Icon(
                        imageVector = if (copiedReply) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                        contentDescription = if (copiedReply) "Copied reply" else "Copy reply",
                        tint = if (copiedReply) statusColors.running else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(14.dp),
                    )
                    Text(
                        text = if (copiedReply) "Copied" else "Copy",
                        style = MaterialTheme.typography.labelMedium,
                        color = if (copiedReply) statusColors.running else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }

                if (!modelLabel.isNullOrBlank()) {
                    Surface(
                        color = statusColors.surfaceElevated,
                        border = BorderStroke(1.dp, statusColors.borderSubtle),
                        shape = RoundedCornerShape(999.dp),
                    ) {
                        Text(
                            text = modelLabel,
                            style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                        )
                    }
                }

                if (relativeTs.isNotBlank()) {
                    Text(
                        text = relativeTs,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.72f),
                    )
                }
            }
        }
    }
}

/**
 * Interactive expandable tool & thinking disclosure pill:
 * Shows status dot, tool count, preview of unique tool names, and expands cleanly into
 * a tinted reasoning block + structured monospace tool execution list.
 */
@Composable
private fun WorkDisclosurePill(
    thinking: String?,
    toolCalls: List<ToolCallSummary>,
    expanded: Boolean,
    onToggle: () -> Unit,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val hasErrorTool = remember(toolCalls) {
        toolCalls.any { it.status.equals("ERROR", ignoreCase = true) }
    }
    val toolPreview = remember(toolCalls) {
        val unique = toolCalls.map { it.name }.distinct()
        when {
            unique.isEmpty() -> ""
            unique.size <= 2 -> unique.joinToString(", ")
            else -> "${unique.take(2).joinToString(", ")} +${unique.size - 2}"
        }
    }
    val summaryLabel = remember(thinking, toolCalls) {
        val hasThought = !thinking.isNullOrBlank()
        val count = toolCalls.size
        when {
            hasThought && count > 0 ->
                "Thought · Used $count ${if (count == 1) "tool" else "tools"}"
            count > 0 ->
                "Used $count ${if (count == 1) "tool" else "tools"}"
            else -> "Thought"
        }
    }

    Surface(
        color = statusColors.surfaceElevated,
        border = BorderStroke(
            1.dp,
            if (hasErrorTool) statusColors.error.copy(alpha = 0.4f) else statusColors.borderSubtle,
        ),
        shape = RoundedCornerShape(12.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(7.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable(onClick = onToggle)
                    .padding(horizontal = 11.dp, vertical = 8.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(7.dp)
                        .clip(CircleShape)
                        .background(if (hasErrorTool) statusColors.error else statusColors.running),
                )
                Icon(
                    imageVector = Icons.Rounded.Terminal,
                    contentDescription = null,
                    tint = if (hasErrorTool) statusColors.error else statusColors.running,
                    modifier = Modifier.size(14.dp),
                )
                Text(
                    text = summaryLabel,
                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Medium),
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.9f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (toolPreview.isNotEmpty()) {
                    Text(
                        text = toolPreview,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                } else {
                    Spacer(modifier = Modifier.weight(1f))
                }
                Icon(
                    imageVector = if (expanded) {
                        Icons.Rounded.KeyboardArrowDown
                    } else {
                        Icons.AutoMirrored.Rounded.KeyboardArrowRight
                    },
                    contentDescription = if (expanded) "Collapse details" else "Expand details",
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(16.dp),
                )
            }

            AnimatedVisibility(visible = expanded) {
                Column(
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    HorizontalDivider(color = statusColors.borderSubtle, thickness = 1.dp)
                    Column(
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(start = 11.dp, end = 11.dp, bottom = 10.dp),
                    ) {
                        if (!thinking.isNullOrBlank()) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(IntrinsicSize.Min),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .width(2.5.dp)
                                        .fillMaxHeight()
                                        .clip(RoundedCornerShape(2.dp))
                                        .background(statusColors.running.copy(alpha = 0.65f)),
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(
                                    text = thinking,
                                    style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.5.sp),
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                        for (tc in toolCalls) {
                            val isErr = tc.status.equals("ERROR", ignoreCase = true)
                            Row(
                                verticalAlignment = Alignment.Top,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .padding(top = 6.dp)
                                        .size(6.dp)
                                        .clip(CircleShape)
                                        .background(if (isErr) statusColors.error else statusColors.running),
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = tc.name,
                                        style = MaterialTheme.typography.labelSmall.copy(
                                            fontFamily = FontFamily.Monospace,
                                            fontWeight = FontWeight.SemiBold,
                                        ),
                                        color = if (isErr) statusColors.error else MaterialTheme.colorScheme.onSurface,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    if (!tc.summary.isNullOrBlank()) {
                                        Text(
                                            text = tc.summary,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun QueuedOutboxBubble(entry: OutboxEntry) {
    val statusColors = LocalAntigravityStatusColors.current
    BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
        val maxBubbleWidth = maxWidth * 0.82f
        Box(
            contentAlignment = Alignment.CenterEnd,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Surface(
                color = statusColors.waitingContainer,
                border = BorderStroke(1.dp, statusColors.waiting.copy(alpha = 0.35f)),
                shape = RoundedCornerShape(20.dp),
                modifier = Modifier.widthIn(max = maxBubbleWidth),
            ) {
                Column(modifier = Modifier.padding(horizontal = 15.dp, vertical = 10.dp)) {
                    Text(
                        text = entry.text,
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "Queued in local bridge outbox",
                        style = MaterialTheme.typography.labelSmall,
                        color = statusColors.waiting,
                    )
                }
            }
        }
    }
}
