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
import io.github.yunusemrejs.antigravitymobile.data.ModelCatalogEntry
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
data class ModelEffortSplit(
    val baseId: String,
    val effort: String,
)

private val EFFORT_SUFFIX_REGEX = Regex("^(.*)-(xhigh|high|medium|low)$", RegexOption.IGNORE_CASE)

val DEFAULT_ANTIGRAVITY_MODEL_ID: String = "gemini-4-neon-high"

val DEFAULT_ANTIGRAVITY_MODELS: List<ModelCatalogEntry> = listOf(
    ModelCatalogEntry(
        id = "gemini-4-neon",
        label = "Gemini 4 Neon",
        provider = "Google",
        subtitle = "Frontier reasoning & agentic coding",
        efforts = listOf("low", "medium", "high", "xhigh"),
        defaultEffort = "high",
    ),
    ModelCatalogEntry(
        id = "gemini-4-hydrogen",
        label = "Gemini 4 Hydrogen",
        provider = "Google",
        subtitle = "High-speed frontier coding & analysis",
        efforts = listOf("low", "medium", "high", "xhigh"),
        defaultEffort = "high",
    ),
    ModelCatalogEntry(
        id = "gemini-4-argon",
        label = "Gemini 4 Argon",
        provider = "Google",
        subtitle = "Deep architecture & multi-step tasks",
        efforts = listOf("low", "medium", "high"),
        defaultEffort = "high",
    ),
    ModelCatalogEntry(
        id = "gemini-4-carbon",
        label = "Gemini 4 Carbon",
        provider = "Google",
        subtitle = "Balanced daily engineering & planning",
        efforts = listOf("low", "medium", "high"),
        defaultEffort = "high",
    ),
    ModelCatalogEntry(
        id = "gemini-3.8-flash",
        label = "Gemini 3.8 Flash",
        provider = "Google",
        subtitle = "Fast, low-latency everyday coding",
        efforts = listOf("low", "medium", "high"),
        defaultEffort = "medium",
    ),
    ModelCatalogEntry(
        id = "claude-opus-5-5",
        label = "Claude Opus 5.5",
        provider = "Anthropic",
        subtitle = "Deepest Claude reasoning & architecture",
        efforts = listOf("low", "medium", "high"),
        defaultEffort = "high",
    ),
    ModelCatalogEntry(
        id = "claude-sonnet-5-5",
        label = "Claude Sonnet 5.5",
        provider = "Anthropic",
        subtitle = "Fast, high-craft everyday engineering",
        efforts = listOf("low", "medium", "high"),
        defaultEffort = "medium",
    ),
    ModelCatalogEntry(
        id = "gpt-oss-120b",
        label = "GPT-OSS 120B",
        provider = "Open",
        subtitle = "Open-weight reasoning model",
        efforts = listOf("medium"),
        defaultEffort = "medium",
    ),
    ModelCatalogEntry(
        id = "gemini-pro-orchestrator",
        label = "Orchestrator",
        provider = "Google",
        subtitle = "Multi-agent orchestrator routing",
        efforts = emptyList(),
        defaultEffort = "",
    ),
)

fun effortDisplayLabel(effort: String?): String = when (effort?.trim()?.lowercase()) {
    "low" -> "Low"
    "medium" -> "Medium"
    "high" -> "High"
    "xhigh" -> "XHigh"
    else -> ""
}

fun effortShortLabel(effort: String?): String = when (effort?.trim()?.lowercase()) {
    "low" -> "Low"
    "medium" -> "Med"
    "high" -> "High"
    "xhigh" -> "XHigh"
    else -> ""
}

