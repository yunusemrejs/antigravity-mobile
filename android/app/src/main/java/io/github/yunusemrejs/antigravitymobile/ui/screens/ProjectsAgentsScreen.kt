package io.github.yunusemrejs.antigravitymobile.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.yunusemrejs.antigravitymobile.data.AgentInfo
import io.github.yunusemrejs.antigravitymobile.ui.components.MetaBadge
import io.github.yunusemrejs.antigravitymobile.ui.components.PulsingLiveDot
import io.github.yunusemrejs.antigravitymobile.ui.theme.LocalAntigravityStatusColors

/**
 * Reusable warm charcoal / paper-white Agent list row shared by AgentsScreen.
 */
@Composable
fun AgentListRow(
    agent: AgentInfo,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val stateLower = agent.state.lowercase()
    val isWorking = stateLower == "working" || stateLower == "running"
    val (accent, container) = when (stateLower) {
        "working", "running" -> statusColors.running to statusColors.runningContainer
        "stopped" -> statusColors.waiting to statusColors.waitingContainer
        "killed", "error" -> statusColors.error to statusColors.errorContainer
        else -> statusColors.neutral to statusColors.neutralContainer
    }

    Row(
        verticalAlignment = Alignment.Top,
        modifier = modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 20.dp, vertical = 14.dp),
    ) {
        PulsingLiveDot(
            color = accent,
            size = 7.dp,
            pulsing = isWorking,
            modifier = Modifier.padding(top = 7.dp),
        )
        Spacer(modifier = Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = agent.name,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Medium,
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Spacer(modifier = Modifier.width(8.dp))
                MetaBadge(
                    icon = null,
                    text = agent.state,
                    container = container,
                    contentColor = accent,
                )
            }
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = buildList {
                    agent.swarmTitle?.takeIf { it.isNotBlank() }?.let { add(it) }
                    add(agent.role)
                    agent.taskSummary?.takeIf { it.isNotBlank() }?.let { add(it) }
                }.joinToString(" · "),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}
