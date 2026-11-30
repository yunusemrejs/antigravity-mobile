package io.github.yunusemrejs.antigravitymobile.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.EditNote
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.Hub
import androidx.compose.material.icons.rounded.LightMode
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SmartToy
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.yunusemrejs.antigravitymobile.data.Overview
import io.github.yunusemrejs.antigravitymobile.data.ProjectInfo
import io.github.yunusemrejs.antigravitymobile.data.Session
import io.github.yunusemrejs.antigravitymobile.data.StreamConnectionState
import io.github.yunusemrejs.antigravitymobile.ui.theme.LocalAntigravityStatusColors
import io.github.yunusemrejs.antigravitymobile.ui.viewmodel.AppSurface

/**
 * ChatGPT Mobile-caliber Left Navigation Drawer sheet (`ModalNavigationDrawer` content):
 * - Top rounded search bar (`Search chats & projects`) + New Chat (`EditNote`) button
 * - Clean borderless Workspace rows: Swarms (live emerald dot + count), Agents, Control & MCP
 * - Projects folder rows with session counts -> opens dedicated ProjectWorkspaceScreen
 * - Chronological chat history grouped by Pinned / Today / Yesterday / Previous 7 Days / Older
 * - Sticky host status footer (`Antigravity-Host · Live ●`) + Theme & Alerts icon buttons
 */
