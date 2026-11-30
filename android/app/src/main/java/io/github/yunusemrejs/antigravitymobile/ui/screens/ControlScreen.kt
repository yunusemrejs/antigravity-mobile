package io.github.yunusemrejs.antigravitymobile.ui.screens

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.LinkOff
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.yunusemrejs.antigravitymobile.R
import io.github.yunusemrejs.antigravitymobile.data.AlertItem
import io.github.yunusemrejs.antigravitymobile.data.McpServer
import io.github.yunusemrejs.antigravitymobile.data.PairedDevice
import io.github.yunusemrejs.antigravitymobile.data.PluginInfo
import io.github.yunusemrejs.antigravitymobile.data.SkillInfo
import io.github.yunusemrejs.antigravitymobile.data.StoredCredentials
import io.github.yunusemrejs.antigravitymobile.service.AntigravityMonitorService
import io.github.yunusemrejs.antigravitymobile.ui.components.ChatTopBar
import io.github.yunusemrejs.antigravitymobile.ui.components.MetaBadge
import io.github.yunusemrejs.antigravitymobile.ui.components.describeConnectionEndpoint
import io.github.yunusemrejs.antigravitymobile.ui.components.formatRelativeTime
import io.github.yunusemrejs.antigravitymobile.ui.components.sanitizeHostDisplayName
import io.github.yunusemrejs.antigravitymobile.ui.theme.LocalAntigravityStatusColors

