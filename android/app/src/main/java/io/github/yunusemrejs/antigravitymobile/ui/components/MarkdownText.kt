package io.github.yunusemrejs.antigravitymobile.ui.components

import android.graphics.BitmapFactory
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.yunusemrejs.antigravitymobile.ui.theme.LocalAntigravityStatusColors
import kotlinx.coroutines.delay

internal sealed interface MarkdownBlock {
    data class Heading(val level: Int, val text: String) : MarkdownBlock
    data class Paragraph(val text: String) : MarkdownBlock
    data class BlockQuote(val text: String) : MarkdownBlock
    data class BulletItem(val marker: String, val text: String, val isOrdered: Boolean = false) : MarkdownBlock
    data class CodeBlock(val language: String?, val code: String) : MarkdownBlock
    data class Table(val headers: List<String>, val rows: List<List<String>>) : MarkdownBlock
    data class ImageBlock(val alt: String, val source: String) : MarkdownBlock
    data object HorizontalRule : MarkdownBlock
}

/**
 * Editorial Compose Markdown renderer for ChatGPT-style Session Chat and Swarm Board messages.
 * Renders headings, syntax-highlighted fenced code blocks with language pill + working Copy button,
 * scrollable GFM tables, accent blockquotes, crisp lists, horizontal rules, inline images, **bold**,
 * *italic*, tinted `inline code`, interactive clickable links (`file://`, `sidecar://`, `conversation://`,
 * `https://`), and optional `@mentions`.
 */
