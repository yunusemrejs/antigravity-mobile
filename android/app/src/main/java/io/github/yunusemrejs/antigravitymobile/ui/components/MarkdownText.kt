package io.github.yunusemrejs.antigravitymobile.ui.components

import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.yunusemrejs.antigravitymobile.ui.theme.LocalAntigravityStatusColors
import kotlinx.coroutines.delay

private sealed interface MarkdownBlock {
    data class Heading(val level: Int, val text: String) : MarkdownBlock
    data class Paragraph(val text: String) : MarkdownBlock
    data class BlockQuote(val text: String) : MarkdownBlock
    data class BulletItem(val marker: String, val text: String) : MarkdownBlock
    data class CodeBlock(val language: String?, val code: String) : MarkdownBlock
}

/**
 * Editorial Compose Markdown renderer for ChatGPT-style Session Chat and Swarm Board messages.
 * Renders headings, fenced code blocks with language header strip + working Copy button
 * (`LocalClipboardManager`), blockquotes, bullet/numbered lists, **bold**, *italic*,
 * `inline code`, and optional `@mentions`.
 */
@Composable
fun MarkdownText(
    markdown: String,
    modifier: Modifier = Modifier,
    textColor: Color = MaterialTheme.colorScheme.onSurface,
    textStyle: TextStyle = MaterialTheme.typography.bodyLarge,
    highlightMentions: Boolean = false,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val inlineCodeBg = MaterialTheme.colorScheme.surfaceContainerHigh
    val mentionColor = statusColors.running
    val blocks = remember(markdown) { parseMarkdownBlocks(markdown) }

    Column(
        verticalArrangement = Arrangement.spacedBy(8.dp),
        modifier = modifier,
    ) {
        for (block in blocks) {
            when (block) {
                is MarkdownBlock.Heading -> {
                    val headingStyle = when (block.level) {
                        1 -> MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.SemiBold)
                        2 -> MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold)
                        else -> MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold)
                    }
                    Text(
                        text = buildInlineAnnotatedString(
                            raw = block.text,
                            inlineCodeBg = inlineCodeBg,
                            mentionColor = mentionColor,
                            highlightMentions = highlightMentions,
                        ),
                        style = headingStyle,
                        color = textColor,
                        modifier = Modifier.padding(top = 4.dp),
                    )
                }

                is MarkdownBlock.BlockQuote -> {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(IntrinsicSize.Min)
                            .padding(vertical = 2.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .width(3.dp)
                                .fillMaxHeight()
                                .clip(RoundedCornerShape(2.dp))
                                .background(MaterialTheme.colorScheme.outline),
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Text(
                            text = buildInlineAnnotatedString(
                                raw = block.text,
                                inlineCodeBg = inlineCodeBg,
                                mentionColor = mentionColor,
                                highlightMentions = highlightMentions,
                            ),
                            style = textStyle,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }

                is MarkdownBlock.BulletItem -> {
                    Row(modifier = Modifier.fillMaxWidth()) {
                        Text(
                            text = block.marker,
                            style = textStyle,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(start = 2.dp),
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = buildInlineAnnotatedString(
                                raw = block.text,
                                inlineCodeBg = inlineCodeBg,
                                mentionColor = mentionColor,
                                highlightMentions = highlightMentions,
                            ),
                            style = textStyle,
                            color = textColor,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }

                is MarkdownBlock.Paragraph -> {
                    Text(
                        text = buildInlineAnnotatedString(
                            raw = block.text,
                            inlineCodeBg = inlineCodeBg,
                            mentionColor = mentionColor,
                            highlightMentions = highlightMentions,
                        ),
                        style = textStyle,
                        color = textColor,
                    )
                }

                is MarkdownBlock.CodeBlock -> {
                    ChatGptCodeBlockCard(
                        language = block.language,
                        code = block.code,
                    )
                }
            }
        }
    }
}

@Composable
private fun ChatGptCodeBlockCard(
    language: String?,
    code: String,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val clipboardManager = LocalClipboardManager.current
    var copied by remember(code) { mutableStateOf(false) }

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
            // Header strip: language label + Copy button
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(statusColors.codeHeader)
                    .padding(horizontal = 12.dp, vertical = 7.dp),
            ) {
                Text(
                    text = language?.lowercase().orEmpty().ifBlank { "code" },
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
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

            // Horizontally scrollable monospace code body
            Text(
                text = code,
                style = MaterialTheme.typography.labelSmall.copy(
                    fontFamily = FontFamily.Monospace,
                    fontSize = 12.5.sp,
                    lineHeight = 18.sp,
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

private val ORDERED_LIST_REGEX = Regex("^(\\d+\\.)\\s+(.*)$")
private val HEADING_REGEX = Regex("^(#{1,4})\\s+(.*)$")

private fun parseMarkdownBlocks(raw: String): List<MarkdownBlock> {
    val lines = raw.replace("\r\n", "\n").split('\n')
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

        if (trimmed.startsWith("> ")) {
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
            blocks.add(MarkdownBlock.BulletItem("•", trimmed.substring(2).trim()))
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
    "`([^`]+)`|\\*\\*([^*]+)\\*\\*|__([^_]+)__|(?<!\\*)\\*([^*\\n]+)\\*(?!\\*)|(@[a-zA-Z0-9_-]+)"
)

private fun buildInlineAnnotatedString(
    raw: String,
    inlineCodeBg: Color,
    mentionColor: Color,
    highlightMentions: Boolean,
): AnnotatedString = buildAnnotatedString {
    var cursor = 0
    for (match in INLINE_TOKEN_REGEX.findAll(raw)) {
        if (match.range.first > cursor) {
            append(raw.substring(cursor, match.range.first))
        }
        val codeGroup = match.groups[1]?.value
        val boldStars = match.groups[2]?.value
        val boldUnders = match.groups[3]?.value
        val italicGroup = match.groups[4]?.value
        val mentionGroup = match.groups[5]?.value

        when {
            codeGroup != null -> {
                withStyle(
                    SpanStyle(
                        fontFamily = FontFamily.Monospace,
                        background = inlineCodeBg,
                        fontSize = 13.sp,
                    )
                ) {
                    append(" $codeGroup ")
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
                withStyle(SpanStyle(color = mentionColor, fontWeight = FontWeight.SemiBold)) {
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