@Composable
fun ChatSidebarSheet(
    hostName: String,
    bridgeUrl: String? = null,
    streamState: StreamConnectionState,
    overview: Overview?,
    activeSurface: AppSurface,
    selectedSessionId: String?,
    selectedProjectId: String?,
    searchQuery: String,
    projects: List<ProjectInfo>,
    sessions: List<Session>,
    swarmsTotal: Int,
    agentsTotal: Int,
    alertsCount: Int,
    darkTheme: Boolean,
    onSearchChanged: (String) -> Unit,
    onNewChat: () -> Unit,
    onSelectSwarms: () -> Unit,
    onSelectAgents: () -> Unit,
    onSelectControl: () -> Unit,
    onSelectProject: (ProjectInfo) -> Unit,
    onSelectSession: (String) -> Unit,
    onToggleDarkTheme: () -> Unit,
    onOpenAlerts: () -> Unit,
    onUnpair: () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val groupedSessions = remember(sessions) { groupSessionsChronologically(sessions) }
    val endpoint = remember(bridgeUrl) { describeConnectionEndpoint(bridgeUrl) }
    val displayHost = remember(hostName, endpoint) { sanitizeHostDisplayName(hostName, endpoint) }
    var showSignOutConfirm by remember { mutableStateOf(false) }
    val activeSwarms = overview?.counts?.swarmsActive ?: 0
    val workingAgents = overview?.counts?.agentsWorking ?: 0
    val mcpReady = overview?.counts?.mcpReady ?: 0
    val mcpTotal = overview?.counts?.mcpTotal ?: 0

    ModalDrawerSheet(
        drawerContainerColor = statusColors.sidebarSurface,
        drawerContentColor = MaterialTheme.colorScheme.onSurface,
        drawerTonalElevation = 0.dp,
        modifier = modifier
            .fillMaxHeight()
            .widthIn(min = 280.dp, max = 312.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxHeight()
                .statusBarsPadding()
                .navigationBarsPadding(),
        ) {
            // 1. Top Search Pill + New Chat Button
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 12.dp, end = 8.dp, top = 10.dp, bottom = 10.dp),
            ) {
                Surface(
                    color = statusColors.composerPill,
                    shape = RoundedCornerShape(999.dp),
                    modifier = Modifier
                        .weight(1f)
                        .height(40.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(horizontal = 12.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Search,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Box(
                            contentAlignment = Alignment.CenterStart,
                            modifier = Modifier.weight(1f),
                        ) {
                            if (searchQuery.isEmpty()) {
                                Text(
                                    text = "Search chats & projects",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            BasicTextField(
                                value = searchQuery,
                                onValueChange = onSearchChanged,
                                singleLine = true,
                                textStyle = MaterialTheme.typography.bodyMedium.copy(
                                    color = MaterialTheme.colorScheme.onSurface,
                                ),
                                cursorBrush = SolidColor(MaterialTheme.colorScheme.onSurface),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                        if (searchQuery.isNotEmpty()) {
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = "Clear search",
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier
                                    .size(18.dp)
                                    .clip(CircleShape)
                                    .clickable { onSearchChanged("") },
                            )
                        }
                    }
                }

                IconButton(
                    onClick = onNewChat,
                    modifier = Modifier.size(42.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.EditNote,
                        contentDescription = "New Chat",
                        tint = MaterialTheme.colorScheme.onSurface,
                        modifier = Modifier.size(23.dp),
                    )
                }
            }

            // 2. Scrollable Workspace Nav + Projects Folders + Chronological Chats
            LazyColumn(
                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
            ) {
                // Workspace Quick Navigation
                item(key = "nav_swarms") {
                    SidebarNavRow(
                        icon = Icons.Rounded.Hub,
                        label = "Swarms",
                        selected = activeSurface == AppSurface.SWARMS,
                        liveActive = activeSwarms > 0,
                        trailingText = when {
                            activeSwarms > 0 -> "$activeSwarms"
                            swarmsTotal > 0 -> "$swarmsTotal"
                            else -> null
                        },
                        onClick = onSelectSwarms,
                    )
                }

                item(key = "nav_agents") {
                    SidebarNavRow(
                        icon = Icons.Rounded.SmartToy,
                        label = "Agents",
                        selected = activeSurface == AppSurface.AGENTS,
                        liveActive = workingAgents > 0,
                        trailingText = when {
                            workingAgents > 0 -> "$workingAgents"
                            agentsTotal > 0 -> "$agentsTotal"
                            else -> null
                        },
                        onClick = onSelectAgents,
                    )
                }

                item(key = "nav_control") {
                    SidebarNavRow(
                        icon = Icons.Rounded.Tune,
                        label = "Control & MCP",
                        selected = activeSurface == AppSurface.CONTROL,
                        liveActive = false,
                        trailingText = if (mcpTotal > 0) "$mcpReady/$mcpTotal" else null,
                        onClick = onSelectControl,
                    )
                }

                // Projects Folders Section (ChatGPT Mobile Projects)
                if (projects.isNotEmpty()) {
                    item(key = "section_projects") {
                        SidebarSectionHeader(text = "Projects")
                    }
                    items(projects, key = { "proj_${it.id}" }) { project ->
                        val isSelected = activeSurface == AppSurface.PROJECT_WORKSPACE &&
                            selectedProjectId == project.id
                        SidebarProjectRow(
                            project = project,
                            selected = isSelected,
                            onClick = { onSelectProject(project) },
                        )
                    }
                }

                // Chronological Chats (Pinned, Today, Yesterday, Previous 7 Days, Older)
                if (groupedSessions.isEmpty()) {
                    item(key = "empty_sidebar_chats") {
                        Text(
                            text = if (searchQuery.isNotBlank()) {
                                "No matching chats or projects"
                            } else {
                                "Your conversations will appear here"
                            },
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 18.dp),
                        )
                    }
                } else {
                    for (group in groupedSessions) {
                        item(key = "group_${group.label}") {
                            SidebarSectionHeader(text = group.label)
                        }
                        items(group.sessions, key = { "chat_${it.id}" }) { session ->
                            val isSelected = activeSurface == AppSurface.CHAT &&
                                selectedSessionId == session.id
                            SidebarChatRow(
                                session = session,
                                selected = isSelected,
                                onClick = { onSelectSession(session.id) },
                            )
                        }
                    }
                }

                item(key = "sidebar_bottom_spacer") {
                    Spacer(modifier = Modifier.height(12.dp))
                }
            }

            // 3. Sticky Host Status Footer + Transport Badge + Theme, Alerts & 1-Tap Sign Out
            HorizontalDivider(thickness = 1.dp, color = statusColors.borderSubtle)
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 8.dp),
            ) {
                val (statusLabel, dotColor, isPulsing) = when (streamState) {
                    StreamConnectionState.CONNECTED -> Triple("Live", statusColors.running, true)
                    StreamConnectionState.CONNECTING -> Triple("Connecting", statusColors.waiting, true)
                    StreamConnectionState.RECONNECTING -> Triple("Reconnecting", statusColors.waiting, true)
                    StreamConnectionState.DISCONNECTED -> Triple("Offline", statusColors.neutral, false)
                }

                PulsingLiveDot(
                    color = dotColor,
                    size = 7.dp,
                    pulsing = isPulsing,
                )
                Spacer(modifier = Modifier.width(8.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Text(
                            text = displayHost,
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.onSurface,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = if (endpoint.isTunnel) statusColors.runningContainer else statusColors.neutralContainer,
                        ) {
                            Text(
                                text = endpoint.badgeLabel,
                                style = MaterialTheme.typography.labelSmall.copy(fontSize = 9.5.sp),
                                fontWeight = FontWeight.SemiBold,
                                color = if (endpoint.isTunnel) statusColors.running else MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.dp),
                            )
                        }
                    }
                    Text(
                        text = "$statusLabel · ${endpoint.shortEndpoint}",
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.5.sp),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                IconButton(
                    onClick = onToggleDarkTheme,
                    modifier = Modifier.size(34.dp),
                ) {
                    Icon(
                        imageVector = if (darkTheme) Icons.Rounded.LightMode else Icons.Rounded.DarkMode,
                        contentDescription = "Toggle theme",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(18.dp),
                    )
                }

                IconButton(
                    onClick = onOpenAlerts,
                    modifier = Modifier.size(34.dp),
                ) {
                    Box {
                        Icon(
                            imageVector = Icons.Rounded.Notifications,
                            contentDescription = "Alerts",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(18.dp),
                        )
                        if (alertsCount > 0) {
                            Box(
                                modifier = Modifier
                                    .align(Alignment.TopEnd)
                                    .size(7.dp)
                                    .clip(CircleShape)
                                    .background(statusColors.error),
                            )
                        }
                    }
                }

                IconButton(
                    onClick = { showSignOutConfirm = true },
                    modifier = Modifier.size(34.dp),
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.Logout,
                        contentDescription = "Sign out and switch bridge",
                        tint = statusColors.error,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }
    }

    if (showSignOutConfirm) {
        AlertDialog(
            onDismissRequest = { showSignOutConfirm = false },
            title = { Text("Sign Out & Switch Bridge?") },
            text = {
                Text(
                    "Disconnect from ${endpoint.modeLabel} (${endpoint.shortEndpoint}) and return to the QR scanner?",
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showSignOutConfirm = false
                        onUnpair()
                    },
                ) {
                    Text("Sign Out", color = statusColors.error, fontWeight = FontWeight.SemiBold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showSignOutConfirm = false }) {
                    Text("Cancel")
                }
            },
        )
    }
}

