package io.github.yunusemrejs.antigravitymobile.ui.screens

import androidx.compose.animation.AnimatedVisibility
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.yunusemrejs.antigravitymobile.data.ModelCatalogEntry
import io.github.yunusemrejs.antigravitymobile.data.OutboxEntry
import io.github.yunusemrejs.antigravitymobile.data.ProjectInfo
import io.github.yunusemrejs.antigravitymobile.data.SessionDetailResponse
import io.github.yunusemrejs.antigravitymobile.data.ToolCallSummary
import io.github.yunusemrejs.antigravitymobile.data.TranscriptEvent
import io.github.yunusemrejs.antigravitymobile.ui.components.AntigravityLogoMark
import io.github.yunusemrejs.antigravitymobile.ui.components.ChatComposerPill
import io.github.yunusemrejs.antigravitymobile.ui.components.ChatTopBar
import io.github.yunusemrejs.antigravitymobile.ui.components.ComposerOptionsBottomSheet
import io.github.yunusemrejs.antigravitymobile.ui.components.DEFAULT_ANTIGRAVITY_MODELS
import io.github.yunusemrejs.antigravitymobile.ui.components.MarkdownText
import io.github.yunusemrejs.antigravitymobile.ui.components.PulsingLiveDot
import io.github.yunusemrejs.antigravitymobile.ui.theme.LocalAntigravityStatusColors
import kotlinx.coroutines.delay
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

/**
 * ChatGPT Mobile-caliber Unified Chat Surface (`ChatScreen`):
 * - When `selectedSessionId == null`: serene Empty Chat welcome canvas with geometric Antigravity
 *   mark, `"What are we building?"`, and 4 subtle 2x2 starter cards.
 * - When `selectedSessionId != null`: editorial full-width transcript with right-aligned borderless
 *   user pill bubbles (`maxWidth = 82%`), edge-to-edge Markdown assistant prose + copyable code
 *   blocks, quiet 1-line `"Worked with N tools ›"` disclosure, subtle Copy button under assistant
 *   replies, centered floating scroll-to-bottom pill, and signature Floating Pill Composer.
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
    isSendingPrompt: Boolean,
    onOpenMenu: () -> Unit,
    onBackToProject: () -> Unit,
    onOpenModelPicker: () -> Unit,
    onSelectModel: (String) -> Unit,
    onSelectComposerProject: (ProjectInfo?) -> Unit,
    onNewChat: () -> Unit,
    onRefreshSession: () -> Unit,
    onStartNewSession: (prompt: String, model: String, project: ProjectInfo?) -> Unit,
    onSendFollowUp: (prompt: String, model: String) -> Unit,
    onTogglePin: (Boolean) -> Unit,
    onToggleStar: (Boolean) -> Unit,
    onToggleArchive: (Boolean) -> Unit,
    onRename: (String) -> Unit,
    onDelete: () -> Unit,
    onOpenAttachedSwarm: (String) -> Unit,
    onOpenWorkspaceDiff: () -> Unit = {},
    snackbarHost: @Composable () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val session = detail?.session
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
    val pendingOutbox = remember(detail?.outbox, mergedEvents) {
        val seenTexts = mergedEvents.map { it.text.trim() }.toSet()
        detail?.outbox.orEmpty().filter { !it.delivered && !seenTexts.contains(it.text.trim()) }
    }
    val isLiveWorking = isExistingChat && (
        isSendingPrompt ||
            detail?.activeStatus.equals("running", ignoreCase = true) ||
            session?.status.equals("running", ignoreCase = true)
        )
    val totalItems = mergedEvents.size + pendingOutbox.size + if (isLiveWorking) 1 else 0

    val showScrollToBottom by remember(totalItems) {
        derivedStateOf {
            val lastVisible = listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
            totalItems > 3 && lastVisible < totalItems - 1
        }
    }

    LaunchedEffect(selectedSessionId, totalItems) {
        if (isExistingChat && totalItems > 0 && !showScrollToBottom) {
            listState.scrollToItem((totalItems - 1).coerceAtLeast(0))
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
                onNewChat = onNewChat,
                extraActions = {
                    if (isExistingChat && session != null) {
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
                                val attachedSwarmId = detail?.swarm?.id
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
                            contentPadding = PaddingValues(
                                start = 16.dp,
                                end = 16.dp,
                                top = 8.dp,
                                bottom = 20.dp,
                            ),
                            verticalArrangement = Arrangement.spacedBy(20.dp),
                            modifier = Modifier.fillMaxSize(),
                        ) {
                            // Subtle editorial context subtitle for active chat
                            if (session != null) {
                                item(key = "chat_context_caption") {
                                    val contextMeta = buildList {
                                        add(session.title.ifBlank { "Untitled chat" })
                                        session.projectName?.takeIf { it.isNotBlank() }?.let { add(it) }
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
                                            .padding(bottom = 4.dp),
                                    )
                                }
                            }

                            if (mergedEvents.isEmpty() && !isLiveWorking) {
                                item(key = "empty_session_transcript") {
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
                                    items = mergedEvents,
                                    key = { "${it.stepIndex}-${it.role}-${it.timestamp.orEmpty()}" },
                                ) { event ->
                                    EditorialChatMessageRow(event = event)
                                }
                            }

                            if (pendingOutbox.isNotEmpty()) {
                                items(pendingOutbox, key = { "outbox_${it.id}" }) { entry ->
                                    QueuedOutboxBubble(entry = entry)
                                }
                            }

                            if (isLiveWorking) {
                                item(key = "live_working_indicator") {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        modifier = Modifier.padding(top = 4.dp),
                                    ) {
                                        PulsingLiveDot(
                                            color = statusColors.running,
                                            size = 8.dp,
                                            pulsing = true,
                                        )
                                        Text(
                                            text = "Antigravity is working…",
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                            }
                        }

                        // Centered floating scroll-to-bottom pill right above composer
                        if (showScrollToBottom) {
                            Surface(
                                onClick = {
                                    scope.launch {
                                        listState.animateScrollToItem((totalItems - 1).coerceAtLeast(0))
                                    }
                                },
                                shape = CircleShape,
                                color = statusColors.composerPill,
                                border = BorderStroke(1.dp, statusColors.borderSubtle),
                                shadowElevation = 4.dp,
                                modifier = Modifier
                                    .align(Alignment.BottomCenter)
                                    .padding(bottom = 10.dp)
                                    .size(38.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(
                                        imageVector = Icons.Rounded.KeyboardArrowDown,
                                        contentDescription = "Scroll to bottom",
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
 * Editorial ChatGPT Mobile Message Row:
 * - User message: right-aligned borderless pill bubble (`maxWidth = 82%`).
 * - Assistant message: full-width edge-to-edge editorial prose with rendered Markdown,
 *   styled copyable Code Blocks, quiet 1-line `"Worked with N tools ›"` disclosure,
 *   and subtle Copy button under replies.
 * - Error message: calm rose hairline callout.
 */
