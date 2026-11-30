package io.github.yunusemrejs.antigravitymobile.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.EditNote
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.Hub
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.Menu
import androidx.compose.material.icons.rounded.Psychology
import androidx.compose.material.icons.rounded.Speed
import androidx.compose.material3.CenterAlignedTopAppBar
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.yunusemrejs.antigravitymobile.data.ModelCatalogEntry
import io.github.yunusemrejs.antigravitymobile.data.Overview
import io.github.yunusemrejs.antigravitymobile.data.ProjectInfo
import io.github.yunusemrejs.antigravitymobile.data.StreamConnectionState
import io.github.yunusemrejs.antigravitymobile.ui.theme.LocalAntigravityStatusColors

val COMPOSER_QUICK_PROMPTS: List<Pair<String, String>> = listOf(
    "Check status" to "Give me a concise status summary of the current workspace and open tasks.",
    "Run tests" to "Run the project's test suite and report any failures with file and line numbers.",
    "Summarize diff" to "Summarize the uncommitted git diff and flag any edge cases or regressions.",
    "Continue work" to "Continue the most recent unfinished task from where it left off.",
)

/**
 * Minimalist 56dp ChatGPT Mobile Top Bar:
 * - Left: Menu (`≡`) with optional subtle live/alert dot, OR Back arrow (`<`) in sub-views
 * - Center: Clickable Model Pill (`Antigravity · Pro ▾`) opening ModelPickerBottomSheet
 * - Right: New Chat (`EditNote`) + optional extra actions (e.g. `MoreVert` menu in active chats)
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatTopBar(
    selectedModel: String,
    models: List<ModelCatalogEntry> = DEFAULT_ANTIGRAVITY_MODELS,
    showBackArrow: Boolean = false,
    backLabel: String = "Back",
    hasRunningActivity: Boolean = false,
    hasUnreadAlerts: Boolean = false,
    titleOverride: String? = null,
    subtitleOverride: String? = null,
    onOpenMenu: () -> Unit = {},
    onBack: () -> Unit = {},
    onOpenModelPicker: () -> Unit = {},
    onNewChat: (() -> Unit)? = null,
    extraActions: @Composable RowScope.() -> Unit = {},
) {
    val statusColors = LocalAntigravityStatusColors.current

    CenterAlignedTopAppBar(
        colors = TopAppBarDefaults.centerAlignedTopAppBarColors(
            containerColor = MaterialTheme.colorScheme.background,
            navigationIconContentColor = MaterialTheme.colorScheme.onBackground,
            titleContentColor = MaterialTheme.colorScheme.onBackground,
            actionIconContentColor = MaterialTheme.colorScheme.onBackground,
        ),
        navigationIcon = {
            if (showBackArrow) {
                IconButton(onClick = onBack, modifier = Modifier.size(48.dp)) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                        contentDescription = backLabel,
                        modifier = Modifier.size(22.dp),
                    )
                }
            } else {
                IconButton(onClick = onOpenMenu, modifier = Modifier.size(48.dp)) {
                    Box {
                        Icon(
                            imageVector = Icons.Rounded.Menu,
                            contentDescription = "Open sidebar",
                            modifier = Modifier.size(22.dp),
                        )
                        if (hasRunningActivity || hasUnreadAlerts) {
                            Box(
                                modifier = Modifier
                                    .align(Alignment.TopEnd)
                                    .size(7.dp)
                                    .clip(CircleShape)
                                    .background(
                                        if (hasRunningActivity) statusColors.running else statusColors.error
                                    ),
                            )
                        }
                    }
                }
            }
        },
        title = {
            if (titleOverride != null) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        text = titleOverride,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (!subtitleOverride.isNullOrBlank()) {
                        Text(
                            text = subtitleOverride,
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            } else {
                val activeSplit = splitModelAndEffort(selectedModel, models)
                val activeModelLabel = modelDisplayLabel(selectedModel, models)
                val activeEffortLabel = effortShortLabel(activeSplit.effort)
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .clickable(onClick = onOpenModelPicker)
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                ) {
                    Text(
                        text = activeModelLabel,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onBackground,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    if (activeEffortLabel.isNotEmpty()) {
                        Text(
                            text = " · $activeEffortLabel",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Normal,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                        )
                    }
                    Spacer(modifier = Modifier.width(2.dp))
                    Icon(
                        imageVector = Icons.Rounded.KeyboardArrowDown,
                        contentDescription = "Choose model and effort",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        },
        actions = {
            if (onNewChat != null) {
                IconButton(onClick = onNewChat, modifier = Modifier.size(44.dp)) {
                    Icon(
                        imageVector = Icons.Rounded.EditNote,
                        contentDescription = "New Chat",
                        modifier = Modifier.size(23.dp),
                    )
                }
            }
            extraActions()
        },
    )
}

/**
 * Signature ChatGPT Mobile Floating Rounded Pill Composer:
 * - RoundedCornerShape(26.dp), #2B2B2F dark / #F4F4F4 light
 * - Left `+` circle button (opens Project/Model/Quick-Prompt ModalBottomSheet)
 * - Center auto-growing BasicTextField (`"Message Antigravity"`)
 * - Right circular high-contrast Send arrow button (`↑`)
 * - Applies `imePadding()` + `navigationBarsPadding()` cleanly
 */