@Composable
private fun SidebarSectionHeader(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.labelMedium.copy(
            fontSize = 11.5.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = 0.25.sp,
        ),
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(start = 12.dp, end = 12.dp, top = 14.dp, bottom = 4.dp),
    )
}

@Composable
private fun SidebarNavRow(
    icon: ImageVector,
    label: String,
    selected: Boolean,
    liveActive: Boolean,
    trailingText: String?,
    onClick: () -> Unit,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val bgColor = if (selected) statusColors.composerPill else Color.Transparent

    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(bgColor)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 10.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.size(19.dp),
        )
        Spacer(modifier = Modifier.width(12.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            color = MaterialTheme.colorScheme.onSurface,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        if (liveActive) {
            PulsingLiveDot(
                color = statusColors.running,
                size = 6.dp,
                pulsing = true,
            )
            if (!trailingText.isNullOrBlank()) {
                Spacer(modifier = Modifier.width(6.dp))
            }
        }
        if (!trailingText.isNullOrBlank()) {
            Text(
                text = trailingText,
                style = MaterialTheme.typography.labelSmall,
                color = if (liveActive) statusColors.running else MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun SidebarProjectRow(
    project: ProjectInfo,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val bgColor = if (selected) statusColors.composerPill else Color.Transparent

    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(bgColor)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 9.dp),
    ) {
        Icon(
            imageVector = Icons.Rounded.FolderOpen,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.size(18.dp),
        )
        Spacer(modifier = Modifier.width(11.dp))
        Text(
            text = project.name,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
            color = MaterialTheme.colorScheme.onSurface,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        if (project.runningCount > 0) {
            PulsingLiveDot(
                color = statusColors.running,
                size = 6.dp,
                pulsing = true,
            )
            Spacer(modifier = Modifier.width(6.dp))
        }
        Text(
            text = project.sessionCount.toString(),
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun SidebarChatRow(
    session: Session,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val bgColor = if (selected) statusColors.composerPill else Color.Transparent
    val isRunning = session.status == "running"

    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(bgColor)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 9.5.dp),
    ) {
        if (isRunning) {
            PulsingLiveDot(
                color = statusColors.running,
                size = 6.5.dp,
                pulsing = true,
            )
            Spacer(modifier = Modifier.width(9.dp))
        }
        Text(
            text = session.title.ifBlank { "Untitled chat" },
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = if (selected) FontWeight.Medium else FontWeight.Normal,
            color = MaterialTheme.colorScheme.onSurface,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        if (!isRunning && session.hasSwarm) {
            Spacer(modifier = Modifier.width(6.dp))
            Icon(
                imageVector = Icons.Rounded.Hub,
                contentDescription = "Swarm chat",
                tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f),
                modifier = Modifier.size(13.dp),
            )
        }
    }
}
