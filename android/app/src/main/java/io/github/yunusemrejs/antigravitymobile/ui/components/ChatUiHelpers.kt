package io.github.yunusemrejs.antigravitymobile.ui.components

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.yunusemrejs.antigravitymobile.data.Session
import io.github.yunusemrejs.antigravitymobile.ui.theme.LocalAntigravityStatusColors
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit

@Immutable
data class SessionTimeGroup(
    val label: String,
    val sessions: List<Session>,
)

@Immutable
data class ModelTierOption(
    val id: String,
    val label: String,
    val subtitle: String,
)

val ANTIGRAVITY_MODEL_TIERS: List<ModelTierOption> = listOf(
    ModelTierOption(
        id = "pro",
        label = "Pro",
        subtitle = "Deep reasoning & multi-file engineering",
    ),
    ModelTierOption(
        id = "flash",
        label = "Flash",
        subtitle = "Fast, balanced everyday coding & commands",
    ),
    ModelTierOption(
        id = "flash_lite",
        label = "Flash Lite",
        subtitle = "Lowest latency for quick checks & status",
    ),
)

fun modelDisplayLabel(modelId: String?): String = when (modelId?.trim()?.lowercase()) {
    "pro" -> "Pro"
    "flash_lite", "flash-lite", "lite" -> "Flash Lite"
    "flash" -> "Flash"
    else -> when {
        modelId.isNullOrBlank() -> "Pro"
        modelId.contains("lite", ignoreCase = true) -> "Flash Lite"
        modelId.contains("flash", ignoreCase = true) -> "Flash"
        modelId.contains("pro", ignoreCase = true) -> "Pro"
        else -> modelId.trim().replaceFirstChar { it.uppercaseChar() }.take(14)
    }
}

fun shortModelName(raw: String): String {
    val clean = raw.trim()
    return when {
        clean.contains("flash_lite", ignoreCase = true) || clean.contains("flash-lite", ignoreCase = true) -> "flash lite"
        clean.contains("flash", ignoreCase = true) -> "flash"
        clean.contains("pro", ignoreCase = true) -> "pro"
        clean.contains("neon", ignoreCase = true) -> clean.substringAfter("gemini-").take(14)
        else -> clean.take(16)
    }
}

fun formatRelativeTime(isoTimestamp: String?): String {
    if (isoTimestamp.isNullOrBlank()) return ""
    val instant = runCatching { Instant.parse(isoTimestamp) }.getOrNull() ?: return isoTimestamp.take(16)
    val now = Instant.now()
    val seconds = ChronoUnit.SECONDS.between(instant, now).coerceAtLeast(0)
    return when {
        seconds < 60 -> "now"
        seconds < 3600 -> "${seconds / 60}m"
        seconds < 86400 -> "${seconds / 3600}h"
        else -> "${seconds / 86400}d"
    }
}

/**
 * Groups non-archived sessions into ChatGPT Mobile chronological buckets:
 * Pinned, Today, Yesterday, Previous 7 Days, and Older.
 */
fun groupSessionsChronologically(
    sessions: List<Session>,
    now: Instant = Instant.now(),
    zoneId: ZoneId = ZoneId.systemDefault(),
): List<SessionTimeGroup> {
    val visible = sessions.filterNot { it.archived }
    if (visible.isEmpty()) return emptyList()

    val pinned = mutableListOf<Session>()
    val today = mutableListOf<Session>()
    val yesterday = mutableListOf<Session>()
    val previous7Days = mutableListOf<Session>()
    val older = mutableListOf<Session>()

    val todayDate = now.atZone(zoneId).toLocalDate()
    val yesterdayDate = todayDate.minusDays(1)
    val sevenDaysAgo = todayDate.minusDays(7)

    for (session in visible) {
        if (session.pinned) {
            pinned.add(session)
            continue
        }
        val ts = session.updatedAt ?: session.createdAt
        val sessionDate: LocalDate? = ts?.let { raw ->
            runCatching { Instant.parse(raw).atZone(zoneId).toLocalDate() }.getOrNull()
        } ?: session.day?.let { rawDay ->
            runCatching { LocalDate.parse(rawDay.take(10)) }.getOrNull()
        }

        when {
            sessionDate == null -> older.add(session)
            !sessionDate.isBefore(todayDate) -> today.add(session)
            sessionDate == yesterdayDate -> yesterday.add(session)
            !sessionDate.isBefore(sevenDaysAgo) -> previous7Days.add(session)
            else -> older.add(session)
        }
    }

    return buildList {
        if (pinned.isNotEmpty()) add(SessionTimeGroup("Pinned", pinned))
        if (today.isNotEmpty()) add(SessionTimeGroup("Today", today))
        if (yesterday.isNotEmpty()) add(SessionTimeGroup("Yesterday", yesterday))
        if (previous7Days.isNotEmpty()) add(SessionTimeGroup("Previous 7 Days", previous7Days))
        if (older.isNotEmpty()) add(SessionTimeGroup("Older", older))
    }
}

