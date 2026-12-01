package io.github.yunusemrejs.antigravitymobile.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Hub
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
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.yunusemrejs.antigravitymobile.data.Swarm
import io.github.yunusemrejs.antigravitymobile.data.SwarmBoardMessage
import io.github.yunusemrejs.antigravitymobile.data.SwarmDetailResponse
import io.github.yunusemrejs.antigravitymobile.data.SwarmMember
import io.github.yunusemrejs.antigravitymobile.data.SwarmThread
import io.github.yunusemrejs.antigravitymobile.ui.components.ChatComposerPill
import io.github.yunusemrejs.antigravitymobile.ui.components.ChatTopBar
import io.github.yunusemrejs.antigravitymobile.ui.components.MarkdownText
import io.github.yunusemrejs.antigravitymobile.ui.components.PulsingLiveDot
import io.github.yunusemrejs.antigravitymobile.ui.components.formatRelativeTime
import io.github.yunusemrejs.antigravitymobile.ui.theme.LocalAntigravityStatusColors

@Composable
fun SwarmScreen(
    swarms: List<Swarm>,
    selectedSwarmDetail: SwarmDetailResponse?,
    selectedModel: String,
    isLoadingDetail: Boolean,
    isSendingMessage: Boolean,
    hasRunningActivity: Boolean,
    hasUnreadAlerts: Boolean,
    onOpenMenu: () -> Unit,
    onSelectSwarm: (String) -> Unit,
    onCloseSwarmDetail: () -> Unit,
    onRefreshSwarms: () -> Unit,
    onRefreshSwarmDetail: (String) -> Unit,
    onPostSwarmMessage: (swarmId: String, text: String, target: String) -> Unit,
    onLinkClick: (href: String, label: String) -> Unit = { _, _ -> },
    onLoadImageBytes: (suspend (String) -> ByteArray?)? = null,
    snackbarHost: @Composable () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    if (selectedSwarmDetail != null || isLoadingDetail) {
        SwarmBoardDetailView(
            detail = selectedSwarmDetail,
            selectedModel = selectedModel,
            isLoading = isLoadingDetail,
            isSending = isSendingMessage,
            onBack = onCloseSwarmDetail,
            onRefresh = { selectedSwarmDetail?.swarm?.id?.let(onRefreshSwarmDetail) },
            onSendMessage = { text, target ->
                selectedSwarmDetail?.swarm?.id?.let { id -> onPostSwarmMessage(id, text, target) }
            },
            onLinkClick = onLinkClick,
            onLoadImageBytes = onLoadImageBytes,
            snackbarHost = snackbarHost,
            modifier = modifier,
        )
        return
    }

    val statusColors = LocalAntigravityStatusColors.current
    val activeSwarmsCount = swarms.count { it.status == "active" || it.activeCount > 0 }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = snackbarHost,
        topBar = {
            ChatTopBar(
                selectedModel = selectedModel,
                hasRunningActivity = hasRunningActivity,
                hasUnreadAlerts = hasUnreadAlerts,
                titleOverride = "Swarms",
                subtitleOverride = "$activeSwarmsCount active · ${swarms.size} total",
                onOpenMenu = onOpenMenu,
                extraActions = {
                    IconButton(onClick = onRefreshSwarms, modifier = Modifier.size(44.dp)) {
                        Icon(
                            imageVector = Icons.Rounded.Refresh,
                            contentDescription = "Refresh swarms",
                            modifier = Modifier.size(20.dp),
                        )
                    }
                },
            )
        },
        modifier = modifier.fillMaxSize(),
    ) { innerPadding ->
        if (swarms.isEmpty()) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
                    .padding(horizontal = 28.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Hub,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(36.dp),
                )
                Spacer(modifier = Modifier.height(12.dp))
                Text("No swarms detected yet", style = MaterialTheme.typography.titleMedium)
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = "Start a multi-agent `/swarm` on your workstation to monitor its roster and board live.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                )
            }
        } else {
            LazyColumn(
                contentPadding = PaddingValues(bottom = 24.dp),
                modifier = Modifier
                    .fillMaxSize()
                    .padding(top = innerPadding.calculateTopPadding())
                    .navigationBarsPadding(),
            ) {
                items(swarms, key = { it.id }) { swarm ->
                    SwarmOverviewRow(
                        swarm = swarm,
                        onClick = { onSelectSwarm(swarm.id) },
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
}

@Composable
private fun SwarmOverviewRow(
    swarm: Swarm,
    onClick: () -> Unit,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val isActive = swarm.status == "active" || swarm.activeCount > 0

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 20.dp, vertical = 14.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.fillMaxWidth(),
        ) {
            PulsingLiveDot(
                color = if (isActive) statusColors.running else statusColors.neutral.copy(alpha = 0.55f),
                size = 7.dp,
                pulsing = isActive,
            )
            Spacer(modifier = Modifier.width(10.dp))
            Text(
                text = swarm.title,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = formatRelativeTime(swarm.updatedAt),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        val goalLine = swarm.goal?.line ?: swarm.goal?.title
        if (!goalLine.isNullOrBlank()) {
            Spacer(modifier = Modifier.height(5.dp))
            Text(
                text = goalLine,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }

        if (swarm.members.isNotEmpty()) {
            Spacer(modifier = Modifier.height(9.dp))
            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                items(swarm.members, key = { it.name }) { member ->
                    WorkerRosterPill(member = member)
                }
            }
        }

        Spacer(modifier = Modifier.height(7.dp))
        Text(
            text = "${swarm.activeCount} working · ${swarm.messageCount} posts · ${swarm.threads.size} threads",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
fun WorkerRosterPill(member: SwarmMember) {
    val statusColors = LocalAntigravityStatusColors.current
    val stateLower = member.state.lowercase()
    val isWorking = stateLower == "working"
    val dotColor = when (stateLower) {
        "working" -> statusColors.running
        "stopped" -> statusColors.waiting
        "killed" -> statusColors.error
        else -> statusColors.neutral.copy(alpha = 0.65f)
    }

    Surface(
        color = statusColors.composerPill,
        shape = RoundedCornerShape(999.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
        ) {
            PulsingLiveDot(
                color = dotColor,
                size = 6.dp,
                pulsing = isWorking,
            )
            Spacer(modifier = Modifier.width(6.dp))
            Text(
                text = if (isWorking) "${member.name} · working" else member.name,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurface,
            )
        }
    }
}

@Composable
private fun SwarmBoardDetailView(
    detail: SwarmDetailResponse?,
    selectedModel: String,
    isLoading: Boolean,
    isSending: Boolean,
    onBack: () -> Unit,
    onRefresh: () -> Unit,
    onSendMessage: (text: String, target: String) -> Unit,
    onLinkClick: (href: String, label: String) -> Unit = { _, _ -> },
    onLoadImageBytes: (suspend (String) -> ByteArray?)? = null,
    snackbarHost: @Composable () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val swarm = detail?.swarm
    val statusColors = LocalAntigravityStatusColors.current
    var selectedTarget by rememberSaveable { mutableStateOf("coordinator") }
    var messageInput by rememberSaveable { mutableStateOf("") }

    val quickTargets = remember(swarm?.members) {
        buildList {
            add("coordinator")
            add("all")
            swarm?.members?.forEach { m ->
                if (m.name != "coordinator" && !m.killed) add(m.name)
            }
        }.distinct()
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = snackbarHost,
        topBar = {
            ChatTopBar(
                selectedModel = selectedModel,
                showBackArrow = true,
                backLabel = "Back to Swarms",
                titleOverride = swarm?.title ?: "Swarm Room",
                subtitleOverride = swarm?.let {
                    "${it.activeCount} working · ${it.memberCount} members · #${it.lastSeq}"
                },
                onBack = onBack,
                extraActions = {
                    IconButton(onClick = onRefresh, modifier = Modifier.size(44.dp)) {
                        Icon(
                            imageVector = Icons.Rounded.Refresh,
                            contentDescription = "Refresh swarm board",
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
            if (isLoading && detail == null) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth(),
                ) {
                    CircularProgressIndicator(strokeWidth = 2.dp)
                }
            } else if (detail != null) {
                LazyColumn(
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth(),
                ) {
                    item(key = "swarm_roster") {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            val goalText = detail.swarm.goal?.line ?: detail.swarm.goal?.title
                            if (!goalText.isNullOrBlank()) {
                                Surface(
                                    color = statusColors.surfaceElevated,
                                    border = BorderStroke(1.dp, statusColors.borderSubtle),
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column(modifier = Modifier.padding(14.dp)) {
                                        Text(
                                            text = "SWARM GOAL",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                        Spacer(modifier = Modifier.height(4.dp))
                                        Text(
                                            text = goalText,
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = MaterialTheme.colorScheme.onSurface,
                                        )
                                    }
                                }
                            }

                            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                items(detail.swarm.members, key = { it.name }) { member ->
                                    WorkerRosterPill(member = member)
                                }
                            }

                            if (detail.swarm.threads.isNotEmpty()) {
                                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    items(
                                        detail.swarm.threads,
                                        key = { it.id.ifBlank { it.title.orEmpty() } },
                                    ) { thread ->
                                        SwarmThreadCard(thread = thread)
                                    }
                                }
                            }

                            HorizontalDivider(thickness = 1.dp, color = statusColors.borderSubtle)
                        }
                    }

                    items(detail.messages, key = { "${it.seq}-${it.agent}" }) { msg ->
                        EditorialBoardMessageRow(
                            message = msg,
                            onLinkClick = onLinkClick,
                            onLoadImageBytes = onLoadImageBytes,
                        )
                    }

                    if (detail.outbox.isNotEmpty()) {
                        item(key = "swarm_outbox_label") {
                            Text(
                                text = "MOBILE RELAYED MESSAGES",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(top = 6.dp),
                            )
                        }
                        items(detail.outbox, key = { it.id }) { entry ->
                            Surface(
                                color = statusColors.userBubble,
                                shape = RoundedCornerShape(16.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(modifier = Modifier.padding(14.dp)) {
                                    Text(
                                        text = "@${entry.target ?: "coordinator"} · ${if (entry.delivered) "Relayed" else "Outbox"}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = statusColors.running,
                                    )
                                    Spacer(modifier = Modifier.height(4.dp))
                                    MarkdownText(
                                        markdown = entry.text,
                                        textStyle = MaterialTheme.typography.bodyMedium,
                                        highlightMentions = true,
                                        onLinkClick = onLinkClick,
                                        onLoadImageBytes = onLoadImageBytes,
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // Signature ChatGPT Floating Pill Composer + 1-tap @worker chips
            ChatComposerPill(
                value = messageInput,
                onValueChange = { messageInput = it },
                onSend = {
                    val text = messageInput.trim()
                    if (text.isNotEmpty()) {
                        messageInput = ""
                        onSendMessage(text, selectedTarget)
                    }
                },
                placeholder = "Message @$selectedTarget",
                isSending = isSending,
                onPlusClick = null,
                abovePillContent = {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState())
                            .padding(horizontal = 2.dp),
                    ) {
                        for (target in quickTargets) {
                            val selected = selectedTarget == target
                            Surface(
                                onClick = { selectedTarget = target },
                                color = if (selected) {
                                    MaterialTheme.colorScheme.primary
                                } else {
                                    statusColors.composerPill
                                },
                                shape = RoundedCornerShape(999.dp),
                            ) {
                                Text(
                                    text = "@$target",
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                                    color = if (selected) {
                                        MaterialTheme.colorScheme.onPrimary
                                    } else {
                                        MaterialTheme.colorScheme.onSurfaceVariant
                                    },
                                    modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp),
                                )
                            }
                        }
                    }
                },
            )
        }
    }
}

@Composable
private fun SwarmThreadCard(thread: SwarmThread) {
    val statusColors = LocalAntigravityStatusColors.current
    Surface(
        color = statusColors.surfaceElevated,
        border = BorderStroke(1.dp, statusColors.borderSubtle),
        shape = RoundedCornerShape(12.dp),
        modifier = Modifier.width(210.dp),
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Text(
                text = thread.title ?: thread.id,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (!thread.goal.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(3.dp))
                Text(
                    text = thread.goal,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (thread.tasks.isNotEmpty()) {
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = thread.tasks.joinToString(" · "),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
private fun EditorialBoardMessageRow(
    message: SwarmBoardMessage,
    onLinkClick: (href: String, label: String) -> Unit = { _, _ -> },
    onLoadImageBytes: (suspend (String) -> ByteArray?)? = null,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val isCoordinator = message.agent == "coordinator"

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 2.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .size(6.dp)
                        .clip(CircleShape)
                        .background(
                            if (isCoordinator) MaterialTheme.colorScheme.onSurface else statusColors.running
                        ),
                )
                Spacer(modifier = Modifier.width(7.dp))
                Text(
                    text = "@${message.agent}",
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = if (isCoordinator) MaterialTheme.colorScheme.onSurface else statusColors.running,
                )
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = "#${message.seq}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Text(
                text = message.time?.takeLast(8).orEmpty(),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(modifier = Modifier.height(6.dp))
        MarkdownText(
            markdown = message.text,
            textStyle = MaterialTheme.typography.bodyLarge,
            highlightMentions = true,
            onLinkClick = onLinkClick,
            onLoadImageBytes = onLoadImageBytes,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}
