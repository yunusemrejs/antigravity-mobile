package io.github.yunusemrejs.antigravitymobile.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Difference
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.yunusemrejs.antigravitymobile.data.ModelCatalogEntry
import io.github.yunusemrejs.antigravitymobile.data.ProjectInfo
import io.github.yunusemrejs.antigravitymobile.data.Session
import io.github.yunusemrejs.antigravitymobile.ui.components.ChatComposerPill
import io.github.yunusemrejs.antigravitymobile.ui.components.ChatTopBar
import io.github.yunusemrejs.antigravitymobile.ui.components.ComposerOptionsBottomSheet
import io.github.yunusemrejs.antigravitymobile.ui.components.DEFAULT_ANTIGRAVITY_MODELS
import io.github.yunusemrejs.antigravitymobile.ui.theme.LocalAntigravityStatusColors

/**
 * ChatGPT Mobile Project Folder Workspace Screen:
 * - Clean project header with folder mark, git branch, clean/dirty dot, and session count
 * - Dedicated `"New chat in <project>"` floating pill composer
 * - Clean flat list of all sessions in the project (tapping opens full editorial chat)
 */
@Composable
fun ProjectWorkspaceScreen(
    project: ProjectInfo,
    sessions: List<Session>,
    selectedModel: String,
    availableModels: List<ModelCatalogEntry> = DEFAULT_ANTIGRAVITY_MODELS,
    isLoading: Boolean,
    isSendingPrompt: Boolean,
    hasRunningActivity: Boolean,
    hasUnreadAlerts: Boolean,
    onOpenMenu: () -> Unit,
    onRefresh: () -> Unit,
    onOpenDiff: () -> Unit = {},
    onSelectModel: (String) -> Unit,
    onStartProjectChat: (prompt: String, model: String) -> Unit,
    onOpenSession: (String) -> Unit,
    snackbarHost: @Composable () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val statusColors = LocalAntigravityStatusColors.current
    var promptText by rememberSaveable(project.id) { mutableStateOf("") }
    var showComposerOptions by rememberSaveable(project.id) { mutableStateOf(false) }

    fun submitProjectPrompt() {
        val clean = promptText.trim()
        if (clean.isEmpty() || isSendingPrompt) return
        promptText = ""
        onStartProjectChat(clean, selectedModel)
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = snackbarHost,
        topBar = {
            ChatTopBar(
                selectedModel = selectedModel,
                showBackArrow = false,
                hasRunningActivity = hasRunningActivity,
                hasUnreadAlerts = hasUnreadAlerts,
                titleOverride = project.name,
                subtitleOverride = if (project.isGit && !project.branch.isNullOrBlank()) {
                    project.branch
                } else {
                    "${sessions.size} ${if (sessions.size == 1) "chat" else "chats"}"
                },
                onOpenMenu = onOpenMenu,
                extraActions = {
                    if (project.isGit) {
                        IconButton(onClick = onOpenDiff, modifier = Modifier.size(44.dp)) {
                            Icon(
                                imageVector = Icons.Rounded.Difference,
                                contentDescription = "View changed files",
                                modifier = Modifier.size(20.dp),
                            )
                        }
                    }
                    IconButton(onClick = onRefresh, modifier = Modifier.size(44.dp)) {
                        Icon(
                            imageVector = Icons.Rounded.Refresh,
                            contentDescription = "Refresh project",
                            modifier = Modifier.size(20.dp),
                        )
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
            LazyColumn(
                contentPadding = PaddingValues(bottom = 16.dp),
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
            ) {
                // Project Folder Hero Header
                item(key = "project_hero") {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 20.dp, vertical = 14.dp),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Surface(
                                color = statusColors.composerPill,
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier.size(44.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(
                                        imageVector = Icons.Rounded.FolderOpen,
                                        contentDescription = null,
                                        tint = MaterialTheme.colorScheme.onSurface,
                                        modifier = Modifier.size(22.dp),
                                    )
                                }
                            }
                            Spacer(modifier = Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = project.name,
                                    style = MaterialTheme.typography.titleLarge,
                                    color = MaterialTheme.colorScheme.onBackground,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Spacer(modifier = Modifier.height(3.dp))
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    if (project.isGit && !project.branch.isNullOrBlank()) {
                                        Box(
                                            modifier = Modifier
                                                .size(7.dp)
                                                .clip(CircleShape)
                                                .background(
                                                    if (project.dirty) statusColors.waiting else statusColors.running
                                                ),
                                        )
                                        Text(
                                            text = buildString {
                                                append(project.branch)
                                                append(" · ")
                                                append(
                                                    if (project.dirty) {
                                                        "${project.dirtyCount.coerceAtLeast(1)} dirty"
                                                    } else {
                                                        "clean"
                                                    }
                                                )
                                            },
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            text = "·",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                    val count = sessions.size.coerceAtLeast(project.sessionCount)
                                    Text(
                                        text = "$count ${if (count == 1) "chat" else "chats"}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }

                        if (project.isGit) {
                            Spacer(modifier = Modifier.height(12.dp))
                            Surface(
                                onClick = onOpenDiff,
                                color = statusColors.surfaceElevated,
                                border = BorderStroke(1.dp, statusColors.borderSubtle),
                                shape = RoundedCornerShape(13.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 13.dp, vertical = 10.dp),
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.Difference,
                                        contentDescription = null,
                                        tint = if (project.dirty) statusColors.waiting else statusColors.running,
                                        modifier = Modifier.size(18.dp),
                                    )
                                    Spacer(modifier = Modifier.width(10.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = "Files Changed",
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = MaterialTheme.colorScheme.onSurface,
                                        )
                                        Text(
                                            text = if (project.dirty) {
                                                "${project.dirtyCount.coerceAtLeast(1)} changed ${if (project.dirtyCount == 1) "file" else "files"} · tap to inspect diff"
                                            } else {
                                                "Working tree clean · tap to check"
                                            },
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                    Icon(
                                        imageVector = Icons.AutoMirrored.Rounded.KeyboardArrowRight,
                                        contentDescription = null,
                                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                            }
                        }

                        val lastCommitSubject = project.lastCommit?.subject?.takeIf { it.isNotBlank() }
                        if (lastCommitSubject != null) {
                            Spacer(modifier = Modifier.height(10.dp))
                            Text(
                                text = buildString {
                                    project.lastCommit.hash?.take(7)?.let { append("$it · ") }
                                    append(lastCommitSubject)
                                },
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                    HorizontalDivider(thickness = 1.dp, color = statusColors.borderSubtle)
                }

                // Sessions list
                when {
                    isLoading && sessions.isEmpty() -> {
                        item(key = "project_loading") {
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 48.dp),
                            ) {
                                CircularProgressIndicator(strokeWidth = 2.dp)
                            }
                        }
                    }

                    sessions.isEmpty() -> {
                        item(key = "project_empty") {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 24.dp, vertical = 48.dp),
                            ) {
                                Text(
                                    text = "No chats in ${project.name} yet",
                                    style = MaterialTheme.typography.titleMedium,
                                    color = MaterialTheme.colorScheme.onSurface,
                                )
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    text = "Send a message below to start your first conversation in this workspace.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }

                    else -> {
                        items(sessions, key = { it.id }) { session ->
                            SessionListRow(
                                session = session,
                                onClick = { onOpenSession(session.id) },
                            )
                            HorizontalDivider(
                                thickness = 1.dp,
                                color = statusColors.borderSubtle,
                                modifier = Modifier.padding(start = 20.dp),
                            )
                        }
                    }
                }
            }

            // Dedicated "New chat in <project>" Floating Pill Composer
            ChatComposerPill(
                value = promptText,
                onValueChange = { promptText = it },
                onSend = ::submitProjectPrompt,
                placeholder = "New chat in ${project.name}",
                isSending = isSendingPrompt,
                onPlusClick = { showComposerOptions = true },
            )
        }
    }

    if (showComposerOptions) {
        ComposerOptionsBottomSheet(
            selectedModel = selectedModel,
            models = availableModels,
            projects = emptyList(),
            selectedProject = project,
            showProjectPicker = false,
            onSelectModel = onSelectModel,
            onSelectProject = {},
            onPickQuickPrompt = { quickPrompt -> promptText = quickPrompt },
            onDismiss = { showComposerOptions = false },
        )
    }
}
