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
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.IBinder
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.RemoteInput
import androidx.core.content.ContextCompat
import io.github.yunusemrejs.antigravitymobile.MainActivity
import io.github.yunusemrejs.antigravitymobile.R
import io.github.yunusemrejs.antigravitymobile.data.AlertItem
import io.github.yunusemrejs.antigravitymobile.data.BridgeApiClient
import io.github.yunusemrejs.antigravitymobile.data.SecureTokenStore
import io.github.yunusemrejs.antigravitymobile.data.SseEvent
import io.github.yunusemrejs.antigravitymobile.data.StoredCredentials
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import okhttp3.sse.EventSource

/**
 * Foreground & interactive OS notification service for Antigravity Mobile.
 *
 * Keeps a lightweight background SSE stream open while the app is minimized or the
 * screen is locked so real Android heads-up notifications arrive immediately.
 *
 * Manages three dedicated Android notification channels:
 * 1. `agm_action_required` — Heads-up double-pulse vibration for model questions & command approvals
 *    with 1-tap Approve/Deny/Option actions and Android inline Direct Reply (`RemoteInput`).
 * 2. `agm_alerts` — High-priority heads-up notifications for session completions, errors, and swarm alerts
 *    with inline quick follow-up reply.
 * 3. `agm_monitor` — Silent ongoing foreground channel while monitoring the live SSE bridge.
 */
class AntigravityMonitorService : Service() {

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val api by lazy { BridgeApiClient() }
    private val tokenStore by lazy { SecureTokenStore(applicationContext) }

    private var activeEventSource: EventSource? = null
    private var reconnectJob: Job? = null
    private var reconnectAttempt: Int = 0
    @Volatile
    private var lastActivityMs: Long = 0L
    @Volatile
    private var lastSseEventId: String? = null
    @Volatile
    private var currentHostName: String = "Antigravity Host"
    private var networkCallbackRegistered: Boolean = false

    private val connectivityManager: ConnectivityManager? by lazy {
        getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
    }

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            serviceScope.launch {
                val creds = tokenStore.load() ?: return@launch
                val stale = lastActivityMs == 0L || System.currentTimeMillis() - lastActivityMs > 15_000L
                if (activeEventSource == null || stale) {
                    reconnectAttempt = 0
                    connectBackgroundStream(creds)
                }
            }
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ensureChannels(this)
        runCatching {
            connectivityManager?.registerDefaultNetworkCallback(networkCallback)
            networkCallbackRegistered = true
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                isRunning = false
                disconnectBackgroundStream()
                runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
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
                val creds = tokenStore.load()
                if (creds == null) {
                    isRunning = false
                    stopSelf()
                    return START_NOT_STICKY
                }
                currentHostName = intent?.getStringExtra(EXTRA_HOST_NAME).orEmpty()
                    .ifBlank { creds.hostName.ifBlank { "Antigravity Host" } }
                val statusText = intent?.getStringExtra(EXTRA_STATUS_TEXT).orEmpty()
                    .ifBlank { "Listening for live alerts from $currentHostName" }
                val notification = buildOngoingNotification(this, currentHostName, statusText)
                val startedFg = runCatching {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        startForeground(
                            ONGOING_NOTIFICATION_ID,
                            notification,
                            ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC,
                        )
                    } else {
                        startForeground(ONGOING_NOTIFICATION_ID, notification)
                    }
                }.isSuccess

                if (!startedFg) {
                    isRunning = false
                    stopSelf()
                    return START_NOT_STICKY
                }

