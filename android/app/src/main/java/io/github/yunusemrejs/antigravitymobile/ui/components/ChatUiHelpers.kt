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
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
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
 * Unified Antigravity Mobile brand mark: Obsidian squircle + sculpted platinum Ascension Delta
 * + levitating emerald gravity core + dual wireless telemetry arcs. Identical across the
 * Antigravity Plugin sidebar, Side Pane, Android launcher icon, PWA, and Compose screens.
 */
@Composable
fun AntigravityLogoMark(
    modifier: Modifier = Modifier,
    size: Dp = 44.dp,
    inkColor: Color = Color(0xFFFAFAFC),
    beaconColor: Color = Color(0xFF34D399),
) {
    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val corner = w * 0.24f

        // Obsidian squircle tile + subtle emerald bottom glow + hairline specular rim
        drawRoundRect(
            brush = Brush.linearGradient(
                colors = listOf(Color(0xFF222228), Color(0xFF131317), Color(0xFF09090C)),
                start = Offset(w * 0.1f, 0f),
                end = Offset(w * 0.9f, h),
            ),
            cornerRadius = CornerRadius(corner, corner),
        )
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(Color(0x4710B981), Color(0x0010B981)),
                center = Offset(w * 0.47f, h * 0.65f),
                radius = w * 0.44f,
            ),
            radius = w * 0.44f,
            center = Offset(w * 0.47f, h * 0.65f),
        )
        drawRoundRect(
            brush = Brush.linearGradient(
                colors = listOf(Color(0x3BFFFFFF), Color(0x12FFFFFF), Color(0x5934D399)),
                start = Offset(0f, 0f),
                end = Offset(w, h),
            ),
            cornerRadius = CornerRadius(corner, corner),
            style = Stroke(width = (w * 0.022f).coerceAtLeast(1.2f)),
        )

        // Sculpted Ascension Delta (matches canonical 128x128 SVG geometry)
        fun sx(v: Float) = w * (v / 128f)
        fun sy(v: Float) = h * (v / 128f)
        val deltaPath = Path().apply {
            moveTo(sx(57.5f), sy(32.8f))
            cubicTo(sx(58.6f), sy(30.4f), sx(61.4f), sy(30.4f), sx(62.5f), sy(32.8f))
            lineTo(sx(89.6f), sy(90.4f))
            cubicTo(sx(90.7f), sy(92.8f), sx(89.0f), sy(95.5f), sx(86.3f), sy(95.5f))
            lineTo(sx(77.4f), sy(95.5f))
            cubicTo(sx(75.9f), sy(95.5f), sx(74.6f), sy(94.6f), sx(74.0f), sy(93.2f))
            lineTo(sx(60.0f), sy(62.6f))
            lineTo(sx(46.0f), sy(93.2f))
            cubicTo(sx(45.4f), sy(94.6f), sx(44.1f), sy(95.5f), sx(42.6f), sy(95.5f))
            lineTo(sx(33.7f), sy(95.5f))
            cubicTo(sx(31.0f), sy(95.5f), sx(29.3f), sy(92.8f), sx(30.4f), sy(90.4f))
            close()
        }
        drawPath(path = deltaPath, color = inkColor)

        // Levitating live emerald gravity core + glow halo
        drawCircle(
            color = Color(0x3810B981),
            radius = sx(10.8f),
            center = Offset(sx(60f), sy(83.5f)),
        )
        drawCircle(
            color = beaconColor,
            radius = sx(6.5f),
            center = Offset(sx(60f), sy(83.5f)),
        )

        // Dual wireless telemetry arcs at top-right apex
        val innerArcSize = Size(sx(25f), sy(25f))
        drawArc(
            color = beaconColor,
            startAngle = -72f,
            sweepAngle = 62f,
            useCenter = false,
            topLeft = Offset(sx(63.5f), sy(33.8f)),
            size = innerArcSize,
            style = Stroke(width = sx(4.0f).coerceAtLeast(1.8f), cap = StrokeCap.Round),
        )
        val outerArcSize = Size(sx(43f), sy(43f))
        drawArc(
            color = Color(0x9410B981),
            startAngle = -72f,
            sweepAngle = 62f,
            useCenter = false,
            topLeft = Offset(sx(56.2f), sy(24.8f)),
            size = outerArcSize,
            style = Stroke(width = sx(3.6f).coerceAtLeast(1.6f), cap = StrokeCap.Round),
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

private val RAW_IPV4_RE = Regex("^(\\d{1,3}\\.){3}\\d{1,3}$")

data class ConnectionEndpointInfo(
    val modeLabel: String,
    val badgeLabel: String,
    val shortEndpoint: String,
    val isTunnel: Boolean,
    val isLocal: Boolean,
)

fun describeConnectionEndpoint(baseUrl: String?): ConnectionEndpointInfo {
    val raw = baseUrl?.trim().orEmpty()
    if (raw.isEmpty()) {
        return ConnectionEndpointInfo("Not connected", "Offline", "Not paired", isTunnel = false, isLocal = false)
    }
    val uri = runCatching { java.net.URI(raw) }.getOrNull()
    val scheme = uri?.scheme?.lowercase().orEmpty()
    val host = uri?.host?.lowercase().orEmpty()
    val port = uri?.port ?: -1
    val portSuffix = if (port > 0 && !((scheme == "https" && port == 443) || (scheme == "http" && port == 80))) ":$port" else ""
    val hostDisplay = (host + portSuffix).ifBlank { raw }

    return when {
        host.endsWith(".trycloudflare.com") -> ConnectionEndpointInfo(
            modeLabel = "Cloudflare Tunnel",
            badgeLabel = "Tunnel",
            shortEndpoint = host,
            isTunnel = true,
            isLocal = false,
        )
        host == "127.0.0.1" || host == "localhost" || host == "10.0.2.2" || host == "::1" -> ConnectionEndpointInfo(
            modeLabel = "Local / ADB",
            badgeLabel = "Local",
            shortEndpoint = hostDisplay,
            isTunnel = false,
            isLocal = true,
        )
        scheme == "https" && !RAW_IPV4_RE.matches(host) && !host.endsWith(".local") -> ConnectionEndpointInfo(
            modeLabel = "Remote HTTPS",
            badgeLabel = "Tunnel",
            shortEndpoint = hostDisplay,
            isTunnel = true,
            isLocal = false,
        )
        else -> ConnectionEndpointInfo(
            modeLabel = "Wi-Fi LAN",
            badgeLabel = "LAN",
            shortEndpoint = hostDisplay,
            isTunnel = false,
            isLocal = false,
        )
    }
}

fun sanitizeHostDisplayName(hostName: String?, endpoint: ConnectionEndpointInfo): String {
    val clean = hostName?.trim().orEmpty()
    if (clean.isEmpty() || RAW_IPV4_RE.matches(clean) || clean.equals("localhost", ignoreCase = true)) {
        return if (endpoint.isTunnel) "Cloudflare Tunnel" else "Antigravity Host"
    }
    return clean
}
