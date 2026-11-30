package io.github.yunusemrejs.antigravitymobile.data

import android.content.Context
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString

@Serializable
data class WarmStartSnapshot(
    val overview: Overview? = null,
    val sessions: List<Session> = emptyList(),
    val savedAtMs: Long = 0L,
)

/**
 * Lightweight SharedPreferences cache storing the last non-sensitive Overview + Session list
 * snapshot for instant warm-start rendering (<50ms) before live REST/SSE responses arrive.
 * Never persists auth tokens or secrets (those live strictly in [SecureTokenStore]).
 */
class WarmStartCache(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences(
        PREFS_NAME,
        Context.MODE_PRIVATE,
    )

    fun load(): WarmStartSnapshot? {
        val raw = prefs.getString(KEY_SNAPSHOT, null)?.takeIf { it.isNotBlank() } ?: return null
        return runCatching { BridgeJson.decodeFromString<WarmStartSnapshot>(raw) }.getOrNull()
    }

    fun save(overview: Overview?, sessions: List<Session>) {
        if (overview == null && sessions.isEmpty()) return
        val snapshot = WarmStartSnapshot(
            overview = overview,
            sessions = sessions.take(50),
            savedAtMs = System.currentTimeMillis(),
        )
        runCatching {
            val encoded = BridgeJson.encodeToString(snapshot)
            prefs.edit().putString(KEY_SNAPSHOT, encoded).apply()
        }
    }

    fun clear() {
        runCatching { prefs.edit().clear().apply() }
    }

    companion object {
        private const val PREFS_NAME = "agm_warm_cache_v1"
        private const val KEY_SNAPSHOT = "snapshot_json"
    }
}