                isRunning = true
                if (activeEventSource == null) {
                    reconnectAttempt = 0
                    connectBackgroundStream(creds)
                }
                return START_STICKY
            }
        }
    }

    override fun onDestroy() {
        isRunning = false
        disconnectBackgroundStream()
        if (networkCallbackRegistered) {
            runCatching { connectivityManager?.unregisterNetworkCallback(networkCallback) }
            networkCallbackRegistered = false
        }
        serviceScope.cancel()
        super.onDestroy()
    }

    private fun connectBackgroundStream(creds: StoredCredentials) {
        disconnectBackgroundStream()
        activeEventSource = api.openEventStream(
            credentials = creds,
            lastEventId = lastSseEventId,
            onEventId = { id -> lastSseEventId = id },
            onOpen = {
                reconnectAttempt = 0
                lastActivityMs = System.currentTimeMillis()
                updateOngoingStatus("Live notifications active · $currentHostName")
            },
            onEvent = { event ->
                lastActivityMs = System.currentTimeMillis()
                when (event) {
                    is SseEvent.AlertReceived -> {
                        postAlertNotification(applicationContext, event.alert)
                    }
                    is SseEvent.AlertResolved -> {
                        cancelAlertNotification(applicationContext, event.alert.id)
                    }
                    is SseEvent.OverviewUpdated -> {
                        val running = event.overview.counts.sessionsRunning
                        val swarms = event.overview.counts.swarmsActive
                        val summary = when {
                            running > 0 && swarms > 0 -> "$running session(s) · $swarms swarm(s) running"
                            running > 0 -> "$running session(s) running on $currentHostName"
                            swarms > 0 -> "$swarms swarm(s) active on $currentHostName"
                            else -> "Live notifications active · $currentHostName"
                        }
                        updateOngoingStatus(summary)
                    }
                    else -> Unit
                }
            },
            onFailure = { _, statusCode ->
                if (statusCode == 401) {
                    isRunning = false
                    disconnectBackgroundStream()
                    runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
                    stopSelf()
                } else {
                    scheduleBackgroundReconnect(creds)
                }
            },
            onClosed = {
                scheduleBackgroundReconnect(creds)
            },
        )
    }

    private fun scheduleBackgroundReconnect(creds: StoredCredentials) {
        if (!isRunning) return
        activeEventSource?.cancel()
        activeEventSource = null
        reconnectJob?.cancel()
        val baseDelay = (1000L * (1L shl reconnectAttempt.coerceAtMost(4))).coerceAtMost(15_000L)
        val delayMs = baseDelay + kotlin.random.Random.nextLong(100L, 550L)
        reconnectAttempt += 1
        reconnectJob = serviceScope.launch {
            delay(delayMs)
            val latest = tokenStore.load()
            if (isRunning && latest != null && latest.deviceId == creds.deviceId) {
                connectBackgroundStream(latest)
            }
        }
    }

    private fun disconnectBackgroundStream() {
        reconnectJob?.cancel()
        reconnectJob = null
        activeEventSource?.cancel()
        activeEventSource = null
    }

    private fun updateOngoingStatus(statusText: String) {
        if (!isRunning || !hasNotificationPermission(this)) return
        val notification = buildOngoingNotification(this, currentHostName, statusText)
        runCatching {
            NotificationManagerCompat.from(this).notify(ONGOING_NOTIFICATION_ID, notification)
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
        private const val DEDUP_WINDOW_MS = 30_000L

        @Volatile
        var isRunning: Boolean = false
            private set

        private val recentPostedAlerts = ConcurrentHashMap<String, Long>()

        fun notificationIdFor(alertId: String): Int {
            val seed = alertId.ifBlank { "agm_alert" }
            return ((seed.hashCode() and 0x7FFFFFFF) % 100000) + 2000
        }

        fun ensureChannels(context: Context) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val defaultSound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
            val audioAttrs = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()

            val actionChannel = NotificationChannel(
                CHANNEL_ACTION_REQUIRED,
                context.getString(R.string.notification_channel_action_name),
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = context.getString(R.string.notification_channel_action_desc)
                setSound(defaultSound, audioAttrs)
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
                setSound(defaultSound, audioAttrs)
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
            val runtimeGranted = if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                true
            } else {
                ContextCompat.checkSelfPermission(
                    context,
                    Manifest.permission.POST_NOTIFICATIONS,
                ) == PackageManager.PERMISSION_GRANTED
            }
            return runtimeGranted && NotificationManagerCompat.from(context).areNotificationsEnabled()
        }

        fun openNotificationSettings(context: Context) {
            val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                }
            } else {
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = android.net.Uri.fromParts("package", context.packageName, null)
                }
            }.apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            runCatching { context.startActivity(intent) }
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
            runCatching {
                ContextCompat.startForegroundService(context, intent)
            }
        }

        fun stopMonitor(context: Context) {
            isRunning = false
            val intent = Intent(context, AntigravityMonitorService::class.java).apply {
                action = ACTION_STOP
            }
            runCatching { context.startService(intent) }
        }

        fun cancelAlertNotification(context: Context, alertId: String) {
            if (alertId.isBlank()) return
            recentPostedAlerts.remove(alertId)
            runCatching {
                NotificationManagerCompat.from(context).cancel(notificationIdFor(alertId))
            }
        }

        fun postTestNotification(context: Context): Boolean {
            ensureChannels(context)
            if (!hasNotificationPermission(context)) return false
            val testId = "agm_test_${System.currentTimeMillis()}"
            postAlertNotification(
                context = context,
                alert = AlertItem(
                    id = testId,
                    title = "Antigravity Mobile",
                    body = "Device notifications are active. Completions, questions, and command approvals will pop up here.",
                    severity = "success",
                    kind = "completed",
                    projectName = "Device Push Test",
                ),
            )
            return true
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
            val now = System.currentTimeMillis()
            if (recentPostedAlerts.size > 64) {
                recentPostedAlerts.entries.removeIf { now - it.value > DEDUP_WINDOW_MS }
            }
            val dedupKey = "$alertId:${alert.status}"
            val prevPosted = recentPostedAlerts.putIfAbsent(dedupKey, now)
            if (prevPosted != null && now - prevPosted < DEDUP_WINDOW_MS) {
                return
            }
            recentPostedAlerts[dedupKey] = now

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
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setDefaults(NotificationCompat.DEFAULT_SOUND or NotificationCompat.DEFAULT_VIBRATE)
                .setCategory(
                    if (isActionNeeded) NotificationCompat.CATEGORY_MESSAGE else NotificationCompat.CATEGORY_STATUS,
                )
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOnlyAlertOnce(false)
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
                .addAction(0, "Stop Monitor", stopPendingIntent)
                .build()
        }
    }
}