@Composable
fun ChatComposerPill(
    value: String,
    onValueChange: (String) -> Unit,
    onSend: () -> Unit,
    placeholder: String = "Message Antigravity",
    isSending: Boolean = false,
    onPlusClick: (() -> Unit)? = null,
    selectedProjectBadge: String? = null,
    onClearProjectBadge: (() -> Unit)? = null,
    captionNote: String? = null,
    abovePillContent: (@Composable () -> Unit)? = null,
    applySystemInsets: Boolean = true,
    modifier: Modifier = Modifier,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val canSend = !isSending && value.isNotBlank()

    Column(
        modifier = modifier
            .fillMaxWidth()
            .then(
                if (applySystemInsets) {
                    Modifier
                        .imePadding()
                        .navigationBarsPadding()
                } else {
                    Modifier
                }
            )
            .padding(horizontal = 12.dp, vertical = 8.dp),
    ) {
        if (!captionNote.isNullOrBlank()) {
            Text(
                text = captionNote,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(start = 10.dp, end = 10.dp, bottom = 6.dp),
            )
        }

        if (!selectedProjectBadge.isNullOrBlank()) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.padding(start = 6.dp, bottom = 6.dp),
            ) {
                Surface(
                    color = statusColors.composerPill,
                    shape = RoundedCornerShape(999.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.FolderOpen,
                            contentDescription = null,
                            tint = statusColors.running,
                            modifier = Modifier.size(13.dp),
                        )
                        Spacer(modifier = Modifier.width(5.dp))
                        Text(
                            text = selectedProjectBadge,
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurface,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        if (onClearProjectBadge != null) {
                            Spacer(modifier = Modifier.width(5.dp))
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = "Clear workspace",
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier
                                    .size(14.dp)
                                    .clip(CircleShape)
                                    .clickable(onClick = onClearProjectBadge),
                            )
                        }
                    }
                }
            }
        }

        if (abovePillContent != null) {
            abovePillContent()
            Spacer(modifier = Modifier.height(6.dp))
        }

        Surface(
            color = statusColors.composerPill,
            shape = RoundedCornerShape(26.dp),
            shadowElevation = 2.dp,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                verticalAlignment = Alignment.Bottom,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 8.dp, end = 8.dp, top = 7.dp, bottom = 7.dp),
            ) {
                if (onPlusClick != null) {
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .size(36.dp)
                            .clip(CircleShape)
                            .background(MaterialTheme.colorScheme.surfaceContainerHighest)
                            .clickable(onClick = onPlusClick),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Add,
                            contentDescription = "Composer options",
                            tint = MaterialTheme.colorScheme.onSurface,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                } else {
                    Spacer(modifier = Modifier.width(4.dp))
                }

                Box(
                    contentAlignment = Alignment.CenterStart,
                    modifier = Modifier
                        .weight(1f)
                        .padding(vertical = 7.dp),
                ) {
                    if (value.isEmpty()) {
                        Text(
                            text = placeholder,
                            style = MaterialTheme.typography.bodyLarge,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    BasicTextField(
                        value = value,
                        onValueChange = onValueChange,
                        maxLines = 5,
                        textStyle = MaterialTheme.typography.bodyLarge.copy(
                            color = MaterialTheme.colorScheme.onSurface,
                        ),
                        cursorBrush = SolidColor(MaterialTheme.colorScheme.onSurface),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(36.dp)
                        .clip(CircleShape)
                        .background(
                            if (canSend) {
                                MaterialTheme.colorScheme.primary
                            } else {
                                MaterialTheme.colorScheme.surfaceContainerHighest
                            }
                        )
                        .clickable(enabled = canSend, onClick = onSend),
                ) {
                    if (isSending) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(16.dp),
                            strokeWidth = 2.dp,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                    } else {
                        Icon(
                            imageVector = Icons.Rounded.ArrowUpward,
                            contentDescription = "Send message",
                            tint = if (canSend) {
                                MaterialTheme.colorScheme.onPrimary
                            } else {
                                MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.6f)
                            },
                            modifier = Modifier.size(19.dp),
                        )
                    }
                }
            }
        }
    }
}

/**
 * Shared segmented Effort / Thinking Level selector (`Low` | `Medium` | `High` | `XHigh`).
 */