fun splitModelAndEffort(
    modelId: String?,
    catalog: List<ModelCatalogEntry> = DEFAULT_ANTIGRAVITY_MODELS,
): ModelEffortSplit {
    val clean = modelId?.trim().orEmpty()
    if (clean.isEmpty()) return ModelEffortSplit("gemini-4-neon", "high")

    val lower = clean.lowercase()
    if (lower == "pro") return ModelEffortSplit("gemini-4-neon", "high")
    if (lower == "flash") return ModelEffortSplit("gemini-3.8-flash", "medium")
    if (lower == "flash_lite" || lower == "flash-lite") return ModelEffortSplit("gemini-3.8-flash", "low")

    val match = EFFORT_SUFFIX_REGEX.matchEntire(clean)
    val baseId = match?.groupValues?.get(1)?.lowercase() ?: lower
    val parsedEffort = match?.groupValues?.get(2)?.lowercase().orEmpty()
    val entry = catalog.firstOrNull { it.id.equals(baseId, ignoreCase = true) }

    if (entry != null) {
        if (entry.efforts.isEmpty()) return ModelEffortSplit(entry.id, "")
        val resolvedEffort = when {
            parsedEffort.isNotEmpty() && entry.efforts.any { it.equals(parsedEffort, ignoreCase = true) } -> parsedEffort
            parsedEffort == "xhigh" && entry.efforts.contains("high") -> "high"
            entry.defaultEffort.isNotEmpty() -> entry.defaultEffort
            else -> entry.efforts.first()
        }
        return ModelEffortSplit(entry.id, resolvedEffort)
    }

    return ModelEffortSplit(baseId, parsedEffort)
}

fun composeModelId(
    baseId: String,
    effort: String?,
    catalog: List<ModelCatalogEntry> = DEFAULT_ANTIGRAVITY_MODELS,
): String {
    val cleanBase = splitModelAndEffort(baseId, catalog).baseId
    val cleanEffort = effort?.trim()?.lowercase().orEmpty()
    val entry = catalog.firstOrNull { it.id.equals(cleanBase, ignoreCase = true) }

    if (entry != null) {
        if (entry.efforts.isEmpty()) return entry.id
        val clamped = when {
            cleanEffort.isNotEmpty() && entry.efforts.any { it.equals(cleanEffort, ignoreCase = true) } -> cleanEffort
            cleanEffort == "xhigh" && entry.efforts.contains("high") -> "high"
            entry.defaultEffort.isNotEmpty() -> entry.defaultEffort
            else -> entry.efforts.first()
        }
        return "${entry.id}-$clamped"
    }

    return if (cleanEffort.isNotEmpty()) "$cleanBase-$cleanEffort" else cleanBase
}

fun findModelEntry(
    modelId: String?,
    catalog: List<ModelCatalogEntry> = DEFAULT_ANTIGRAVITY_MODELS,
): ModelCatalogEntry? {
    val split = splitModelAndEffort(modelId, catalog)
    return catalog.firstOrNull { it.id.equals(split.baseId, ignoreCase = true) }
}

fun modelDisplayLabel(
    modelId: String?,
    catalog: List<ModelCatalogEntry> = DEFAULT_ANTIGRAVITY_MODELS,
): String {
    val clean = modelId?.trim().orEmpty()
    if (clean.isEmpty()) return "Gemini 4 Neon"
    val split = splitModelAndEffort(clean, catalog)
    val entry = catalog.firstOrNull { it.id.equals(split.baseId, ignoreCase = true) }
    if (entry != null) return entry.label

    return split.baseId
        .split("-")
        .filter { it.isNotBlank() }
        .joinToString(" ") { part ->
            when {
                part.equals("gpt", ignoreCase = true) -> "GPT"
                part.equals("oss", ignoreCase = true) -> "OSS"
                part.matches(Regex("^\\d+(\\.\\d+)?[a-z]?$", RegexOption.IGNORE_CASE)) -> part.uppercase()
                else -> part.replaceFirstChar { it.uppercaseChar() }
            }
        }
        .ifBlank { "Antigravity" }
}

fun shortModelName(
    raw: String,
    catalog: List<ModelCatalogEntry> = DEFAULT_ANTIGRAVITY_MODELS,
): String {
    val split = splitModelAndEffort(raw, catalog)
    val baseLabel = modelDisplayLabel(raw, catalog)
    val effort = effortShortLabel(split.effort)
    return if (effort.isNotEmpty()) "$baseLabel · $effort" else baseLabel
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
