package io.github.yunusemrejs.antigravitymobile.service

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.RemoteInput
import io.github.yunusemrejs.antigravitymobile.data.AlertRespondRequest
import io.github.yunusemrejs.antigravitymobile.data.BridgeApiClient
import io.github.yunusemrejs.antigravitymobile.data.SecureTokenStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Handles interactive notification shade actions directly without requiring the user
 * to unlock or open Antigravity Mobile:
 * - 1-tap `Approve` / `Deny` on high-impact `PreToolUse` command approvals
 * - 1-tap `ask_question` quick-option selection
 * - Android inline Direct Reply (`RemoteInput`) for questions or post-turn follow-ups
 */
class NotificationActionReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        val alertId = intent.getStringExtra(EXTRA_ALERT_ID).orEmpty().trim()
        if (alertId.isEmpty()) return

        val conversationId = intent.getStringExtra(EXTRA_CONVERSATION_ID)
        val alertTitle = intent.getStringExtra(EXTRA_ALERT_TITLE).orEmpty().ifBlank { "Antigravity" }

        val request = when (action) {
            ACTION_APPROVE -> AlertRespondRequest(decision = "allow")
            ACTION_DENY -> AlertRespondRequest(decision = "deny")
            ACTION_SELECT_OPTION -> {
                val chosen = intent.getStringExtra(EXTRA_OPTION_TEXT).orEmpty().trim()
                if (chosen.isEmpty()) return
                AlertRespondRequest(decision = "answer", answer = chosen)
            }
            ACTION_INLINE_REPLY -> {
                val replyText = RemoteInput.getResultsFromIntent(intent)
                    ?.getCharSequence(KEY_TEXT_REPLY)
                    ?.toString()
                    ?.trim()
                    .orEmpty()
                if (replyText.isEmpty()) return
                AlertRespondRequest(decision = "answer", answer = replyText)
            }
            else -> return
        }

        val appContext = context.applicationContext
        val pendingResult = goAsync()
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            try {
                val creds = SecureTokenStore(appContext).load()
                if (creds == null) {
                    AntigravityMonitorService.postResolutionFeedback(
                        context = appContext,
                        alertId = alertId,
                        title = "Not paired",
                        summary = "Open Antigravity Mobile to pair with your bridge first.",
                        conversationId = conversationId,
                    )
                    return@launch
                }

                val api = BridgeApiClient()
                val res = api.respondToAlert(creds, alertId, request)
                res.onSuccess { body ->
                    val summary = when {
                        body.deliveryMode == "hook_direct" && body.decision == "deny" ->
                            "Denied remotely — Antigravity blocked the command."
                        body.deliveryMode == "hook_direct" ->
                            "Approved remotely — Antigravity resumed execution."
                        body.deliveryMode == "continuation_conversation" ->
                            "Sent: ${request.answer?.take(80) ?: body.decision ?: "OK"}"
                        body.deliveryMode == "queued_outbox" ->
                            "Queued locally: ${request.answer?.take(80) ?: "Response saved"}"
                        else -> body.note ?: "Response delivered."
                    }
                    val title = when (action) {
                        ACTION_APPROVE -> "✓ Approved · $alertTitle"
                        ACTION_DENY -> "✕ Denied · $alertTitle"
                        else -> "✓ Sent · $alertTitle"
                    }
                    AntigravityMonitorService.postResolutionFeedback(
                        context = appContext,
                        alertId = alertId,
                        title = title,
                        summary = summary,
                        conversationId = body.conversationId ?: conversationId,
                    )
                }.onFailure { err ->
                    AntigravityMonitorService.postResolutionFeedback(
                        context = appContext,
                        alertId = alertId,
                        title = "Delivery failed",
                        summary = err.message ?: "Could not reach your Antigravity bridge.",
                        conversationId = conversationId,
                    )
                }
            } finally {
                pendingResult.finish()
            }
        }
    }

    companion object {
        const val ACTION_APPROVE = "io.github.yunusemrejs.antigravitymobile.action.ALERT_APPROVE"
        const val ACTION_DENY = "io.github.yunusemrejs.antigravitymobile.action.ALERT_DENY"
        const val ACTION_SELECT_OPTION = "io.github.yunusemrejs.antigravitymobile.action.ALERT_OPTION"
        const val ACTION_INLINE_REPLY = "io.github.yunusemrejs.antigravitymobile.action.ALERT_REPLY"

        const val EXTRA_ALERT_ID = "alert_id"
        const val EXTRA_CONVERSATION_ID = "conversation_id"
        const val EXTRA_OPTION_TEXT = "option_text"
        const val EXTRA_ALERT_TITLE = "alert_title"

        const val KEY_TEXT_REPLY = "agm_inline_reply_text"
    }
}