@Composable
fun EffortSegmentedBar(
    supportedEfforts: List<String>,
    selectedEffort: String,
    onSelectEffort: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val statusColors = LocalAntigravityStatusColors.current
    if (supportedEfforts.isEmpty()) return

    Surface(
        color = MaterialTheme.colorScheme.background,
        border = BorderStroke(1.dp, statusColors.borderSubtle),
        shape = RoundedCornerShape(13.dp),
        modifier = modifier.fillMaxWidth(),
    ) {
        Row(
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            modifier = Modifier
                .fillMaxWidth()
                .padding(4.dp),
        ) {
            for (effort in supportedEfforts) {
                val isSelected = selectedEffort.equals(effort, ignoreCase = true)
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(9.dp))
                        .background(
                            if (isSelected) MaterialTheme.colorScheme.onBackground else Color.Transparent
                        )
                        .clickable { onSelectEffort(effort) }
                        .padding(vertical = 9.dp),
                ) {
                    Text(
                        text = effortDisplayLabel(effort),
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium,
                        color = if (isSelected) {
                            MaterialTheme.colorScheme.background
                        } else {
                            MaterialTheme.colorScheme.onSurfaceVariant
                        },
                        maxLines = 1,
                    )
                }
            }
        }
    }
}

/**
 * Model & Effort Picker Bottom Sheet triggered by tapping the centered top-bar pill.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ModelPickerBottomSheet(
    selectedModel: String,
    models: List<ModelCatalogEntry> = DEFAULT_ANTIGRAVITY_MODELS,
    hostName: String,
    streamState: StreamConnectionState,
    overview: Overview?,
    onSelectModel: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val catalog = models.ifEmpty { DEFAULT_ANTIGRAVITY_MODELS }
    val split = splitModelAndEffort(selectedModel, catalog)
    val activeEntry = catalog.firstOrNull { it.id.equals(split.baseId, ignoreCase = true) } ?: catalog.first()
    val grouped = catalog.groupBy { it.provider.ifBlank { "Google" } }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = statusColors.sidebarSurface,
        contentColor = MaterialTheme.colorScheme.onSurface,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 18.dp)
                .padding(bottom = 24.dp),
        ) {
            // Host & Live status header
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 12.dp),
            ) {
                val (statusLabel, dotColor) = when (streamState) {
                    StreamConnectionState.CONNECTED -> "Live" to statusColors.running
                    StreamConnectionState.CONNECTING -> "Connecting" to statusColors.waiting
                    StreamConnectionState.RECONNECTING -> "Reconnecting" to statusColors.waiting
                    StreamConnectionState.DISCONNECTED -> "Offline" to statusColors.neutral
                }
                PulsingLiveDot(
                    color = dotColor,
                    size = 8.dp,
                    pulsing = streamState != StreamConnectionState.DISCONNECTED,
                )
                Spacer(modifier = Modifier.width(8.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "${hostName.ifBlank { "Antigravity-Host" }} · $statusLabel",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold,
                    )
                    val counts = overview?.counts
                    if (counts != null) {
                        Text(
                            text = "${counts.sessionsRunning} running · ${counts.swarmsActive} active swarms · MCP ${counts.mcpReady}/${counts.mcpTotal}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }

            HorizontalDivider(thickness = 1.dp, color = statusColors.borderSubtle)
            Spacer(modifier = Modifier.height(12.dp))

            // Effort / Thinking Level selector
            if (activeEntry.efforts.isNotEmpty()) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 4.dp, vertical = 2.dp),
                ) {
                    Text(
                        text = "EFFORT",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        text = "${activeEntry.label} · ${effortDisplayLabel(split.effort)}",
                        style = MaterialTheme.typography.labelSmall,
                        color = statusColors.running,
                    )
                }
                Spacer(modifier = Modifier.height(6.dp))
                EffortSegmentedBar(
                    supportedEfforts = activeEntry.efforts,
                    selectedEffort = split.effort,
                    onSelectEffort = { nextEffort ->
                        onSelectModel(composeModelId(activeEntry.id, nextEffort, catalog))
                    },
                )
                Spacer(modifier = Modifier.height(14.dp))
            }

            // Scrollable Antigravity Model Catalog
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 400.dp)
                    .verticalScroll(rememberScrollState()),
            ) {
                for ((provider, entries) in grouped) {
                    Text(
                        text = provider.uppercase(),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 4.dp, vertical = 6.dp),
                    )

                    for (entry in entries) {
                        val isSelected = split.baseId.equals(entry.id, ignoreCase = true)
                        val modelIcon = when {
                            entry.id.contains("orchestrator", ignoreCase = true) -> Icons.Rounded.Hub
                            entry.id.contains("flash", ignoreCase = true) -> Icons.Rounded.Bolt
                            entry.provider.equals("Anthropic", ignoreCase = true) -> Icons.Rounded.AutoAwesome
                            entry.provider.equals("Open", ignoreCase = true) -> Icons.Rounded.Speed
                            else -> Icons.Rounded.Psychology
                        }
                        val effortHint = when {
                            entry.efforts.contains("xhigh") -> "Low – XHigh"
                            entry.efforts.size > 1 -> "${effortDisplayLabel(entry.efforts.first())} – ${effortDisplayLabel(entry.efforts.last())}"
                            entry.efforts.size == 1 -> effortDisplayLabel(entry.efforts.first())
                            else -> "Auto"
                        }

                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(if (isSelected) statusColors.composerPill else Color.Transparent)
                                .clickable {
                                    onSelectModel(composeModelId(entry.id, split.effort, catalog))
                                }
                                .padding(horizontal = 12.dp, vertical = 11.dp),
                        ) {
                            Icon(
                                imageVector = modelIcon,
                                contentDescription = null,
                                tint = if (isSelected) statusColors.running else MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(20.dp),
                            )
                            Spacer(modifier = Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(
                                        text = entry.label,
                                        style = MaterialTheme.typography.bodyLarge,
                                        fontWeight = FontWeight.Medium,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f, fill = false),
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text(
                                        text = effortHint,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                if (entry.subtitle.isNotBlank()) {
                                    Text(
                                        text = entry.subtitle,
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                            if (isSelected) {
                                Spacer(modifier = Modifier.width(8.dp))
                                Icon(
                                    imageVector = Icons.Rounded.Check,
                                    contentDescription = "Selected",
                                    tint = statusColors.running,
                                    modifier = Modifier.size(20.dp),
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
 * Composer `+` Action Sheet: pick Model, Effort level, Project workspace,
 * or insert a 1-tap Quick Prompt.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ComposerOptionsBottomSheet(
    selectedModel: String,
    models: List<ModelCatalogEntry> = DEFAULT_ANTIGRAVITY_MODELS,
    projects: List<ProjectInfo>,
    selectedProject: ProjectInfo?,
    showProjectPicker: Boolean,
    onSelectModel: (String) -> Unit,
    onSelectProject: (ProjectInfo?) -> Unit,
    onPickQuickPrompt: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val catalog = models.ifEmpty { DEFAULT_ANTIGRAVITY_MODELS }
    val split = splitModelAndEffort(selectedModel, catalog)
    val activeEntry = catalog.firstOrNull { it.id.equals(split.baseId, ignoreCase = true) } ?: catalog.first()

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = statusColors.sidebarSurface,
        contentColor = MaterialTheme.colorScheme.onSurface,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 18.dp)
                .padding(bottom = 28.dp),
        ) {
            Text(
                text = "Model",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(modifier = Modifier.height(6.dp))
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
            ) {
                for (entry in catalog) {
                    FilterChip(
                        selected = split.baseId.equals(entry.id, ignoreCase = true),
                        onClick = { onSelectModel(composeModelId(entry.id, split.effort, catalog)) },
                        label = { Text(entry.label) },
                    )
                }
            }

            if (activeEntry.efforts.isNotEmpty()) {
                Spacer(modifier = Modifier.height(12.dp))
                Text(
                    text = "Effort",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(modifier = Modifier.height(6.dp))
                EffortSegmentedBar(
                    supportedEfforts = activeEntry.efforts,
                    selectedEffort = split.effort,
                    onSelectEffort = { nextEffort ->
                        onSelectModel(composeModelId(activeEntry.id, nextEffort, catalog))
                    },
                )
            }

            if (showProjectPicker && projects.isNotEmpty()) {
                Spacer(modifier = Modifier.height(14.dp))
                Text(
                    text = "Project Workspace",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(modifier = Modifier.height(6.dp))
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                ) {
                    FilterChip(
                        selected = selectedProject == null,
                        onClick = { onSelectProject(null) },
                        label = { Text("Default") },
                    )
                    for (proj in projects.take(12)) {
                        FilterChip(
                            selected = selectedProject?.id == proj.id,
                            onClick = { onSelectProject(proj) },
                            label = { Text(proj.name) },
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(14.dp))
            HorizontalDivider(thickness = 1.dp, color = statusColors.borderSubtle)
            Spacer(modifier = Modifier.height(12.dp))

            Text(
                text = "Quick Prompts",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(modifier = Modifier.height(6.dp))

            for ((label, template) in COMPOSER_QUICK_PROMPTS) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .clickable {
                            onPickQuickPrompt(template)
                            onDismiss()
                        }
                        .padding(horizontal = 10.dp, vertical = 10.dp),
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = label,
                            style = MaterialTheme.typography.bodyLarge,
                            fontWeight = FontWeight.Medium,
                        )
                        Text(
                            text = template,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}
