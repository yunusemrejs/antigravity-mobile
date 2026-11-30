package io.github.yunusemrejs.antigravitymobile.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.SmartToy
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import io.github.yunusemrejs.antigravitymobile.data.AgentInfo
import io.github.yunusemrejs.antigravitymobile.ui.components.ChatTopBar
import io.github.yunusemrejs.antigravitymobile.ui.theme.LocalAntigravityStatusColors

/**
 * Dedicated Live Agents & Subagents Screen styled in the warm charcoal/paper-white
 * ChatGPT Mobile aesthetic. Tapping an agent opens its conversation transcript.
 */
@Composable
fun AgentsScreen(
    agents: List<AgentInfo>,
    selectedModel: String,
    hasRunningActivity: Boolean,
    hasUnreadAlerts: Boolean,
    onOpenMenu: () -> Unit,
    onRefresh: () -> Unit,
    onOpenConversation: (String) -> Unit,
    snackbarHost: @Composable () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val workingCount = agents.count {
        it.state.equals("working", ignoreCase = true) || it.state.equals("running", ignoreCase = true)
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = snackbarHost,
        topBar = {
            ChatTopBar(
                selectedModel = selectedModel,
                hasRunningActivity = hasRunningActivity,
                hasUnreadAlerts = hasUnreadAlerts,
                titleOverride = "Agents",
                subtitleOverride = "$workingCount working · ${agents.size} total",
                onOpenMenu = onOpenMenu,
                extraActions = {
                    IconButton(onClick = onRefresh, modifier = Modifier.size(44.dp)) {
                        Icon(
                            imageVector = Icons.Rounded.Refresh,
                            contentDescription = "Refresh agents",
                            modifier = Modifier.size(20.dp),
                        )
                    }
                },
            )
        },
        modifier = modifier.fillMaxSize(),
    ) { innerPadding ->
        if (agents.isEmpty()) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
                    .padding(horizontal = 28.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.SmartToy,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(36.dp),
                )
                Spacer(modifier = Modifier.height(12.dp))
                Text(
                    text = "No active agents right now",
                    style = MaterialTheme.typography.titleMedium,
                )
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = "Active subagents and swarm workers running on your Antigravity workstation appear here live.",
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
                items(agents, key = { it.id }) { agent ->
                    AgentListRow(
                        agent = agent,
                        onClick = {
                            val convId = agent.conversationId ?: agent.parentId
                            if (!convId.isNullOrBlank()) onOpenConversation(convId)
                        },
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