/**
 * ChatGPT Mobile / iOS-style grouped Settings & Control surface for MCP Servers,
 * Plugins & Skills, Paired Devices, Recent Alerts, Appearance & Monitor preferences,
 * Unpair, and mandatory open-source non-affiliation legal notice.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ControlScreen(
    credentials: StoredCredentials?,
    selectedModel: String,
    plugins: List<PluginInfo>,
    standaloneSkills: List<SkillInfo>,
    mcpServers: List<McpServer>,
    isRefreshingMcp: Boolean,
    devices: List<PairedDevice>,
    currentDeviceId: String?,
    maxPairedDevices: Int,
    alerts: List<AlertItem>,
    respondingAlertIds: Set<String> = emptySet(),
    darkTheme: Boolean,
    dynamicColor: Boolean,
    backgroundMonitorActive: Boolean,
    hasRunningActivity: Boolean,
    hasUnreadAlerts: Boolean,
    onOpenMenu: () -> Unit,
    onRefreshControl: () -> Unit,
    onRefreshMcp: () -> Unit,
    onRevokeDevice: (String) -> Unit,
    onOpenAlertConversation: (String) -> Unit,
    onRespondAlert: (AlertItem, String?, String?) -> Unit = { _, _, _ -> },
    onToggleDarkTheme: () -> Unit,
    onToggleDynamicColor: () -> Unit,
    onToggleBackgroundMonitor: () -> Unit,
    onUnpair: () -> Unit,
    snackbarHost: @Composable () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val statusColors = LocalAntigravityStatusColors.current

    var notifPermissionGranted by remember {
        mutableStateOf(AntigravityMonitorService.hasNotificationPermission(context))
    }
    var askedNotifOnce by remember { mutableStateOf(false) }
    var pendingRevokeDevice by remember { mutableStateOf<PairedDevice?>(null) }
    var showUnpairConfirm by remember { mutableStateOf(false) }

    val notifLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        askedNotifOnce = true
        notifPermissionGranted = granted && AntigravityMonitorService.hasNotificationPermission(context)
        if (notifPermissionGranted) {
            AntigravityMonitorService.postTestNotification(context)
        }
    }

    val activeDevices = remember(devices) { devices.filter { !it.revoked } }
    val readyMcpCount = remember(mcpServers) { mcpServers.count { it.ready } }
    val endpoint = remember(credentials?.baseUrl) { describeConnectionEndpoint(credentials?.baseUrl) }
    val cleanHostName = remember(credentials?.hostName, endpoint) {
        sanitizeHostDisplayName(credentials?.hostName, endpoint)
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = snackbarHost,
        topBar = {
            ChatTopBar(
                selectedModel = selectedModel,
                hasRunningActivity = hasRunningActivity,
                hasUnreadAlerts = hasUnreadAlerts,
                titleOverride = "Control & MCP",
                subtitleOverride = if (credentials != null) {
                    "${endpoint.badgeLabel} · ${endpoint.shortEndpoint}"
                } else {
                    "Not paired"
                },
                onOpenMenu = onOpenMenu,
                extraActions = {
                    IconButton(onClick = onRefreshControl, modifier = Modifier.size(44.dp)) {
                        Icon(
                            imageVector = Icons.Rounded.Refresh,
                            contentDescription = "Refresh control inventory",
                            modifier = Modifier.size(20.dp),
                        )
                    }
                },
            )
        },
        modifier = modifier.fillMaxSize(),
    ) { innerPadding ->
        LazyColumn(
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
            modifier = Modifier
                .fillMaxSize()
                .padding(top = innerPadding.calculateTopPadding())
                .navigationBarsPadding(),
        ) {
            // 0. Active Connection & Quick Sign-Out Card (top of screen — zero scrolling!)
            if (credentials != null) {
                item(key = "connection_section") {
                    SettingsGroupSection(
                        title = "CONNECTION",
                        trailingAction = {
                            MetaBadge(
                                icon = null,
                                text = endpoint.modeLabel,
                                container = if (endpoint.isTunnel) statusColors.runningContainer else statusColors.neutralContainer,
                                contentColor = if (endpoint.isTunnel) statusColors.running else MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        },
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                        ) {
                            Text(
                                text = cleanHostName,
                                style = MaterialTheme.typography.bodyLarge,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Spacer(modifier = Modifier.height(2.dp))
                            Text(
                                text = credentials.baseUrl,
                                style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            OutlinedButton(
                                onClick = { showUnpairConfirm = true },
                                shape = RoundedCornerShape(12.dp),
                                border = BorderStroke(1.dp, statusColors.error.copy(alpha = 0.55f)),
                                colors = ButtonDefaults.outlinedButtonColors(contentColor = statusColors.error),
                                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.LinkOff,
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp),
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(
                                    text = "Sign Out & Switch QR",
                                    style = MaterialTheme.typography.labelLarge,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    }
                }
            }

            // 1. MCP Servers Grouped Section
            item(key = "mcp_section") {
                SettingsGroupSection(
                    title = "MCP SERVERS · $readyMcpCount/${mcpServers.size} READY",
                    trailingAction = {
                        TextButton(
                            onClick = onRefreshMcp,
                            enabled = !isRefreshingMcp,
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 0.dp),
                        ) {
                            if (isRefreshingMcp) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(13.dp),
                                    strokeWidth = 1.8.dp,
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                            }
                            Text(
                                text = if (isRefreshingMcp) "Refreshing" else "Refresh MCP",
                                style = MaterialTheme.typography.labelMedium,
                                color = statusColors.running,
                            )
                        }
                    },
                ) {
                    if (mcpServers.isEmpty()) {
                        Text(
                            text = "No MCP servers discovered on your workstation yet.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(16.dp),
                        )
                    } else {
                        mcpServers.forEachIndexed { idx, server ->
                            if (idx > 0) {
                                HorizontalDivider(
                                    thickness = 1.dp,
                                    color = statusColors.borderSubtle,
                                    modifier = Modifier.padding(start = 16.dp),
                                )
                            }
                            McpServerSettingsRow(server = server)
                        }
                    }
                }
            }

            // 2. Plugins & Skills Grouped Section
            item(key = "plugins_section") {
                val totalSkills = standaloneSkills.size + plugins.sumOf { it.skillCount }
                SettingsGroupSection(
                    title = "PLUGINS (${plugins.size}) & SKILLS ($totalSkills)",
                ) {
                    if (plugins.isEmpty() && standaloneSkills.isEmpty()) {
                        Text(
                            text = "No installed plugins or skills found.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(16.dp),
                        )
                    } else {
                        plugins.forEachIndexed { idx, plugin ->
                            if (idx > 0) {
                                HorizontalDivider(
                                    thickness = 1.dp,
                                    color = statusColors.borderSubtle,
                                    modifier = Modifier.padding(start = 16.dp),
                                )
                            }
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp, vertical = 12.dp),
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = plugin.displayName,
                                            style = MaterialTheme.typography.bodyLarge,
                                            fontWeight = FontWeight.Medium,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        if (plugin.description.isNotBlank()) {
                                            Text(
                                                text = plugin.description,
                                                style = MaterialTheme.typography.bodyMedium,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                maxLines = 2,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                    }
                                    Spacer(modifier = Modifier.width(8.dp))
                                    MetaBadge(
                                        icon = null,
                                        text = if (plugin.enabled) {
                                            plugin.version?.let { "v$it" } ?: "enabled"
                                        } else {
                                            "disabled"
                                        },
                                        container = if (plugin.enabled) statusColors.runningContainer else statusColors.neutralContainer,
                                        contentColor = if (plugin.enabled) statusColors.running else statusColors.neutral,
                                    )
                                }
                                if (plugin.skills.isNotEmpty()) {
                                    Spacer(modifier = Modifier.height(8.dp))
                                    FlowRow(
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        verticalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        for (skill in plugin.skills.take(8)) {
                                            MetaBadge(
                                                icon = null,
                                                text = skill.name,
                                                container = statusColors.composerPill,
                                                contentColor = MaterialTheme.colorScheme.onSurfaceVariant,
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        if (standaloneSkills.isNotEmpty()) {
                            if (plugins.isNotEmpty()) {
                                HorizontalDivider(
                                    thickness = 1.dp,
                                    color = statusColors.borderSubtle,
                                    modifier = Modifier.padding(start = 16.dp),
                                )
                            }
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp, vertical = 12.dp),
                            ) {
                                Text(
                                    text = "Standalone skills",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                Spacer(modifier = Modifier.height(8.dp))
                                FlowRow(
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    for (sk in standaloneSkills.take(16)) {
                                        MetaBadge(
                                            icon = null,
                                            text = sk.name,
                                            container = statusColors.composerPill,
                                            contentColor = MaterialTheme.colorScheme.onSurface,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // 3. Paired Devices Security Grouped Section
            item(key = "devices_section") {
                SettingsGroupSection(
                    title = "PAIRED DEVICES · ${activeDevices.size}/$maxPairedDevices",
                ) {
                    if (activeDevices.isEmpty()) {
                        Text(
                            text = "No active paired devices reported.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(16.dp),
                        )
                    } else {
                        activeDevices.forEachIndexed { idx, dev ->
                            if (idx > 0) {
                                HorizontalDivider(
                                    thickness = 1.dp,
                                    color = statusColors.borderSubtle,
                                    modifier = Modifier.padding(start = 16.dp),
                                )
                            }
                            val isThisDevice = dev.deviceId == currentDeviceId
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(start = 16.dp, end = 6.dp, top = 10.dp, bottom = 10.dp),
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text(
                                            text = dev.deviceName,
                                            style = MaterialTheme.typography.bodyLarge,
                                            fontWeight = FontWeight.Medium,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        if (isThisDevice) {
                                            Spacer(modifier = Modifier.width(6.dp))
                                            MetaBadge(
                                                icon = null,
                                                text = "This device",
                                                container = statusColors.runningContainer,
                                                contentColor = statusColors.running,
                                            )
                                        }
                                    }
                                    Text(
                                        text = "${dev.platform} · ${dev.ipMasked ?: "local"} · ${formatRelativeTime(dev.lastSeenAt ?: dev.pairedAt)}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                IconButton(
                                    onClick = { pendingRevokeDevice = dev },
                                    modifier = Modifier.size(44.dp),
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.DeleteOutline,
                                        contentDescription = "Revoke ${dev.deviceName}",
                                        tint = statusColors.error,
                                        modifier = Modifier.size(20.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // 4. Recent Alerts Grouped Section
            item(key = "alerts_section") {
                SettingsGroupSection(
                    title = "RECENT ALERTS (${alerts.size})",
                    trailingAction = {
                        if (!notifPermissionGranted) {
                            TextButton(
                                onClick = {
                                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !askedNotifOnce) {
                                        notifLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                                    } else {
                                        AntigravityMonitorService.openNotificationSettings(context)
                                    }
                                },
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 0.dp),
                            ) {
                                Text(
                                    text = if (askedNotifOnce) "Open Settings" else "Enable Push",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = statusColors.error,
                                )
                            }
                        } else {
                            TextButton(
                                onClick = { AntigravityMonitorService.postTestNotification(context) },
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 0.dp),
                            ) {
                                Text(
                                    text = "Test Push",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = statusColors.running,
                                )
                            }
                        }
                    },
                ) {
                    if (alerts.isEmpty()) {
                        Text(
                            text = "No alerts yet. Session completions, errors, and approval prompts appear here in real time.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(16.dp),
                        )
                    } else {
                        val visibleAlerts = alerts.take(15)
                        visibleAlerts.forEachIndexed { idx, alert ->
                            if (idx > 0) {
                                HorizontalDivider(
                                    thickness = 1.dp,
                                    color = statusColors.borderSubtle,
                                    modifier = Modifier.padding(start = 16.dp),
                                )
                            }
                            AlertSettingsRow(
                                alert = alert,
                                isResponding = respondingAlertIds.contains(alert.id),
                                onClick = {
                                    alert.conversationId?.takeIf { it.isNotBlank() }?.let(onOpenAlertConversation)
                                },
                                onRespond = { decision, answer ->
                                    onRespondAlert(alert, decision, answer)
                                },
                            )
                        }
                    }
                }
            }

            // 5. Preferences & Connection Grouped Section
            item(key = "settings_section") {
                SettingsGroupSection(title = "PREFERENCES") {
                    SettingToggleRow(
                        title = "Warm Charcoal Dark",
                        subtitle = "Switch between dark charcoal and paper white",
                        checked = darkTheme,
                        onCheckedChange = { onToggleDarkTheme() },
                    )
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        HorizontalDivider(
                            thickness = 1.dp,
                            color = statusColors.borderSubtle,
                            modifier = Modifier.padding(start = 16.dp),
                        )
                        SettingToggleRow(
                            title = "Material You Dynamic Color",
                            subtitle = "Adapt palette to Android wallpaper",
                            checked = dynamicColor,
                            onCheckedChange = { onToggleDynamicColor() },
                        )
                    }
                    HorizontalDivider(
                        thickness = 1.dp,
                        color = statusColors.borderSubtle,
                        modifier = Modifier.padding(start = 16.dp),
                    )
                    SettingToggleRow(
                        title = "Background Device Notifications",
                        subtitle = "Keep live connection active for real Android alerts even when minimized",
                        checked = backgroundMonitorActive,
                        onCheckedChange = { onToggleBackgroundMonitor() },
                    )

                    if (credentials != null) {
                        HorizontalDivider(
                            thickness = 1.dp,
                            color = statusColors.borderSubtle,
                            modifier = Modifier.padding(start = 16.dp),
                        )
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                        ) {
                            Text(
                                text = "Bridge URL",
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(
                                text = credentials.baseUrl,
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurface,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (!credentials.fingerprint.isNullOrBlank()) {
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(
                                    text = "Fingerprint · ${credentials.fingerprint}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }

                        HorizontalDivider(
                            thickness = 1.dp,
                            color = statusColors.borderSubtle,
                            modifier = Modifier.padding(start = 16.dp),
                        )
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { showUnpairConfirm = true }
                                .padding(horizontal = 16.dp, vertical = 14.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.LinkOff,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.error,
                                modifier = Modifier.size(19.dp),
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Text(
                                text = "Unpair This Device",
                                style = MaterialTheme.typography.bodyLarge,
                                fontWeight = FontWeight.Medium,
                                color = MaterialTheme.colorScheme.error,
                            )
                        }
                    }
                }
            }

            // 6. Mandatory Open-Source Non-Affiliation & Personal Companion Notice
            item(key = "legal_notice") {
                SettingsGroupSection(title = "ABOUT") {
                    Row(
                        verticalAlignment = Alignment.Top,
                        modifier = Modifier.padding(16.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Info,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier
                                .padding(top = 2.dp)
                                .size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Column {
                            Text(
                                text = stringResource(R.string.legal_non_affiliation_notice),
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = "Personal single-user companion (MIT License). Zero cloud telemetry; all data stays between your workstation and your Android device.",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }

            item(key = "control_bottom_spacer") {
                Spacer(modifier = Modifier.height(12.dp))
            }
        }
    }

    pendingRevokeDevice?.let { targetDevice ->
        AlertDialog(
            onDismissRequest = { pendingRevokeDevice = null },
            containerColor = statusColors.sidebarSurface,
            title = { Text("Revoke device access?") },
            text = {
                Text(
                    "Immediately invalidate the Bearer token for \"${targetDevice.deviceName}\"? Active SSE streams for that device will be terminated."
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        val id = targetDevice.deviceId
                        pendingRevokeDevice = null
                        onRevokeDevice(id)
                    },
                    colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
                ) {
                    Text("Revoke")
                }
            },
            dismissButton = {
                TextButton(onClick = { pendingRevokeDevice = null }) { Text("Cancel") }
            },
        )
    }

    if (showUnpairConfirm) {
        AlertDialog(
            onDismissRequest = { showUnpairConfirm = false },
            containerColor = statusColors.sidebarSurface,
            title = { Text("Unpair workstation?") },
            text = { Text("This clears the encrypted Bearer token from Android Keystore on this phone.") },
            confirmButton = {
                TextButton(
                    onClick = {
                        showUnpairConfirm = false
                        onUnpair()
                    },
                    colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
                ) {
                    Text("Unpair")
                }
            },
            dismissButton = {
                TextButton(onClick = { showUnpairConfirm = false }) { Text("Cancel") }
            },
        )
    }
}

@Composable
private fun SettingsGroupSection(
    title: String,
    trailingAction: (@Composable () -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val statusColors = LocalAntigravityStatusColors.current

    Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 6.dp, vertical = 4.dp),
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.labelMedium.copy(
                    fontSize = 11.sp,
                    letterSpacing = 0.5.sp,
                    fontWeight = FontWeight.SemiBold,
                ),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (trailingAction != null) {
                trailingAction()
            }
        }
        Spacer(modifier = Modifier.height(4.dp))
        Surface(
            color = statusColors.surfaceElevated,
            border = BorderStroke(1.dp, statusColors.borderSubtle),
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(content = content)
        }
    }
}

@Composable
private fun McpServerSettingsRow(server: McpServer) {
    val statusColors = LocalAntigravityStatusColors.current
    val isHealthy = server.ready || server.status.contains("READY", ignoreCase = true) ||
        server.status.contains("CONFIGURED", ignoreCase = true)
    val hasError = !server.error.isNullOrBlank() || server.status.contains("ERROR", ignoreCase = true)

    val (accent, container) = when {
        hasError -> statusColors.error to statusColors.errorContainer
        isHealthy -> statusColors.running to statusColors.runningContainer
        else -> statusColors.waiting to statusColors.waitingContainer
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 12.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Box(
                modifier = Modifier
                    .size(7.dp)
                    .clip(CircleShape)
                    .background(accent),
            )
            Spacer(modifier = Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = server.name,
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = buildString {
                        append("${server.toolCount} tools")
                        if (!server.transport.isNullOrBlank()) {
                            append(" · ")
                            append(server.transport)
                        }
                        if (!server.pluginName.isNullOrBlank()) {
                            append(" · ")
                            append(server.pluginName)
                        }
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Spacer(modifier = Modifier.width(8.dp))
            MetaBadge(
                icon = null,
                text = server.status.removePrefix("MCP_SERVER_STATUS_").lowercase(),
                container = container,
                contentColor = accent,
            )
        }
        if (!server.error.isNullOrBlank()) {
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = server.error,
                style = MaterialTheme.typography.labelSmall,
                color = statusColors.error,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AlertSettingsRow(
    alert: AlertItem,
    isResponding: Boolean,
    onClick: () -> Unit,
    onRespond: (decision: String?, answer: String?) -> Unit,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val kind = alert.kind.lowercase()
    val status = alert.status.lowercase()
    val accent = when {
        alert.isPendingAction -> statusColors.waiting
        kind == "error" || alert.severity.equals("error", ignoreCase = true) || alert.severity.equals("critical", ignoreCase = true) -> statusColors.error
        kind == "completed" || alert.severity.equals("success", ignoreCase = true) -> statusColors.running
        status == "resolved" -> statusColors.running
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    }

    val (statusLabel, statusBg, statusFg) = when {
        alert.isPendingAction && kind == "approval" -> Triple("Approval", statusColors.waitingContainer, statusColors.waiting)
        alert.isPendingAction && kind == "question" -> Triple("Question", statusColors.waitingContainer, statusColors.waiting)
        status == "resolved" && alert.resolution?.decision == "deny" -> Triple("Denied", statusColors.errorContainer, statusColors.error)
        status == "resolved" && alert.resolution?.decision == "allow" -> Triple("Approved", statusColors.runningContainer, statusColors.running)
        status == "resolved" -> Triple("Answered", statusColors.runningContainer, statusColors.running)
        status == "expired" -> Triple("Expired", statusColors.neutralContainer, statusColors.neutral)
        status == "dismissed" -> Triple("Dismissed", statusColors.neutralContainer, statusColors.neutral)
        kind == "completed" -> Triple("Finished", statusColors.runningContainer, statusColors.running)
        kind == "error" -> Triple("Error", statusColors.errorContainer, statusColors.error)
        else -> Triple("", Color.Transparent, Color.Transparent)
    }

    Row(
        verticalAlignment = Alignment.Top,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(enabled = !alert.conversationId.isNullOrBlank(), onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 12.dp),
    ) {
        Box(
            modifier = Modifier
                .padding(top = 7.dp)
                .size(7.dp)
                .clip(CircleShape)
                .background(accent),
        )
        Spacer(modifier = Modifier.width(10.dp))
        Column(modifier = Modifier.weight(1f)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = alert.title,
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Spacer(modifier = Modifier.width(6.dp))
                if (statusLabel.isNotEmpty()) {
                    MetaBadge(
                        icon = null,
                        text = statusLabel,
                        container = statusBg,
                        contentColor = statusFg,
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                }
                Text(
                    text = formatRelativeTime(alert.createdAt),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            if (!alert.projectName.isNullOrBlank()) {
                Text(
                    text = alert.projectName,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (alert.body.isNotBlank()) {
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = alert.body,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (!alert.commandPreview.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(6.dp))
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = statusColors.codeBackground,
                    border = BorderStroke(1.dp, statusColors.borderSubtle),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = "$ ${alert.commandPreview.trim()}",
                        style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace),
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp),
                    )
                }
            }
            if (alert.isPendingAction) {
                Spacer(modifier = Modifier.height(8.dp))
                if (kind == "approval") {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = { onRespond("allow", null) },
                            enabled = !isResponding,
                            shape = RoundedCornerShape(10.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = statusColors.running,
                                contentColor = Color.White,
                            ),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                        ) {
                            Icon(Icons.Rounded.Check, contentDescription = null, modifier = Modifier.size(14.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Approve", style = MaterialTheme.typography.labelMedium)
                        }
                        OutlinedButton(
                            onClick = { onRespond("deny", null) },
                            enabled = !isResponding,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, statusColors.error.copy(alpha = 0.6f)),
                            colors = ButtonDefaults.outlinedButtonColors(contentColor = statusColors.error),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                        ) {
                            Icon(Icons.Rounded.Close, contentDescription = null, modifier = Modifier.size(14.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Deny", style = MaterialTheme.typography.labelMedium)
                        }
                    }
                } else if (alert.options.isNotEmpty()) {
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        alert.options.take(4).forEach { opt ->
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = statusColors.composerPill,
                                border = BorderStroke(1.dp, statusColors.borderSubtle),
                                onClick = { if (!isResponding) onRespond("answer", opt) },
                                enabled = !isResponding,
                            ) {
                                Text(
                                    text = opt,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp),
                                )
                            }
                        }
                    }
                }
            } else if (!alert.resolution?.answer.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "Reply: ${alert.resolution?.answer}",
                    style = MaterialTheme.typography.labelSmall,
                    color = statusColors.running,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
private fun SettingToggleRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 11.dp),
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = FontWeight.Medium,
            )
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(modifier = Modifier.width(12.dp))
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}
