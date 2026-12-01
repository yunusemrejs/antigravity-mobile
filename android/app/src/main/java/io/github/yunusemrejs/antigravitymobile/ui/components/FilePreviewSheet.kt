package io.github.yunusemrejs.antigravitymobile.ui.components

import android.graphics.BitmapFactory
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.ZoomOutMap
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
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.yunusemrejs.antigravitymobile.data.FilePreviewResponse
import io.github.yunusemrejs.antigravitymobile.ui.theme.LocalAntigravityStatusColors
import kotlinx.coroutines.delay

/**
 * Full-height in-app File & Zoomable Image Viewer Bottom Sheet.
 * Supports:
 * - Pinch-to-zoom & pan image viewer (1x..5x, double-tap reset) for local PNG/JPG/WebP/GIF images
 * - Monospace code/text file viewer with line numbers, `#Lstart-Lend` emerald range highlight,
 *   auto-scroll to the linked line, horizontal scroll, and 1-tap Copy
 * - Clear security/binary feedback when a path is sensitive or non-previewable
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FilePreviewBottomSheet(
    title: String,
    path: String,
    preview: FilePreviewResponse?,
    imageBytes: ByteArray?,
    isLoading: Boolean,
    errorMessage: String?,
    onDismiss: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val statusColors = LocalAntigravityStatusColors.current
    val clipboardManager = LocalClipboardManager.current
    val isDark = MaterialTheme.colorScheme.surface.luminance() < 0.5f
    var copied by remember(preview?.path, preview?.content) { mutableStateOf(false) }

    LaunchedEffect(copied) {
        if (copied) {
            delay(1800L)
            copied = false
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.background,
        dragHandle = null,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .fillMaxHeight(0.92f)
                .navigationBarsPadding(),
        ) {
            // Header bar
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 14.dp),
            ) {
                Surface(
                    color = statusColors.runningContainer,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.size(36.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = if (preview?.kind == "image") Icons.Rounded.Image else Icons.Rounded.Description,
                            contentDescription = null,
                            tint = statusColors.running,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
                Spacer(modifier = Modifier.width(12.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = preview?.name?.ifBlank { title } ?: title.ifBlank { "File Preview" },
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    val metaLine = buildString {
                        val displayPath = preview?.path?.ifBlank { path } ?: path
                        if (displayPath.isNotBlank()) append(displayPath)
                    }
                    if (metaLine.isNotBlank()) {
                        Text(
                            text = metaLine,
                            style = MaterialTheme.typography.labelSmall,
                            fontFamily = FontFamily.Monospace,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                if (preview?.kind == "text" && preview.content.isNotEmpty()) {
                    IconButton(
                        onClick = {
                            clipboardManager.setText(AnnotatedString(preview.content))
                            copied = true
                        },
                    ) {
                        Icon(
                            imageVector = if (copied) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                            contentDescription = "Copy file content",
                            tint = if (copied) statusColors.running else MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
                IconButton(onClick = onDismiss) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = "Close viewer",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            // Metadata chips row
            if (preview != null) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 16.dp, end = 16.dp, bottom = 10.dp),
                ) {
                    val badgeLabel = when (preview.kind) {
                        "image" -> preview.mimeType ?: "image"
                        "text" -> preview.language?.uppercase() ?: "TEXT"
                        else -> "BINARY"
                    }
                    PreviewMetaBadge(
                        text = badgeLabel,
                        container = statusColors.composerPill,
                        contentColor = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    if (preview.size > 0L) {
                        PreviewMetaBadge(
                            text = formatByteSize(preview.size),
                            container = statusColors.composerPill,
                            contentColor = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    if (preview.kind == "text" && preview.totalLines > 0) {
                        val lineRange = if (preview.startLine != null) {
                            val end = preview.endLine ?: preview.startLine
                            if (end > preview.startLine) "L${preview.startLine}–L$end" else "L${preview.startLine}"
                        } else {
                            "${preview.totalLines} lines"
                        }
                        PreviewMetaBadge(
                            text = lineRange,
                            container = if (preview.startLine != null) statusColors.runningContainer else statusColors.composerPill,
                            contentColor = if (preview.startLine != null) statusColors.running else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    if (preview.truncated) {
                        PreviewMetaBadge(
                            text = "Truncated 256 KB",
                            container = statusColors.waitingContainer,
                            contentColor = statusColors.waiting,
                        )
                    }
                }
            }

            HorizontalDivider(thickness = 1.dp, color = statusColors.borderSubtle)

            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
            ) {
                when {
                    isLoading -> {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center,
                            modifier = Modifier.fillMaxSize(),
                        ) {
                            CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(28.dp))
                            Spacer(modifier = Modifier.height(12.dp))
                            Text(
                                text = "Loading from host…",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }

                    !errorMessage.isNullOrBlank() -> {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center,
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(24.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.ErrorOutline,
                                contentDescription = null,
                                tint = statusColors.error,
                                modifier = Modifier.size(34.dp),
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            Text(
                                text = errorMessage,
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurface,
                                textAlign = TextAlign.Center,
                            )
                        }
                    }

                    preview?.kind == "image" -> {
                        ZoomableImagePreview(
                            imageBytes = imageBytes,
                            mimeType = preview.mimeType,
                            name = preview.name,
                        )
                    }

                    preview?.kind == "text" -> {
                        CodeFilePreviewBody(
                            content = preview.content,
                            startLine = preview.startLine,
                            endLine = preview.endLine,
                            isDark = isDark,
                        )
                    }

                    preview != null -> {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center,
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(24.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Description,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(34.dp),
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            Text(
                                text = preview.message ?: "This file format cannot be previewed directly on mobile.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                textAlign = TextAlign.Center,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ZoomableImagePreview(
    imageBytes: ByteArray?,
    mimeType: String?,
    name: String,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val bitmap = remember(imageBytes) {
        if (imageBytes == null || imageBytes.isEmpty()) null
        else runCatching { BitmapFactory.decodeByteArray(imageBytes, 0, imageBytes.size)?.asImageBitmap() }.getOrNull()
    }
    var scale by remember(imageBytes) { mutableFloatStateOf(1f) }
    var offset by remember(imageBytes) { mutableStateOf(Offset.Zero) }

    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF0A0B0D))
            .pointerInput(imageBytes) {
                detectTapGestures(
                    onDoubleTap = {
                        if (scale > 1.1f) {
                            scale = 1f
                            offset = Offset.Zero
                        } else {
                            scale = 2.5f
                        }
                    },
                )
            }
            .pointerInput(imageBytes) {
                detectTransformGestures { _, pan, zoom, _ ->
                    val nextScale = (scale * zoom).coerceIn(1f, 5f)
                    scale = nextScale
                    offset = if (nextScale <= 1.01f) {
                        Offset.Zero
                    } else {
                        Offset(offset.x + pan.x, offset.y + pan.y)
                    }
                }
            },
    ) {
        if (bitmap != null) {
            Image(
                bitmap = bitmap,
                contentDescription = name,
                contentScale = ContentScale.Fit,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(12.dp)
                    .graphicsLayer(
                        scaleX = scale,
                        scaleY = scale,
                        translationX = offset.x,
                        translationY = offset.y,
                    ),
            )
            Surface(
                color = Color(0xAA111318),
                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.14f)),
                shape = RoundedCornerShape(999.dp),
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 18.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.ZoomOutMap,
                        contentDescription = null,
                        tint = Color.White.copy(alpha = 0.8f),
                        modifier = Modifier.size(14.dp),
                    )
                    Text(
                        text = "${bitmap.width}×${bitmap.height} · Pinch or double-tap to zoom",
                        style = MaterialTheme.typography.labelSmall,
                        color = Color.White.copy(alpha = 0.85f),
                    )
                }
            }
        } else {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.padding(24.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Image,
                    contentDescription = null,
                    tint = statusColors.neutral,
                    modifier = Modifier.size(36.dp),
                )
                Spacer(modifier = Modifier.height(10.dp))
                Text(
                    text = if (mimeType == "image/svg+xml") {
                        "SVG vector image ($name). Open in PWA browser to inspect SVG."
                    } else {
                        "Unable to decode image preview ($name)."
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    color = Color.White.copy(alpha = 0.78f),
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}

@Composable
private fun CodeFilePreviewBody(
    content: String,
    startLine: Int?,
    endLine: Int?,
    isDark: Boolean,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val lines = remember(content) { content.replace("\r\n", "\n").split('\n') }
    val listState = rememberLazyListState()
    val hScroll = rememberScrollState()
    val highlightStart = startLine ?: -1
    val highlightEnd = endLine ?: highlightStart

    LaunchedEffect(highlightStart, lines.size) {
        if (highlightStart in 1..lines.size) {
            listState.scrollToItem((highlightStart - 4).coerceAtLeast(0))
        }
    }

    val gutterColor = if (isDark) Color(0xFF6B7280) else Color(0xFF9CA3AF)
    val textColor = if (isDark) Color(0xFFE5E7EB) else Color(0xFF1F2937)
    val hlBg = statusColors.runningContainer.copy(alpha = if (isDark) 0.45f else 0.65f)

    LazyColumn(
        state = listState,
        contentPadding = PaddingValues(vertical = 10.dp),
        modifier = Modifier
            .fillMaxSize()
            .background(statusColors.codeBackground),
    ) {
        itemsIndexed(lines) { index, line ->
            val lineNum = index + 1
            val isHighlighted = highlightStart > 0 && lineNum in highlightStart..highlightEnd
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(if (isHighlighted) hlBg else Color.Transparent)
                    .padding(horizontal = 10.dp, vertical = 1.5.dp),
            ) {
                Text(
                    text = lineNum.toString(),
                    style = MaterialTheme.typography.bodySmall.copy(
                        fontFamily = FontFamily.Monospace,
                        fontSize = 11.5.sp,
                        lineHeight = 18.sp,
                    ),
                    color = if (isHighlighted) statusColors.running else gutterColor,
                    textAlign = TextAlign.End,
                    modifier = Modifier
                        .widthIn(min = 34.dp)
                        .padding(end = 12.dp),
                )
                Text(
                    text = line,
                    style = MaterialTheme.typography.bodySmall.copy(
                        fontFamily = FontFamily.Monospace,
                        fontSize = 12.5.sp,
                        lineHeight = 18.sp,
                    ),
                    color = textColor,
                    softWrap = false,
                    modifier = Modifier.horizontalScroll(hScroll),
                )
            }
        }
    }
}

@Composable
private fun PreviewMetaBadge(
    text: String,
    container: Color,
    contentColor: Color,
) {
    Surface(
        shape = RoundedCornerShape(999.dp),
        color = container,
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
            color = contentColor,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
        )
    }
}

private fun formatByteSize(bytes: Long): String = when {
    bytes >= 1024 * 1024 -> String.format("%.1f MB", bytes / (1024.0 * 1024.0))
    bytes >= 1024 -> String.format("%.1f KB", bytes / 1024.0)
    else -> "$bytes B"
}
