package io.github.yunusemrejs.antigravitymobile.service

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.RemoteInput
import androidx.core.content.ContextCompat
import io.github.yunusemrejs.antigravitymobile.MainActivity
import io.github.yunusemrejs.antigravitymobile.R
import io.github.yunusemrejs.antigravitymobile.data.AlertItem

/**
 * Foreground & interactive notification helper for Antigravity Mobile.
 *
 * Manages three dedicated Android notification channels:
 * 1. `agm_action_required` — Heads-up double-pulse vibration for model questions & command approvals
 *    with 1-tap Approve/Deny/Option actions and Android inline Direct Reply (`RemoteInput`).
 * 2. `agm_alerts` — High-priority notifications for session completions, errors, and swarm alerts
 *    with inline quick follow-up reply.
 * 3. `agm_monitor` — Silent ongoing foreground channel while monitoring the live SSE bridge.
 */
class AntigravityMonitorService : Service() {

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ensureChannels(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_POST_ALERT -> {
                val title = intent.getStringExtra(EXTRA_TITLE).orEmpty().ifBlank { "Antigravity Alert" }
                val body = intent.getStringExtra(EXTRA_BODY).orEmpty()
                val severity = intent.getStringExtra(EXTRA_SEVERITY).orEmpty().ifBlank { "info" }
                val conversationId = intent.getStringExtra(EXTRA_CONVERSATION_ID)
                postAlertNotification(this, title, body, severity, conversationId)
                return START_NOT_STICKY
            }
            else -> {
                val hostName = intent?.getStringExtra(EXTRA_HOST_NAME).orEmpty().ifBlank { "Antigravity Host" }
                val statusText = intent?.getStringExtra(EXTRA_STATUS_TEXT).orEmpty()
                    .ifBlank { "Live SSE stream connected to $hostName" }
                val notification = buildOngoingNotification(this, hostName, statusText)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(
                        ONGOING_NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC,
                    )
                } else {
                    startForeground(ONGOING_NOTIFICATION_ID, notification)
                }
                return START_STICKY
            }
        }
    }

    companion object {
        const val CHANNEL_ACTION_REQUIRED = "agm_action_required"
        const val CHANNEL_ALERTS = "agm_alerts"
        const val CHANNEL_MONITOR = "agm_monitor"

        const val ACTION_START = "io.github.yunusemrejs.antigravitymobile.action.START_MONITOR"
        const val ACTION_STOP = "io.github.yunusemrejs.antigravitymobile.action.STOP_MONITOR"
        const val ACTION_POST_ALERT = "io.github.yunusemrejs.antigravitymobile.action.POST_ALERT"

        const val EXTRA_HOST_NAME = "host_name"
        const val EXTRA_STATUS_TEXT = "status_text"
        const val EXTRA_TITLE = "alert_title"
        const val EXTRA_BODY = "alert_body"
        const val EXTRA_SEVERITY = "alert_severity"
        const val EXTRA_CONVERSATION_ID = "conversation_id"
        const val EXTRA_ALERT_ID = "alert_id"

        private const val ONGOING_NOTIFICATION_ID = 18765
        private const val COLOR_EMERALD = 0xFF10A37F.toInt()
        private const val COLOR_AMBER = 0xFFF59E0B.toInt()
        private const val COLOR_ROSE = 0xFFEF4444.toInt()

        fun notificationIdFor(alertId: String): Int {
            val seed = alertId.ifBlank { "agm_alert" }
            return ((seed.hashCode() and 0x7FFFFFFF) % 100000) + 2000
        }

        fun ensureChannels(context: Context) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

            val actionChannel = NotificationChannel(
                CHANNEL_ACTION_REQUIRED,
                context.getString(R.string.notification_channel_action_name),
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = context.getString(R.string.notification_channel_action_desc)
                enableVibration(true)
                vibrationPattern = longArrayOf(0L, 180L, 90L, 220L)
                enableLights(true)
                lightColor = COLOR_AMBER
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }

            val alertsChannel = NotificationChannel(
                CHANNEL_ALERTS,
                context.getString(R.string.notification_channel_alerts_name),
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = context.getString(R.string.notification_channel_alerts_desc)
                enableVibration(true)
                vibrationPattern = longArrayOf(0L, 140L)
                enableLights(true)
                lightColor = COLOR_EMERALD
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }

            val monitorChannel = NotificationChannel(
                CHANNEL_MONITOR,
                context.getString(R.string.notification_channel_monitor_name),
                NotificationManager.IMPORTANCE_LOW,
            ).apply {
                description = context.getString(R.string.notification_channel_monitor_desc)
                setShowBadge(false)
            }

            manager.createNotificationChannel(actionChannel)
            manager.createNotificationChannel(alertsChannel)
            manager.createNotificationChannel(monitorChannel)
        }

        fun hasNotificationPermission(context: Context): Boolean {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true
            return ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS,
            ) == PackageManager.PERMISSION_GRANTED
        }

        fun startMonitor(context: Context, hostName: String, statusText: String? = null) {
            ensureChannels(context)
            val intent = Intent(context, AntigravityMonitorService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_HOST_NAME, hostName)
                if (!statusText.isNullOrBlank()) {
                    putExtra(EXTRA_STATUS_TEXT, statusText)
                }
            }
            ContextCompat.startForegroundService(context, intent)
        }

        fun stopMonitor(context: Context) {
            val intent = Intent(context, AntigravityMonitorService::class.java).apply {
                action = ACTION_STOP
            }
            context.startService(intent)
        }

        fun cancelAlertNotification(context: Context, alertId: String) {
            if (alertId.isBlank()) return
            runCatching {
                NotificationManagerCompat.from(context).cancel(notificationIdFor(alertId))
            }
        }

        fun postResolutionFeedback(
            context: Context,
            alertId: String,
            title: String,
            summary: String,
            conversationId: String? = null,
        ) {
            ensureChannels(context)
            if (!hasNotificationPermission(context)) return
            val notifId = notificationIdFor(alertId)
            val openIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                if (!conversationId.isNullOrBlank()) {
                    putExtra(EXTRA_CONVERSATION_ID, conversationId)
                }
            }
            val openPendingIntent = PendingIntent.getActivity(
                context,
                notifId,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val notification = NotificationCompat.Builder(context, CHANNEL_ALERTS)
                .setSmallIcon(R.drawable.ic_notification)
                .setSubText("Antigravity Mobile")
                .setContentTitle(title)
                .setContentText(summary)
                .setColor(COLOR_EMERALD)
                .setSilent(true)
                .setAutoCancel(true)
                .setTimeoutAfter(4000L)
                .setContentIntent(openPendingIntent)
                .build()

            runCatching {
                NotificationManagerCompat.from(context).notify(notifId, notification)
            }
        }

        fun postAlertNotification(
            context: Context,
            title: String,
            body: String,
            severity: String = "info",
            conversationId: String? = null,
        ) {
            postAlertNotification(
                context = context,
                alert = AlertItem(
                    id = conversationId ?: title,
                    title = title,
                    body = body,
                    severity = severity,
                    conversationId = conversationId,
                ),
            )
        }

        fun postAlertNotification(
            context: Context,
            alert: AlertItem,
        ) {
            ensureChannels(context)
            if (!hasNotificationPermission(context)) return

            val alertId = alert.id.ifBlank { alert.conversationId ?: alert.title }
            val notifId = notificationIdFor(alertId)
            val kind = alert.kind.lowercase()
            val severity = alert.severity.lowercase()
            val isActionNeeded = alert.isPendingAction && (kind == "approval" || kind == "question")

            val channelId = if (isActionNeeded) CHANNEL_ACTION_REQUIRED else CHANNEL_ALERTS
            val accentColor = when {
                kind == "approval" || kind == "question" -> COLOR_AMBER
                kind == "error" || severity == "error" || severity == "critical" -> COLOR_ROSE
                else -> COLOR_EMERALD
            }

            val openIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(EXTRA_ALERT_ID, alertId)
                if (!alert.conversationId.isNullOrBlank()) {
                    putExtra(EXTRA_CONVERSATION_ID, alert.conversationId)
                }
            }
            val immutableFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            val mutableReplyFlags = PendingIntent.FLAG_UPDATE_CURRENT or
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0

            val openPendingIntent = PendingIntent.getActivity(
                context,
                notifId,
                openIntent,
                immutableFlags,
            )

            val expandedText = buildString {
                if (alert.body.isNotBlank()) append(alert.body.trim())
                if (!alert.commandPreview.isNullOrBlank()) {
                    if (isNotEmpty()) append("\n\n")
                    append("$ ")
                    append(alert.commandPreview.trim())
                }
                if (alert.options.isNotEmpty()) {
                    if (isNotEmpty()) append("\n\n")
                    append("Options: ")
                    append(alert.options.take(4).joinToString(" · "))
                }
            }.ifBlank { alert.title }

            val subText = alert.projectName?.takeIf { it.isNotBlank() } ?: "Antigravity Mobile"
            val builder = NotificationCompat.Builder(context, channelId)
                .setSmallIcon(R.drawable.ic_notification)
                .setSubText(subText)
                .setContentTitle(alert.title.ifBlank { "Antigravity Mobile" })
                .setContentText(alert.body.ifBlank { expandedText })
                .setStyle(
                    NotificationCompat.BigTextStyle()
                        .bigText(expandedText)
                        .setSummaryText(
                            when (kind) {
                                "approval" -> "Approval required"
                                "question" -> "Waiting for your answer"
                                "completed" -> "Session finished"
                                "error" -> "Needs attention"
                                else -> subText
                            },
                        ),
                )
                .setColor(accentColor)
                .setPriority(
                    if (isActionNeeded || kind == "error" || severity == "error" || severity == "critical") {
                        NotificationCompat.PRIORITY_HIGH
                    } else {
                        NotificationCompat.PRIORITY_DEFAULT
                    },
                )
                .setCategory(
                    if (isActionNeeded) NotificationCompat.CATEGORY_MESSAGE else NotificationCompat.CATEGORY_STATUS,
                )
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setContentIntent(openPendingIntent)

            fun buildReceiverIntent(action: String, optionText: String? = null): Intent =
                Intent(context, NotificationActionReceiver::class.java).apply {
                    this.action = action
                    putExtra(NotificationActionReceiver.EXTRA_ALERT_ID, alertId)
                    putExtra(NotificationActionReceiver.EXTRA_ALERT_TITLE, alert.title)
                    if (!alert.conversationId.isNullOrBlank()) {
                        putExtra(NotificationActionReceiver.EXTRA_CONVERSATION_ID, alert.conversationId)
                    }
                    if (!optionText.isNullOrBlank()) {
                        putExtra(NotificationActionReceiver.EXTRA_OPTION_TEXT, optionText)
                    }
                }

            fun buildDirectReplyAction(label: String, hint: String, slot: Int): NotificationCompat.Action {
                val remoteInput = RemoteInput.Builder(NotificationActionReceiver.KEY_TEXT_REPLY)
                    .setLabel(hint)
                    .build()
                val replyPi = PendingIntent.getBroadcast(
                    context,
                    notifId * 10 + slot,
                    buildReceiverIntent(NotificationActionReceiver.ACTION_INLINE_REPLY),
                    mutableReplyFlags,
                )
                return NotificationCompat.Action.Builder(0, label, replyPi)
                    .addRemoteInput(remoteInput)
                    .setAllowGeneratedReplies(true)
                    .build()
            }

            if (alert.id.isNotBlank()) {
                when {
                    kind == "approval" && alert.isPendingAction -> {
                        val approvePi = PendingIntent.getBroadcast(
                            context,
                            notifId * 10 + 1,
                            buildReceiverIntent(NotificationActionReceiver.ACTION_APPROVE),
                            immutableFlags,
                        )
                        val denyPi = PendingIntent.getBroadcast(
                            context,
                            notifId * 10 + 2,
                            buildReceiverIntent(NotificationActionReceiver.ACTION_DENY),
                            immutableFlags,
                        )
                        builder.addAction(0, "Approve", approvePi)
                        builder.addAction(0, "Deny", denyPi)
                        builder.addAction(buildDirectReplyAction("Reply", "Add instructions…", 3))
                    }
                    kind == "question" && alert.isPendingAction -> {
                        alert.options.take(2).forEachIndexed { idx, opt ->
                            val cleanOpt = opt.trim()
                            if (cleanOpt.isNotEmpty()) {
                                val shortLabel = if (cleanOpt.length > 22) cleanOpt.take(21) + "…" else cleanOpt
                                val optPi = PendingIntent.getBroadcast(
                                    context,
                                    notifId * 10 + (idx + 1),
                                    buildReceiverIntent(NotificationActionReceiver.ACTION_SELECT_OPTION, cleanOpt),
                                    immutableFlags,
                                )
                                builder.addAction(0, shortLabel, optPi)
                            }
                        }
                        builder.addAction(buildDirectReplyAction("Answer", "Type your answer…", 3))
                    }
                    !alert.conversationId.isNullOrBlank() -> {
                        builder.addAction(buildDirectReplyAction("Reply", "Send follow-up…", 4))
                    }
                }
            }

            runCatching {
                NotificationManagerCompat.from(context).notify(notifId, builder.build())
            }
        }

        private fun buildOngoingNotification(
            context: Context,
            hostName: String,
            statusText: String,
        ): Notification {
            val openIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val pendingIntent = PendingIntent.getActivity(
                context,
                ONGOING_NOTIFICATION_ID,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )

            val stopIntent = Intent(context, AntigravityMonitorService::class.java).apply {
                action = ACTION_STOP
            }
            val stopPendingIntent = PendingIntent.getService(
                context,
                ONGOING_NOTIFICATION_ID + 1,
                stopIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )

            return NotificationCompat.Builder(context, CHANNEL_MONITOR)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle("Antigravity Mobile · $hostName")
                .setContentText(statusText)
                .setOngoing(true)
                .setSilent(true)
                .setContentIntent(pendingIntent)
                .addAction(0, "Disconnect Monitor", stopPendingIntent)
                .build()
        }
    }
}