@Composable
fun MarkdownText(
    markdown: String,
    modifier: Modifier = Modifier,
    textColor: Color = MaterialTheme.colorScheme.onSurface,
    textStyle: TextStyle = MaterialTheme.typography.bodyLarge,
    highlightMentions: Boolean = false,
    onLinkClick: ((href: String, label: String) -> Unit)? = null,
    onLoadImageBytes: (suspend (String) -> ByteArray?)? = null,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val isDark = MaterialTheme.colorScheme.surface.luminance() < 0.5f
    val inlineCodeBg = if (isDark) Color(0xFF23252C) else Color(0xFFEEEEF3)
    val inlineCodeFg = if (isDark) Color(0xFF93C5FD) else Color(0xFF0F766E)
    val accentColor = statusColors.running
    val blocks = remember(markdown) { parseMarkdownBlocks(markdown) }

    Column(
        verticalArrangement = Arrangement.spacedBy(9.dp),
        modifier = modifier,
    ) {
        for (block in blocks) {
            when (block) {
                is MarkdownBlock.Heading -> {
                    val headingStyle = when (block.level) {
                        1 -> MaterialTheme.typography.titleLarge.copy(
                            fontWeight = FontWeight.SemiBold,
                            letterSpacing = (-0.3).sp,
                        )
                        2 -> MaterialTheme.typography.titleMedium.copy(
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 16.5.sp,
                        )
                        else -> MaterialTheme.typography.bodyLarge.copy(
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    val headingAnnotated = remember(block.text, inlineCodeBg, inlineCodeFg, accentColor, highlightMentions, onLinkClick) {
                        buildInlineAnnotatedString(
                            raw = block.text,
                            inlineCodeBg = inlineCodeBg,
                            inlineCodeFg = inlineCodeFg,
                            accentColor = accentColor,
                            highlightMentions = highlightMentions,
                            onLinkClick = onLinkClick,
                        )
                    }
                    Column(modifier = Modifier.padding(top = if (block.level <= 2) 6.dp else 3.dp)) {
                        Text(
                            text = headingAnnotated,
                            style = headingStyle,
                            color = textColor,
                        )
                        if (block.level == 1) {
                            Spacer(modifier = Modifier.height(5.dp))
                            HorizontalDivider(color = statusColors.borderSubtle, thickness = 1.dp)
                        }
                    }
                }

                is MarkdownBlock.BlockQuote -> {
                    val quoteAnnotated = remember(block.text, inlineCodeBg, inlineCodeFg, accentColor, highlightMentions, onLinkClick) {
                        buildInlineAnnotatedString(
                            raw = block.text,
                            inlineCodeBg = inlineCodeBg,
                            inlineCodeFg = inlineCodeFg,
                            accentColor = accentColor,
                            highlightMentions = highlightMentions,
                            onLinkClick = onLinkClick,
                        )
                    }
                    Surface(
                        color = statusColors.surfaceElevated,
                        shape = RoundedCornerShape(
                            topStart = 4.dp,
                            bottomStart = 4.dp,
                            topEnd = 10.dp,
                            bottomEnd = 10.dp,
                        ),
                        border = BorderStroke(1.dp, statusColors.borderSubtle),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(IntrinsicSize.Min),
                        ) {
                            Box(
                                modifier = Modifier
                                    .width(3.dp)
                                    .fillMaxHeight()
                                    .background(statusColors.running.copy(alpha = 0.8f)),
                            )
                            Text(
                                text = quoteAnnotated,
                                style = textStyle.copy(fontSize = 14.5.sp, lineHeight = 22.sp),
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.88f),
                                modifier = Modifier
                                    .weight(1f)
                                    .padding(horizontal = 12.dp, vertical = 9.dp),
                            )
                        }
                    }
                }

                is MarkdownBlock.BulletItem -> {
                    val bulletAnnotated = remember(block.text, inlineCodeBg, inlineCodeFg, accentColor, highlightMentions, onLinkClick) {
                        buildInlineAnnotatedString(
                            raw = block.text,
                            inlineCodeBg = inlineCodeBg,
                            inlineCodeFg = inlineCodeFg,
                            accentColor = accentColor,
                            highlightMentions = highlightMentions,
                            onLinkClick = onLinkClick,
                        )
                    }
                    Row(
                        verticalAlignment = Alignment.Top,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        if (block.isOrdered) {
                            Text(
                                text = block.marker,
                                style = textStyle.copy(fontWeight = FontWeight.SemiBold, fontSize = 14.sp),
                                color = statusColors.running,
                                modifier = Modifier
                                    .widthIn(min = 20.dp)
                                    .padding(top = 1.dp),
                            )
                        } else {
                            Box(
                                modifier = Modifier
                                    .padding(top = 9.dp, start = 4.dp, end = 6.dp)
                                    .size(5.5.dp)
                                    .clip(CircleShape)
                                    .background(statusColors.running.copy(alpha = 0.85f)),
                            )
                        }
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = bulletAnnotated,
                            style = textStyle,
                            color = textColor,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }

                is MarkdownBlock.Paragraph -> {
                    val paragraphAnnotated = remember(block.text, inlineCodeBg, inlineCodeFg, accentColor, highlightMentions, onLinkClick) {
                        buildInlineAnnotatedString(
                            raw = block.text,
                            inlineCodeBg = inlineCodeBg,
                            inlineCodeFg = inlineCodeFg,
                            accentColor = accentColor,
                            highlightMentions = highlightMentions,
                            onLinkClick = onLinkClick,
                        )
                    }
                    Text(
                        text = paragraphAnnotated,
                        style = textStyle,
                        color = textColor,
                    )
                }

                is MarkdownBlock.CodeBlock -> {
                    ChatGptCodeBlockCard(
                        language = block.language,
                        code = block.code,
                        isDark = isDark,
                    )
                }

                is MarkdownBlock.Table -> {
                    MarkdownTableCard(
                        headers = block.headers,
                        rows = block.rows,
                        inlineCodeBg = inlineCodeBg,
                        inlineCodeFg = inlineCodeFg,
                        accentColor = accentColor,
                        highlightMentions = highlightMentions,
                        onLinkClick = onLinkClick,
                    )
                }

                is MarkdownBlock.ImageBlock -> {
                    MarkdownInlineImageCard(
                        alt = block.alt,
                        source = block.source,
                        onOpen = { onLinkClick?.invoke(block.source, block.alt.ifBlank { "Image" }) },
                        onLoadImageBytes = onLoadImageBytes,
                    )
                }

                MarkdownBlock.HorizontalRule -> {
                    HorizontalDivider(
                        color = statusColors.borderSubtle,
                        thickness = 1.dp,
                        modifier = Modifier.padding(vertical = 4.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun MarkdownInlineImageCard(
    alt: String,
    source: String,
    onOpen: () -> Unit,
    onLoadImageBytes: (suspend (String) -> ByteArray?)?,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val loadedBytes by produceState<ByteArray?>(initialValue = null, source, onLoadImageBytes) {
        value = if (onLoadImageBytes != null) runCatching { onLoadImageBytes(source) }.getOrNull() else null
    }
    val bitmap = remember(loadedBytes) {
        val bytes = loadedBytes ?: return@remember null
        if (bytes.isEmpty()) null else runCatching { BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap() }.getOrNull()
    }
    val displayName = alt.ifBlank {
        source.substringAfterLast('/').substringBefore('#').ifBlank { "Image preview" }
    }

    Surface(
        onClick = onOpen,
        color = statusColors.surfaceElevated,
        border = BorderStroke(1.dp, statusColors.borderSubtle),
        shape = RoundedCornerShape(14.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            if (bitmap != null) {
                Image(
                    bitmap = bitmap,
                    contentDescription = displayName,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 120.dp, max = 240.dp),
                )
            }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 9.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Image,
                    contentDescription = null,
                    tint = statusColors.running,
                    modifier = Modifier.size(16.dp),
                )
                Text(
                    text = displayName,
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    text = "Open ↗",
                    style = MaterialTheme.typography.labelSmall,
                    color = statusColors.running,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
}

@Composable
private fun MarkdownTableCard(
    headers: List<String>,
    rows: List<List<String>>,
    inlineCodeBg: Color,
    inlineCodeFg: Color,
    accentColor: Color,
    highlightMentions: Boolean,
    onLinkClick: ((href: String, label: String) -> Unit)? = null,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val colCount = maxOf(headers.size, rows.maxOfOrNull { it.size } ?: 0).coerceAtLeast(1)

    Surface(
        color = statusColors.surfaceElevated,
        border = BorderStroke(1.dp, statusColors.borderSubtle),
        shape = RoundedCornerShape(12.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
        ) {
            if (headers.isNotEmpty()) {
                Row(
                    modifier = Modifier
                        .background(statusColors.codeHeader)
                        .padding(horizontal = 4.dp),
                ) {
                    for (colIdx in 0 until colCount) {
                        val cell = headers.getOrElse(colIdx) { "" }
                        Text(
                            text = buildInlineAnnotatedString(
                                raw = cell,
                                inlineCodeBg = inlineCodeBg,
                                inlineCodeFg = inlineCodeFg,
                                accentColor = accentColor,
                                highlightMentions = highlightMentions,
                                onLinkClick = onLinkClick,
                            ),
                            style = MaterialTheme.typography.labelMedium.copy(
                                fontWeight = FontWeight.SemiBold,
                            ),
                            color = MaterialTheme.colorScheme.onSurface,
                            modifier = Modifier
                                .widthIn(min = 104.dp, max = 210.dp)
                                .padding(horizontal = 10.dp, vertical = 9.dp),
                        )
                    }
                }
                HorizontalDivider(color = statusColors.borderSubtle, thickness = 1.dp)
            }

            rows.forEachIndexed { rowIdx, row ->
                val rowBg = if (rowIdx % 2 == 1) {
                    statusColors.codeHeader.copy(alpha = 0.35f)
                } else {
                    Color.Transparent
                }
                Row(
                    modifier = Modifier
                        .background(rowBg)
                        .padding(horizontal = 4.dp),
                ) {
                    for (colIdx in 0 until colCount) {
                        val cell = row.getOrElse(colIdx) { "" }
                        Text(
                            text = buildInlineAnnotatedString(
                                raw = cell,
                                inlineCodeBg = inlineCodeBg,
                                inlineCodeFg = inlineCodeFg,
                                accentColor = accentColor,
                                highlightMentions = highlightMentions,
                                onLinkClick = onLinkClick,
                            ),
                            style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.5.sp),
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.92f),
                            modifier = Modifier
                                .widthIn(min = 104.dp, max = 210.dp)
                                .padding(horizontal = 10.dp, vertical = 8.dp),
                        )
                    }
                }
                if (rowIdx < rows.lastIndex) {
                    HorizontalDivider(color = statusColors.borderSubtle.copy(alpha = 0.65f), thickness = 1.dp)
                }
            }
        }
    }
}

@Composable
private fun ChatGptCodeBlockCard(
    language: String?,
    code: String,
    isDark: Boolean,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val clipboardManager = LocalClipboardManager.current
    var copied by remember(code) { mutableStateOf(false) }
    val highlighted = remember(code, language, isDark) {
        highlightCodeAnnotatedString(code = code, language = language, isDark = isDark)
    }
    val lineCount = remember(code) { if (code.isEmpty()) 0 else code.count { it == '\n' } + 1 }

    LaunchedEffect(copied) {
        if (copied) {
            delay(1800L)
            copied = false
        }
    }

    Surface(
        color = statusColors.codeBackground,
        border = BorderStroke(1.dp, statusColors.borderSubtle),
        shape = RoundedCornerShape(12.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            // Header strip: language badge + line count + Copy button
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(statusColors.codeHeader)
                    .padding(horizontal = 12.dp, vertical = 7.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = language?.lowercase().orEmpty().ifBlank { "code" },
                        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium),
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.85f),
                    )
                    if (lineCount >= 6) {
                        Text(
                            text = "$lineCount lines",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.72f),
                        )
                    }
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .clickable {
                            clipboardManager.setText(AnnotatedString(code))
                            copied = true
                        }
                        .padding(horizontal = 6.dp, vertical = 2.dp),
                ) {
                    Icon(
                        imageVector = if (copied) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                        contentDescription = if (copied) "Copied code" else "Copy code",
                        tint = if (copied) statusColors.running else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(13.dp),
                    )
                    Text(
                        text = if (copied) "Copied" else "Copy",
                        style = MaterialTheme.typography.labelMedium,
                        color = if (copied) statusColors.running else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            // Horizontally scrollable syntax-highlighted monospace code body
            Text(
                text = highlighted,
                style = MaterialTheme.typography.labelSmall.copy(
                    fontFamily = FontFamily.Monospace,
                    fontSize = 12.5.sp,
                    lineHeight = 19.sp,
                ),
                color = MaterialTheme.colorScheme.onSurface,
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 12.dp, vertical = 10.dp),
            )
        }
    }
}

private val CODE_KEYWORDS = setOf(
    "abstract", "and", "as", "async", "await", "bool", "boolean", "break", "case", "catch",
    "class", "companion", "const", "continue", "data", "def", "default", "defer", "delete",
    "do", "elif", "else", "enum", "export", "extends", "false", "final", "finally", "fn",
    "for", "from", "fun", "func", "function", "go", "if", "impl", "implements", "import",
    "in", "init", "int", "interface", "internal", "is", "let", "match", "mut", "new", "nil",
    "none", "not", "null", "object", "open", "or", "override", "package", "pass", "private",
    "protected", "pub", "public", "raise", "readonly", "return", "sealed", "self", "static",
    "string", "struct", "super", "suspend", "switch", "this", "throw", "throws", "trait",
    "true", "try", "type", "typeof", "undefined", "use", "val", "var", "void", "when",
    "where", "while", "with", "yield",
    "SELECT", "FROM", "WHERE", "INSERT", "INTO", "UPDATE", "SET", "DELETE", "CREATE",
    "ALTER", "TABLE", "INDEX", "JOIN", "LEFT", "RIGHT", "INNER", "ON", "GROUP", "ORDER",
    "BY", "LIMIT", "VALUES", "RETURNING",
)

private val CODE_TOKEN_REGEX = Regex(
    """(//[^\n]*|/\*[\s\S]*?\*/|#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(@[A-Za-z_][A-Za-z0-9_]*)|\b(0x[0-9a-fA-F]+|\d+(?:\.\d+)?)\b|\b([A-Za-z_][A-Za-z0-9_]*)\b"""
)

internal fun highlightCodeAnnotatedString(
    code: String,
    language: String?,
    isDark: Boolean,
): AnnotatedString = buildAnnotatedString {
    val lang = language?.trim()?.lowercase().orEmpty()
    val commentColor = if (isDark) Color(0xFF7B8190) else Color(0xFF6B7280)
    val stringColor = if (isDark) Color(0xFF6EE7B7) else Color(0xFF047857)
    val keywordColor = if (isDark) Color(0xFFC084FC) else Color(0xFF7C3AED)
    val numberColor = if (isDark) Color(0xFFFBBF24) else Color(0xFFB45309)
    val typeColor = if (isDark) Color(0xFF7DD3FC) else Color(0xFF0369A1)
    val diffAddColor = if (isDark) Color(0xFF34D399) else Color(0xFF047857)
    val diffDelColor = if (isDark) Color(0xFFF87171) else Color(0xFFDC2626)
    val diffHunkColor = if (isDark) Color(0xFF60A5FA) else Color(0xFF1D4ED8)

    if (lang == "diff" || lang == "patch") {
        val lines = code.split('\n')
        lines.forEachIndexed { idx, line ->
            val style = when {
                line.startsWith("@@") -> SpanStyle(color = diffHunkColor, fontWeight = FontWeight.Medium)
                line.startsWith("+") && !line.startsWith("+++") -> SpanStyle(color = diffAddColor)
                line.startsWith("-") && !line.startsWith("---") -> SpanStyle(color = diffDelColor)
                else -> null
            }
            if (style != null) {
                withStyle(style) { append(line) }
            } else {
                append(line)
            }
            if (idx < lines.lastIndex) append('\n')
        }
        return@buildAnnotatedString
    }

    var cursor = 0
    for (match in CODE_TOKEN_REGEX.findAll(code)) {
        if (match.range.first > cursor) {
            append(code.substring(cursor, match.range.first))
        }
        val comment = match.groups[1]?.value
        val stringLit = match.groups[2]?.value
        val annotation = match.groups[3]?.value
        val number = match.groups[4]?.value
        val ident = match.groups[5]?.value

        when {
            comment != null -> {
                val isShellOrPy = lang in setOf("sh", "bash", "zsh", "shell", "py", "python", "yaml", "yml", "toml", "ruby", "rb")
                if (!comment.startsWith("#") || isShellOrPy) {
                    withStyle(SpanStyle(color = commentColor, fontStyle = FontStyle.Italic)) {
                        append(comment)
                    }
                } else {
                    append(comment)
                }
            }
            stringLit != null -> {
                withStyle(SpanStyle(color = stringColor)) { append(stringLit) }
            }
            annotation != null -> {
                withStyle(SpanStyle(color = typeColor)) { append(annotation) }
            }
            number != null -> {
                withStyle(SpanStyle(color = numberColor)) { append(number) }
            }
            ident != null -> {
                when {
                    CODE_KEYWORDS.contains(ident) -> {
                        withStyle(SpanStyle(color = keywordColor, fontWeight = FontWeight.Medium)) {
                            append(ident)
                        }
                    }
                    ident.length >= 2 && ident[0].isUpperCase() && ident.any { it.isLowerCase() } -> {
                        withStyle(SpanStyle(color = typeColor)) { append(ident) }
                    }
                    else -> append(ident)
                }
            }
            else -> append(match.value)
        }
        cursor = match.range.last + 1
    }
    if (cursor < code.length) {
        append(code.substring(cursor))
    }
}

private val ORDERED_LIST_REGEX = Regex("^(\\d+\\.)\\s+(.*)$")
private val HEADING_REGEX = Regex("^(#{1,4})\\s+(.*)$")
private val HR_REGEX = Regex("^([-*_])(?:\\s*\\1){2,}$")
private val TABLE_SEP_REGEX = Regex("^\\|?\\s*:?-{3,}:?\\s*(\\|\\s*:?-{3,}:?\\s*)*\\|?$")
private val STANDALONE_IMAGE_REGEX = Regex("^!\\[([^\\]]*)]\\(([^)\\s]+)\\)$")
private val MULTILINE_LINK_REGEX = Regex("(!?\\[[^\\]]*?)\\n([^\\]]*]\\([^)\\s]+\\))")

private fun splitTableRow(line: String): List<String> {
    var trimmed = line.trim()
    if (trimmed.startsWith("|")) trimmed = trimmed.substring(1)
    if (trimmed.endsWith("|")) trimmed = trimmed.dropLast(1)
    return trimmed.split('|').map { it.trim() }
}

internal fun parseMarkdownBlocks(raw: String): List<MarkdownBlock> {
    // Collapse line-wrapped markdown links such as `[Open the Swarm\nUI](sidecar://...)`
    val normalizedRaw = MULTILINE_LINK_REGEX.replace(raw.replace("\r\n", "\n")) { m ->
        "${m.groupValues[1].trimEnd()} ${m.groupValues[2].trimStart()}"
    }
    val lines = normalizedRaw.split('\n')
    val blocks = mutableListOf<MarkdownBlock>()
    val paragraphBuffer = mutableListOf<String>()

    fun flushParagraph() {
        if (paragraphBuffer.isNotEmpty()) {
            blocks.add(MarkdownBlock.Paragraph(paragraphBuffer.joinToString("\n")))
            paragraphBuffer.clear()
        }
    }

    var i = 0
    while (i < lines.size) {
        val line = lines[i]
        val trimmed = line.trim()

        // Fenced code block
        if (trimmed.startsWith("```")) {
            flushParagraph()
            val lang = trimmed.removePrefix("```").trim().takeIf { it.isNotEmpty() && it.length <= 24 }
            val codeLines = mutableListOf<String>()
            i += 1
            while (i < lines.size && !lines[i].trim().startsWith("```")) {
                codeLines.add(lines[i])
                i += 1
            }
            blocks.add(MarkdownBlock.CodeBlock(lang, codeLines.joinToString("\n").trimEnd()))
            i += 1
            continue
        }

        if (trimmed.isEmpty()) {
            flushParagraph()
            i += 1
            continue
        }

        val imgMatch = STANDALONE_IMAGE_REGEX.matchEntire(trimmed)
        if (imgMatch != null) {
            flushParagraph()
            blocks.add(
                MarkdownBlock.ImageBlock(
                    alt = imgMatch.groupValues[1].trim(),
                    source = imgMatch.groupValues[2].trim(),
                )
            )
            i += 1
            continue
        }

        if (HR_REGEX.matches(trimmed)) {
            flushParagraph()
            blocks.add(MarkdownBlock.HorizontalRule)
            i += 1
            continue
        }

        // GFM pipe table: header row containing '|' + separator row matching '---'
        if (
            trimmed.contains('|') &&
            i + 1 < lines.size &&
            lines[i + 1].trim().contains('-') &&
            TABLE_SEP_REGEX.matches(lines[i + 1].trim())
        ) {
            flushParagraph()
            val headers = splitTableRow(trimmed)
            val rows = mutableListOf<List<String>>()
            i += 2
            while (i < lines.size && lines[i].trim().isNotEmpty() && lines[i].contains('|')) {
                rows.add(splitTableRow(lines[i]))
                i += 1
            }
            blocks.add(MarkdownBlock.Table(headers = headers, rows = rows))
            continue
        }

        val headingMatch = HEADING_REGEX.matchEntire(trimmed)
        if (headingMatch != null) {
            flushParagraph()
            blocks.add(
                MarkdownBlock.Heading(
                    level = headingMatch.groupValues[1].length,
                    text = headingMatch.groupValues[2].trim(),
                )
            )
            i += 1
            continue
        }

        if (trimmed.startsWith("> ") || trimmed == ">") {
            flushParagraph()
            val quoteLines = mutableListOf<String>()
            while (i < lines.size && lines[i].trim().startsWith(">")) {
                quoteLines.add(lines[i].trim().removePrefix(">").trimStart())
                i += 1
            }
            blocks.add(MarkdownBlock.BlockQuote(quoteLines.joinToString("\n")))
            continue
        }

        if (trimmed.startsWith("- ") || trimmed.startsWith("* ") || trimmed.startsWith("• ")) {
            flushParagraph()
            blocks.add(MarkdownBlock.BulletItem("•", trimmed.substring(2).trim(), isOrdered = false))
            i += 1
            continue
        }

        val orderedMatch = ORDERED_LIST_REGEX.matchEntire(trimmed)
        if (orderedMatch != null) {
            flushParagraph()
            blocks.add(
                MarkdownBlock.BulletItem(
                    marker = orderedMatch.groupValues[1],
                    text = orderedMatch.groupValues[2].trim(),
                    isOrdered = true,
                )
            )
            i += 1
            continue
        }

        paragraphBuffer.add(line)
        i += 1
    }
    flushParagraph()
    return blocks
}

private val INLINE_TOKEN_REGEX = Regex(
    "!?\\[([^\\]]+)]\\(([^)\\s]+)\\)|`([^`]+)`|\\*\\*([^*]+)\\*\\*|__([^_]+)__|(?<!\\*)\\*([^*\\n]+)\\*(?!\\*)|(@[a-zA-Z0-9_-]+)"
)

private fun formatLinkDisplayText(rawLabel: String, href: String): String {
    val cleanLabel = rawLabel.trim().removeSurrounding("`").trim().replace(Regex("\\s+"), " ")
    val lower = href.lowercase()
    return when {
        lower.startsWith("sidecar://") -> "$cleanLabel ↗"
        lower.startsWith("conversation://") -> "$cleanLabel ↗"
        lower.startsWith("file://") || href.startsWith("/") || href.startsWith("~/") -> {
            val hash = href.substringAfter("#", "")
            val lineSuffix = Regex("^L?(\\d+(?:-L?\\d+)?)$", RegexOption.IGNORE_CASE)
                .matchEntire(hash)?.groupValues?.get(1)?.replace("L", "", ignoreCase = true)
            if (lineSuffix != null && !cleanLabel.contains(":$lineSuffix") && !cleanLabel.contains("#L")) {
                "$cleanLabel:$lineSuffix"
            } else {
                cleanLabel
            }
        }
        else -> cleanLabel
    }
}

private fun buildInlineAnnotatedString(
    raw: String,
    inlineCodeBg: Color,
    inlineCodeFg: Color,
    accentColor: Color,
    highlightMentions: Boolean,
    onLinkClick: ((href: String, label: String) -> Unit)? = null,
): AnnotatedString = buildAnnotatedString {
    var cursor = 0
    for (match in INLINE_TOKEN_REGEX.findAll(raw)) {
        if (match.range.first > cursor) {
            append(raw.substring(cursor, match.range.first))
        }
        val linkLabel = match.groups[1]?.value
        val linkHref = match.groups[2]?.value
        val codeGroup = match.groups[3]?.value
        val boldStars = match.groups[4]?.value
        val boldUnders = match.groups[5]?.value
        val italicGroup = match.groups[6]?.value
        val mentionGroup = match.groups[7]?.value

        when {
            codeGroup != null -> {
                withStyle(
                    SpanStyle(
                        fontFamily = FontFamily.Monospace,
                        background = inlineCodeBg,
                        color = inlineCodeFg,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                    )
                ) {
                    append("\u00A0$codeGroup\u00A0")
                }
            }
            linkLabel != null && linkHref != null -> {
                val lowerHref = linkHref.lowercase()
                val isUnsafe = lowerHref.startsWith("javascript:") ||
                    lowerHref.startsWith("vbscript:") ||
                    lowerHref.startsWith("data:")
                if (isUnsafe) {
                    append(linkLabel.trim())
                } else {
                    val isFileLink = lowerHref.startsWith("file://") ||
                        linkHref.startsWith("/") ||
                        linkHref.startsWith("~/")
                    val isSwarmOrConv = lowerHref.startsWith("sidecar://") || lowerHref.startsWith("conversation://")
                    val linkStyle = when {
                        isFileLink -> SpanStyle(
                            fontFamily = FontFamily.Monospace,
                            background = inlineCodeBg,
                            color = inlineCodeFg,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium,
                            textDecoration = TextDecoration.Underline,
                        )
                        isSwarmOrConv -> SpanStyle(
                            background = accentColor.copy(alpha = 0.14f),
                            color = accentColor,
                            fontWeight = FontWeight.SemiBold,
                        )
                        else -> SpanStyle(
                            color = accentColor,
                            fontWeight = FontWeight.Medium,
                            textDecoration = TextDecoration.Underline,
                        )
                    }
                    val displayText = formatLinkDisplayText(linkLabel, linkHref)
                    val paddedDisplay = if (isFileLink || isSwarmOrConv) "\u00A0$displayText\u00A0" else displayText
                    if (onLinkClick != null) {
                        withLink(
                            LinkAnnotation.Clickable(
                                tag = linkHref,
                                styles = TextLinkStyles(style = linkStyle),
                                linkInteractionListener = { onLinkClick(linkHref, linkLabel.trim().removeSurrounding("`")) },
                            )
                        ) {
                            append(paddedDisplay)
                        }
                    } else {
                        withStyle(linkStyle) {
                            append(paddedDisplay)
                        }
                    }
                }
            }
            boldStars != null || boldUnders != null -> {
                withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) {
                    append(boldStars ?: boldUnders.orEmpty())
                }
            }
            italicGroup != null -> {
                withStyle(SpanStyle(fontStyle = FontStyle.Italic)) {
                    append(italicGroup)
                }
            }
            mentionGroup != null && highlightMentions -> {
                withStyle(SpanStyle(color = accentColor, fontWeight = FontWeight.SemiBold)) {
                    append(mentionGroup)
                }
            }
            else -> append(match.value)
        }
        cursor = match.range.last + 1
    }
    if (cursor < raw.length) {
        append(raw.substring(cursor))
    }
}
