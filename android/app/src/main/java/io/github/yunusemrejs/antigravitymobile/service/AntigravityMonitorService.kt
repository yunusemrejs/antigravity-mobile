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
import androidx.core.content.ContextCompat
import io.github.yunusemrejs.antigravitymobile.MainActivity
import io.github.yunusemrejs.antigravitymobile.R

/**
 * Foreground & notification helper for Antigravity Mobile.
 *
 * Manages:
 * 1. High-priority session/swarm alert channel (`agm_alerts`) when tasks finish, error, or ask approval.
 * 2. Silent ongoing monitor channel (`agm_monitor`) for optional background SSE bridge monitoring.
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

        private const val ONGOING_NOTIFICATION_ID = 18765

        fun ensureChannels(context: Context) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

            val alertsChannel = NotificationChannel(
                CHANNEL_ALERTS,
                context.getString(R.string.notification_channel_alerts_name),
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = context.getString(R.string.notification_channel_alerts_desc)
                enableVibration(true)
            }

            val monitorChannel = NotificationChannel(
                CHANNEL_MONITOR,
                context.getString(R.string.notification_channel_monitor_name),
                NotificationManager.IMPORTANCE_LOW,
            ).apply {
                description = context.getString(R.string.notification_channel_monitor_desc)
                setShowBadge(false)
            }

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

        fun postAlertNotification(
            context: Context,
            title: String,
            body: String,
            severity: String = "info",
            conversationId: String? = null,
        ) {
            ensureChannels(context)
            if (!hasNotificationPermission(context)) return

            val openIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                if (!conversationId.isNullOrBlank()) {
                    putExtra(EXTRA_CONVERSATION_ID, conversationId)
                }
            }
            val pendingIntent = PendingIntent.getActivity(
                context,
                (conversationId ?: title).hashCode(),
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )

            val priority = when (severity.lowercase()) {
                "error", "critical", "approval" -> NotificationCompat.PRIORITY_HIGH
                "warning", "warn" -> NotificationCompat.PRIORITY_DEFAULT
                else -> NotificationCompat.PRIORITY_DEFAULT
            }

            val notification = NotificationCompat.Builder(context, CHANNEL_ALERTS)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(priority)
                .setAutoCancel(true)
                .setContentIntent(pendingIntent)
                .build()

            val notifId = ((conversationId ?: title).hashCode() and 0x7FFFFFFF).coerceAtLeast(1000)
            runCatching {
                NotificationManagerCompat.from(context).notify(notifId, notification)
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
