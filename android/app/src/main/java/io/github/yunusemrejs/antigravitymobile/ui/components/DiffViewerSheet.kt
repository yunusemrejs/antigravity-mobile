package io.github.yunusemrejs.antigravitymobile.ui.components

import androidx.compose.animation.AnimatedVisibility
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
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.yunusemrejs.antigravitymobile.data.DiffFileSummary
import io.github.yunusemrejs.antigravitymobile.data.FileDiffResponse
import io.github.yunusemrejs.antigravitymobile.data.WorkspaceDiffResponse
import io.github.yunusemrejs.antigravitymobile.ui.theme.LocalAntigravityStatusColors
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

enum class DiffLineKind {
    HUNK,
    ADDED,
    REMOVED,
    CONTEXT,
}

@Immutable
data class ParsedDiffLine(
    val kind: DiffLineKind,
    val oldLine: Int?,
    val newLine: Int?,
    val text: String,
)

private val HUNK_HEADER_REGEX = Regex("^@@ -(\\d+)(?:,\\d+)? \\+(\\d+)(?:,\\d+)? @@.*$")

/**
 * Parses a standard unified git diff into display lines with computed old/new line numbers.
 */
fun parseUnifiedDiffLines(rawDiff: String): List<ParsedDiffLine> {
    if (rawDiff.isBlank()) return emptyList()
    val result = ArrayList<ParsedDiffLine>()
    var oldNum = 0
    var newNum = 0
    var inHunk = false

    for (rawLine in rawDiff.replace("\r\n", "\n").split("\n")) {
        if (rawLine.startsWith("diff --git ") ||
            rawLine.startsWith("index ") ||
            rawLine.startsWith("new file mode") ||
            rawLine.startsWith("deleted file mode") ||
            rawLine.startsWith("old mode") ||
            rawLine.startsWith("new mode") ||
            rawLine.startsWith("similarity index") ||
            rawLine.startsWith("rename from ") ||
            rawLine.startsWith("rename to ") ||
            rawLine.startsWith("--- ") ||
            rawLine.startsWith("+++ ")
        ) {
            continue
        }

        val hunkMatch = HUNK_HEADER_REGEX.matchEntire(rawLine)
        if (hunkMatch != null) {
            oldNum = hunkMatch.groupValues[1].toIntOrNull() ?: 1
            newNum = hunkMatch.groupValues[2].toIntOrNull() ?: 1
            inHunk = true
            result.add(ParsedDiffLine(DiffLineKind.HUNK, null, null, rawLine))
            continue
        }

        if (!inHunk) continue
        if (rawLine == "\\ No newline at end of file") {
            result.add(ParsedDiffLine(DiffLineKind.CONTEXT, null, null, rawLine))
            continue
        }

        when {
            rawLine.startsWith("+") -> {
                result.add(ParsedDiffLine(DiffLineKind.ADDED, null, newNum++, rawLine))
            }
            rawLine.startsWith("-") -> {
                result.add(ParsedDiffLine(DiffLineKind.REMOVED, oldNum++, null, rawLine))
            }
            rawLine.startsWith(" ") -> {
                result.add(ParsedDiffLine(DiffLineKind.CONTEXT, oldNum++, newNum++, rawLine))
            }
            rawLine.isNotEmpty() -> {
                result.add(ParsedDiffLine(DiffLineKind.CONTEXT, null, null, rawLine))
            }
        }
    }
    return result
}