@Composable
private fun EditorialChatMessageRow(event: TranscriptEvent) {
    val statusColors = LocalAntigravityStatusColors.current
    val clipboardManager = LocalClipboardManager.current
    val isUser = event.role.equals("user", ignoreCase = true)
    val isError = event.role.equals("error", ignoreCase = true) ||
        event.status.equals("ERROR", ignoreCase = true)

    if (isUser) {
        BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
            val maxBubbleWidth = maxWidth * 0.82f
            Box(
                contentAlignment = Alignment.CenterEnd,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Surface(
                    color = statusColors.userBubble,
                    shape = RoundedCornerShape(20.dp),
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
                    modifier = Modifier.weight(1f),
                )
            }
        }
        return
    }

    // Assistant edge-to-edge editorial prose (zero box/card clutter)
    var expandedDisclosure by remember { mutableStateOf(false) }
    var copiedReply by remember(event.text) { mutableStateOf(false) }

    LaunchedEffect(copiedReply) {
        if (copiedReply) {
            delay(1800L)
            copiedReply = false
        }
    }

    Column(
        verticalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        val hasThinking = !event.thinking.isNullOrBlank()
        val hasTools = event.toolCalls.isNotEmpty()
        if (hasThinking || hasTools) {
            QuietWorkDisclosure(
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
                modifier = Modifier.fillMaxWidth(),
            )

            // Subtle Copy button under assistant reply
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp),
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .clickable {
                        clipboardManager.setText(AnnotatedString(event.text))
                        copiedReply = true
                    }
                    .padding(horizontal = 4.dp, vertical = 3.dp),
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
        }
    }
}

/**
 * Quiet 1-line ChatGPT-style collapsible work disclosure:
 * e.g. `Worked with 4 tools ›` or `Thought · Worked with 2 tools ›`
 */
@Composable
private fun QuietWorkDisclosure(
    thinking: String?,
    toolCalls: List<ToolCallSummary>,
    expanded: Boolean,
    onToggle: () -> Unit,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val summaryLabel = remember(thinking, toolCalls) {
        val hasThought = !thinking.isNullOrBlank()
        val count = toolCalls.size
        when {
            hasThought && count > 0 ->
                "Thought · Worked with $count ${if (count == 1) "tool" else "tools"}"
            count > 0 ->
                "Worked with $count ${if (count == 1) "tool" else "tools"}"
            else -> "Thought"
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .clickable(onClick = onToggle)
            .padding(vertical = 2.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = summaryLabel,
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(modifier = Modifier.width(2.dp))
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
                verticalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier
                    .padding(top = 8.dp, start = 8.dp)
                    .fillMaxWidth(),
            ) {
                if (!thinking.isNullOrBlank()) {
                    Text(
                        text = thinking,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                for (tc in toolCalls) {
                    val isErr = tc.status.equals("ERROR", ignoreCase = true)
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(5.dp)
                                .clip(CircleShape)
                                .background(if (isErr) statusColors.error else statusColors.running),
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = buildString {
                                append(tc.name)
                                if (!tc.summary.isNullOrBlank()) {
                                    append(" — ")
                                    append(tc.summary)
                                }
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = if (isErr) statusColors.error else MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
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
