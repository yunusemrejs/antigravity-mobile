package io.github.yunusemrejs.antigravitymobile.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.GppMaybe
import androidx.compose.material.icons.rounded.HelpOutline
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.yunusemrejs.antigravitymobile.data.AlertItem
import io.github.yunusemrejs.antigravitymobile.ui.theme.LocalAntigravityStatusColors
import kotlinx.coroutines.delay
import java.time.Instant

/**
 * Floating interactive action banner displayed above any active surface when Antigravity
 * requests remote command approval (`PreToolUse`) or poses a question (`ask_question` / end-of-turn).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ActionPromptBanner(
    alert: AlertItem,
    pendingCount: Int,
    isResponding: Boolean,
    onApprove: () -> Unit,
    onDeny: () -> Unit,
    onAnswer: (String) -> Unit,
    onDismiss: () -> Unit,
    onOpenSession: ((String) -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val statusColors = LocalAntigravityStatusColors.current
    val isApproval = alert.kind.equals("approval", ignoreCase = true)
    val accentColor = if (isApproval) statusColors.waiting else statusColors.running
    val badgeContainer = if (isApproval) statusColors.waitingContainer else statusColors.runningContainer

    var customReply by rememberSaveable(alert.id) { mutableStateOf("") }
    var showReplyInput by rememberSaveable(alert.id) { mutableStateOf(!isApproval) }
    var secondsLeft by remember(alert.id, alert.expiresAt) { mutableLongStateOf(-1L) }

    LaunchedEffect(alert.id, alert.expiresAt) {
        val expStr = alert.expiresAt
        if (expStr.isNullOrBlank()) {
            secondsLeft = -1L
            return@LaunchedEffect
        }
        val expMs = runCatching { Instant.parse(expStr).toEpochMilli() }.getOrNull()
        if (expMs == null) {
            secondsLeft = -1L
            return@LaunchedEffect
        }
        while (true) {
            val remaining = ((expMs - System.currentTimeMillis()) / 1000L).coerceAtLeast(0L)
            secondsLeft = remaining
            if (remaining <= 0L) break
            delay(1000L)
        }
    }

    fun submitCustomReply() {
        val text = customReply.trim()
        if (text.isNotEmpty() && !isResponding) {
            onAnswer(text)
            customReply = ""
        }
    }

    Surface(
        shape = RoundedCornerShape(18.dp),
        color = statusColors.surfaceElevated,
        border = BorderStroke(1.2.dp, accentColor.copy(alpha = 0.55f)),
        shadowElevation = 10.dp,
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 12.dp),
        ) {
            // Top metadata row: badge + project + countdown + dismiss
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = badgeContainer,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(6.dp)
                                .clip(CircleShape)
                                .background(accentColor),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Icon(
                            imageVector = if (isApproval) Icons.Rounded.GppMaybe else Icons.Rounded.HelpOutline,
                            contentDescription = null,
                            tint = accentColor,
                            modifier = Modifier.size(13.dp),
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = if (isApproval) "APPROVAL REQUIRED" else "MODEL QUESTION",
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontSize = 10.sp,
                                letterSpacing = 0.6.sp,
                            ),
                            fontWeight = FontWeight.Bold,
                            color = accentColor,
                        )
                    }
                }

                if (pendingCount > 1) {
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = "+${pendingCount - 1}",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }

                Spacer(modifier = Modifier.weight(1f))

                if (secondsLeft >= 0L) {
                    Text(
                        text = if (secondsLeft > 0L) "${secondsLeft}s" else "Timed out",
                        style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace),
                        fontWeight = FontWeight.SemiBold,
                        color = if (secondsLeft <= 10L) statusColors.error else accentColor,
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                }

                if (!alert.conversationId.isNullOrBlank() && onOpenSession != null) {
                    IconButton(
                        onClick = { onOpenSession(alert.conversationId) },
                        modifier = Modifier.size(30.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.OpenInNew,
                            contentDescription = "Open chat",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(16.dp),
                        )
                    }
                }

                IconButton(
                    onClick = onDismiss,
                    enabled = !isResponding,
                    modifier = Modifier.size(30.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = "Dismiss prompt",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(17.dp),
                    )
                }
            }

            // Project + Title + Body
            if (!alert.projectName.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = alert.projectName,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Spacer(modifier = Modifier.height(3.dp))
            Text(
                text = alert.title.ifBlank { if (isApproval) "Command approval" else "Question" },
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )

            if (alert.body.isNotBlank() && alert.body != alert.title) {
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = alert.body,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 4,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            // Terminal Command Preview for run_command approvals
            if (!alert.commandPreview.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(8.dp))
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = statusColors.codeBackground,
                    border = BorderStroke(1.dp, statusColors.borderSubtle),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = "$ ${alert.commandPreview.trim()}",
                        style = MaterialTheme.typography.bodySmall.copy(
                            fontFamily = FontFamily.Monospace,
                            fontSize = 12.sp,
                        ),
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier
                            .horizontalScroll(rememberScrollState())
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                    )
                }
            }

            // Interactive Actions
            Spacer(modifier = Modifier.height(10.dp))

            if (isApproval) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Button(
                        onClick = onApprove,
                        enabled = !isResponding,
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = statusColors.running,
                            contentColor = Color.White,
                        ),
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        if (isResponding) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(14.dp),
                                strokeWidth = 2.dp,
                                color = Color.White,
                            )
                        } else {
                            Icon(
                                imageVector = Icons.Rounded.Check,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp),
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                                text = "Approve",
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }

                    OutlinedButton(
                        onClick = onDeny,
                        enabled = !isResponding,
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, statusColors.error.copy(alpha = 0.65f)),
                        colors = ButtonDefaults.outlinedButtonColors(
                            contentColor = statusColors.error,
                        ),
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Close,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Deny",
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            } else {
                // Clickable ask_question options
                if (alert.options.isNotEmpty()) {
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        alert.options.take(6).forEach { option ->
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = statusColors.composerPill,
                                border = BorderStroke(1.dp, statusColors.borderSubtle),
                                onClick = { if (!isResponding) onAnswer(option) },
                                enabled = !isResponding,
                            ) {
                                Text(
                                    text = option,
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.Medium,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.padding(horizontal = 11.dp, vertical = 7.dp),
                                )
                            }
                        }
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                }

                // Inline direct-reply text field
                if (showReplyInput) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        OutlinedTextField(
                            value = customReply,
                            onValueChange = { customReply = it },
                            enabled = !isResponding,
                            placeholder = {
                                Text(
                                    text = "Type your answer…",
                                    style = MaterialTheme.typography.bodySmall,
                                )
                            },
                            singleLine = true,
                            shape = RoundedCornerShape(12.dp),
                            textStyle = MaterialTheme.typography.bodySmall,
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                            keyboardActions = KeyboardActions(onSend = { submitCustomReply() }),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = accentColor,
                                unfocusedBorderColor = statusColors.borderSubtle,
                                focusedContainerColor = statusColors.composerPill,
                                unfocusedContainerColor = statusColors.composerPill,
                            ),
                            modifier = Modifier.weight(1f),
                        )

                        Surface(
                            shape = CircleShape,
                            color = if (customReply.isNotBlank() && !isResponding) {
                                statusColors.running
                            } else {
                                statusColors.composerPill
                            },
                            onClick = ::submitCustomReply,
                            enabled = customReply.isNotBlank() && !isResponding,
                            modifier = Modifier.size(40.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                if (isResponding) {
                                    CircularProgressIndicator(
                                        modifier = Modifier.size(16.dp),
                                        strokeWidth = 2.dp,
                                        color = Color.White,
                                    )
                                } else {
                                    Icon(
                                        imageVector = Icons.AutoMirrored.Rounded.Send,
                                        contentDescription = "Send answer",
                                        tint = if (customReply.isNotBlank()) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
