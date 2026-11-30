package io.github.yunusemrejs.antigravitymobile.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Hub
import androidx.compose.material.icons.rounded.PushPin
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.yunusemrejs.antigravitymobile.data.Session
import io.github.yunusemrejs.antigravitymobile.ui.components.PulsingLiveDot
import io.github.yunusemrejs.antigravitymobile.ui.components.formatRelativeTime
import io.github.yunusemrejs.antigravitymobile.ui.components.shortModelName
import io.github.yunusemrejs.antigravitymobile.ui.theme.LocalAntigravityStatusColors

/**
 * Reusable flat ChatGPT-style session list row used in ProjectWorkspaceScreen
 * and session search/history lists.
 */
@Composable
fun SessionListRow(
    session: Session,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val isRunning = session.status == "running"
    val hasErrors = session.totalErrors > 0 || session.status == "error"

    Row(
        verticalAlignment = Alignment.Top,
        modifier = modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 20.dp, vertical = 14.dp),
    ) {
        if (isRunning || hasErrors) {
            PulsingLiveDot(
                color = if (hasErrors) statusColors.error else statusColors.running,
                size = 7.dp,
                pulsing = isRunning,
                modifier = Modifier.padding(top = 7.dp),
            )
            Spacer(modifier = Modifier.width(10.dp))
        }
        Column(modifier = Modifier.weight(1f)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = session.title.ifBlank { "Untitled chat" },
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Medium,
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (session.pinned) {
                    Icon(
                        imageVector = Icons.Rounded.PushPin,
                        contentDescription = "Pinned",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier
                            .padding(start = 6.dp)
                            .size(13.dp),
                    )
                }
                if (session.starred) {
                    Icon(
                        imageVector = Icons.Rounded.Star,
                        contentDescription = "Starred",
                        tint = statusColors.waiting,
                        modifier = Modifier
                            .padding(start = 4.dp)
                            .size(13.dp),
                    )
                }
                if (session.hasSwarm) {
                    Icon(
                        imageVector = Icons.Rounded.Hub,
                        contentDescription = "Swarm",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier
                            .padding(start = 4.dp)
                            .size(13.dp),
                    )
                }
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = formatRelativeTime(session.updatedAt ?: session.createdAt),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Spacer(modifier = Modifier.height(4.dp))
            val snippet = session.lastMessage?.takeIf { it.isNotBlank() }
                ?: session.summary?.takeIf { it.isNotBlank() }
            val subtitle = buildList {
                if (session.userTurns > 0) {
                    add("${session.userTurns} ${if (session.userTurns == 1) "turn" else "turns"}")
                }
                snippet?.let { add(it.replace('\n', ' ')) }
            }.joinToString(" · ").ifBlank {
                session.model?.let(::shortModelName) ?: "Tap to continue chat"
            }
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}