/**
 * Full-height ChatGPT-Mobile-styled File-by-File Git Diff Viewer Bottom Sheet.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WorkspaceDiffBottomSheet(
    title: String,
    diffSummary: WorkspaceDiffResponse?,
    isLoadingList: Boolean,
    errorMessage: String?,
    expandedFiles: Set<String>,
    fileDiffCache: Map<String, FileDiffResponse>,
    loadingFiles: Set<String>,
    onToggleFile: (String) -> Unit,
    onRefresh: () -> Unit,
    onDismiss: () -> Unit,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = statusColors.sidebarSurface,
        contentColor = MaterialTheme.colorScheme.onSurface,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .fillMaxHeight(0.90f),
        ) {
            // Top Header
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 18.dp, vertical = 4.dp),
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Files Changed",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    val subtitle = buildString {
                        val repo = diffSummary?.projectName?.takeIf { it.isNotBlank() } ?: title
                        append(repo)
                        diffSummary?.branch?.takeIf { it.isNotBlank() }?.let {
                            append(" · ")
                            append(it)
                        }
                    }
                    if (subtitle.isNotBlank()) {
                        Text(
                            text = subtitle,
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                IconButton(onClick = onRefresh, modifier = Modifier.size(40.dp)) {
                    Icon(
                        imageVector = Icons.Rounded.Refresh,
                        contentDescription = "Refresh changes",
                        modifier = Modifier.size(20.dp),
                    )
                }
                IconButton(onClick = onDismiss, modifier = Modifier.size(40.dp)) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = "Close",
                        modifier = Modifier.size(20.dp),
                    )
                }
            }

            // Aggregate Stats Bar
            if (diffSummary != null && diffSummary.isGit && diffSummary.totalFiles > 0) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 18.dp, vertical = 6.dp),
                ) {
                    Text(
                        text = "${diffSummary.totalFiles} ${if (diffSummary.totalFiles == 1) "file" else "files"}",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Text(
                        text = "+${diffSummary.totalAdditions}",
                        style = MaterialTheme.typography.labelMedium,
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.SemiBold,
                        color = statusColors.running,
                    )
                    Text(
                        text = "-${diffSummary.totalDeletions}",
                        style = MaterialTheme.typography.labelMedium,
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.SemiBold,
                        color = statusColors.error,
                    )
                }
            }

            HorizontalDivider(thickness = 1.dp, color = statusColors.borderSubtle)

            when {
                isLoadingList && diffSummary == null -> {
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f),
                    ) {
                        CircularProgressIndicator(strokeWidth = 2.dp)
                    }
                }

                !errorMessage.isNullOrBlank() && diffSummary == null -> {
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f)
                            .padding(24.dp),
                    ) {
                        Text(
                            text = errorMessage,
                            style = MaterialTheme.typography.bodyMedium,
                            color = statusColors.error,
                        )
                    }
                }

                diffSummary != null && !diffSummary.isGit -> {
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f)
                            .padding(24.dp),
                    ) {
                        Text(
                            text = "This workspace is not a Git repository.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }

                diffSummary == null || diffSummary.files.isEmpty() -> {
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f)
                            .padding(24.dp),
                    ) {
                        Text(
                            text = "Working tree clean — no uncommitted changes.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }

                else -> {
                    LazyColumn(
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f),
                    ) {
                        items(diffSummary.files, key = { it.path }) { file ->
                            DiffFileCard(
                                file = file,
                                isExpanded = file.path in expandedFiles,
                                fileDiff = fileDiffCache[file.path],
                                isLoading = file.path in loadingFiles,
                                onToggle = { onToggleFile(file.path) },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DiffFileCard(
    file: DiffFileSummary,
    isExpanded: Boolean,
    fileDiff: FileDiffResponse?,
    isLoading: Boolean,
    onToggle: () -> Unit,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val clipboard = LocalClipboardManager.current
    val scope = rememberCoroutineScope()
    var copied by remember(file.path) { mutableStateOf(false) }

    val (badgeBg, badgeFg, badgeLabel) = when (file.status.uppercase()) {
        "A" -> Triple(statusColors.running.copy(alpha = 0.16f), statusColors.running, "A")
        "U" -> Triple(statusColors.running.copy(alpha = 0.16f), statusColors.running, "?")
        "D" -> Triple(statusColors.error.copy(alpha = 0.16f), statusColors.error, "D")
        "R" -> Triple(Color(0xFF3B82F6).copy(alpha = 0.16f), Color(0xFF60A5FA), "R")
        else -> Triple(statusColors.waiting.copy(alpha = 0.16f), statusColors.waiting, "M")
    }

    val lastSlash = file.path.lastIndexOf('/')
    val dirPrefix = if (lastSlash > 0) file.path.substring(0, lastSlash + 1) else ""
    val fileName = if (lastSlash >= 0) file.path.substring(lastSlash + 1) else file.path

    Surface(
        color = statusColors.surfaceElevated,
        border = BorderStroke(1.dp, statusColors.borderSubtle),
        shape = RoundedCornerShape(14.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            // File header row
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable(onClick = onToggle)
                    .padding(horizontal = 12.dp, vertical = 11.dp),
            ) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(22.dp)
                        .clip(RoundedCornerShape(6.dp))
                        .background(badgeBg),
                ) {
                    Text(
                        text = badgeLabel,
                        style = MaterialTheme.typography.labelSmall,
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold,
                        color = badgeFg,
                    )
                }
                Spacer(modifier = Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = fileName,
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (dirPrefix.isNotEmpty()) {
                        Text(
                            text = dirPrefix,
                            style = MaterialTheme.typography.labelSmall,
                            fontFamily = FontFamily.Monospace,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                Spacer(modifier = Modifier.width(8.dp))
                if (file.sensitive) {
                    Icon(
                        imageVector = Icons.Rounded.Lock,
                        contentDescription = "Sensitive file",
                        tint = statusColors.waiting,
                        modifier = Modifier.size(15.dp),
                    )
                } else if (file.binary) {
                    Text(
                        text = "BIN",
                        style = MaterialTheme.typography.labelSmall,
                        fontFamily = FontFamily.Monospace,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                } else {
                    if (file.additions > 0) {
                        Text(
                            text = "+${file.additions}",
                            style = MaterialTheme.typography.labelSmall,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.SemiBold,
                            color = statusColors.running,
                        )
                    }
                    if (file.deletions > 0) {
                        Spacer(modifier = Modifier.width(5.dp))
                        Text(
                            text = "-${file.deletions}",
                            style = MaterialTheme.typography.labelSmall,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.SemiBold,
                            color = statusColors.error,
                        )
                    }
                }
                Spacer(modifier = Modifier.width(6.dp))
                Icon(
                    imageVector = if (isExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                    contentDescription = if (isExpanded) "Collapse diff" else "Expand diff",
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(18.dp),
                )
            }

            // Expandable Unified Diff Body
            AnimatedVisibility(visible = isExpanded) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    HorizontalDivider(thickness = 1.dp, color = statusColors.borderSubtle)
                    when {
                        isLoading && fileDiff == null -> {
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 20.dp),
                            ) {
                                CircularProgressIndicator(
                                    strokeWidth = 2.dp,
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                        }

                        file.sensitive || fileDiff?.sensitive == true -> {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 14.dp, vertical = 14.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Lock,
                                    contentDescription = null,
                                    tint = statusColors.waiting,
                                    modifier = Modifier.size(16.dp),
                                )
                                Text(
                                    text = "Diff hidden for security (sensitive credential or .env file).",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }

                        file.binary || fileDiff?.binary == true -> {
                            Text(
                                text = "Binary file — text diff preview unavailable.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 14.dp),
                            )
                        }

                        fileDiff != null && !fileDiff.ok -> {
                            Text(
                                text = fileDiff.error ?: "Unable to load diff.",
                                style = MaterialTheme.typography.bodySmall,
                                color = statusColors.error,
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 14.dp),
                            )
                        }

                        else -> {
                            val rawDiff = fileDiff?.diff.orEmpty()
                            val parsed = remember(rawDiff) { parseUnifiedDiffLines(rawDiff) }

                            // Mini diff toolbar (path + Copy)
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(statusColors.codeHeader)
                                    .padding(horizontal = 12.dp, vertical = 6.dp),
                            ) {
                                Text(
                                    text = file.path,
                                    style = MaterialTheme.typography.labelSmall,
                                    fontFamily = FontFamily.Monospace,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                if (rawDiff.isNotBlank()) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(8.dp))
                                            .clickable {
                                                clipboard.setText(AnnotatedString(rawDiff))
                                                copied = true
                                                scope.launch {
                                                    delay(1500)
                                                    copied = false
                                                }
                                            }
                                            .padding(horizontal = 8.dp, vertical = 4.dp),
                                    ) {
                                        Icon(
                                            imageVector = if (copied) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                                            contentDescription = "Copy diff",
                                            tint = if (copied) statusColors.running else MaterialTheme.colorScheme.onSurfaceVariant,
                                            modifier = Modifier.size(13.dp),
                                        )
                                        Text(
                                            text = if (copied) "Copied" else "Copy",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = if (copied) statusColors.running else MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                            }

                            if (parsed.isEmpty()) {
                                Text(
                                    text = "No textual diff hunks (file mode or empty change).",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                                )
                            } else {
                                val hScroll = rememberScrollState()
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .background(statusColors.codeBackground)
                                        .horizontalScroll(hScroll)
                                        .padding(vertical = 6.dp),
                                ) {
                                    for (line in parsed) {
                                        val (rowBg, textColor) = when (line.kind) {
                                            DiffLineKind.HUNK ->
                                                Color(0xFF3B82F6).copy(alpha = 0.12f) to Color(0xFF60A5FA)
                                            DiffLineKind.ADDED ->
                                                statusColors.running.copy(alpha = 0.14f) to statusColors.running
                                            DiffLineKind.REMOVED ->
                                                statusColors.error.copy(alpha = 0.14f) to statusColors.error
                                            DiffLineKind.CONTEXT ->
                                                Color.Transparent to MaterialTheme.colorScheme.onSurface.copy(alpha = 0.85f)
                                        }
                                        val gutter = when (line.kind) {
                                            DiffLineKind.HUNK -> "  ··  "
                                            else -> {
                                                val o = line.oldLine?.toString()?.padStart(3) ?: "   "
                                                val n = line.newLine?.toString()?.padStart(3) ?: "   "
                                                "$o $n "
                                            }
                                        }
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .background(rowBg)
                                                .padding(horizontal = 10.dp, vertical = 1.5.dp),
                                        ) {
                                            Text(
                                                text = gutter,
                                                fontFamily = FontFamily.Monospace,
                                                fontSize = 11.sp,
                                                lineHeight = 16.sp,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.55f),
                                                softWrap = false,
                                            )
                                            Text(
                                                text = line.text,
                                                fontFamily = FontFamily.Monospace,
                                                fontSize = 12.sp,
                                                lineHeight = 16.sp,
                                                color = textColor,
                                                softWrap = false,
                                            )
                                        }
                                    }
                                }
                            }

                            if (fileDiff?.truncated == true) {
                                Text(
                                    text = "Diff truncated at 64 KB for mobile speed.",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = statusColors.waiting,
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