@Composable
fun PulsingLiveDot(
    color: Color = LocalAntigravityStatusColors.current.running,
    size: Dp = 7.dp,
    pulsing: Boolean = true,
    modifier: Modifier = Modifier,
) {
    val dotAlpha = if (pulsing) {
        val transition = rememberInfiniteTransition(label = "live_dot_pulse")
        val animated by transition.animateFloat(
            initialValue = 1f,
            targetValue = 0.35f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 950),
                repeatMode = RepeatMode.Reverse,
            ),
            label = "live_dot_alpha",
        )
        animated
    } else {
        1f
    }

    Box(
        modifier = modifier
            .size(size)
            .alpha(dotAlpha)
            .clip(CircleShape)
            .background(color),
    )
}

/**
 * Minimal geometric Antigravity orbital delta emblem used on the Empty Chat
 * welcome canvas and QR Pairing screen.
 */
@Composable
fun AntigravityLogoMark(
    modifier: Modifier = Modifier,
    size: Dp = 44.dp,
    inkColor: Color = MaterialTheme.colorScheme.onBackground,
    orbitColor: Color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.55f),
    beaconColor: Color = LocalAntigravityStatusColors.current.running,
) {
    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val strokeWidth = (w * 0.055f).coerceAtLeast(1.8f)

        // Minimal orbital arc
        val orbitPath = Path().apply {
            moveTo(w * 0.14f, h * 0.62f)
            cubicTo(w * 0.14f, h * 0.34f, w * 0.36f, h * 0.20f, w * 0.62f, h * 0.22f)
            cubicTo(w * 0.80f, h * 0.24f, w * 0.90f, h * 0.38f, w * 0.88f, h * 0.54f)
            cubicTo(w * 0.86f, h * 0.72f, w * 0.66f, h * 0.84f, w * 0.40f, h * 0.82f)
            cubicTo(w * 0.24f, h * 0.80f, w * 0.14f, h * 0.72f, w * 0.14f, h * 0.62f)
        }
        drawPath(
            path = orbitPath,
            color = orbitColor,
            style = Stroke(width = strokeWidth, cap = StrokeCap.Round, join = StrokeJoin.Round),
        )

        // Geometric Antigravity delta core
        val deltaPath = Path().apply {
            moveTo(w * 0.50f, h * 0.20f)
            lineTo(w * 0.73f, h * 0.75f)
            lineTo(w * 0.60f, h * 0.75f)
            lineTo(w * 0.50f, h * 0.49f)
            lineTo(w * 0.40f, h * 0.75f)
            lineTo(w * 0.27f, h * 0.75f)
            close()
        }
        drawPath(path = deltaPath, color = inkColor)

        // Subtle live emerald orbital beacon
        drawCircle(
            color = beaconColor,
            radius = w * 0.068f,
            center = Offset(w * 0.75f, h * 0.25f),
        )
    }
}

@Composable
fun MetaBadge(
    icon: ImageVector?,
    text: String,
    container: Color,
    contentColor: Color,
    modifier: Modifier = Modifier,
) {
    Surface(
        color = container,
        shape = RoundedCornerShape(999.dp),
        modifier = modifier,
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
        ) {
            if (icon != null) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = contentColor,
                    modifier = Modifier.size(12.dp),
                )
                Spacer(modifier = Modifier.width(4.dp))
            }
            Text(
                text = text,
                style = MaterialTheme.typography.labelSmall,
                color = contentColor,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}
