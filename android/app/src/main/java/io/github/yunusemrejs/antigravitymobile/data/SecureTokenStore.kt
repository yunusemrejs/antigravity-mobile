package io.github.yunusemrejs.antigravitymobile.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

data class StoredCredentials(
    val baseUrl: String,
    val token: String,
    val deviceId: String,
    val hostName: String,
    val fingerprint: String? = null,
)

class SecureTokenStore(context: Context) {
    private val appContext = context.applicationContext

    @Suppress("DEPRECATION")
    private fun createEncryptedPrefs(): SharedPreferences {
        val masterKey = MasterKey.Builder(appContext)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()

        return EncryptedSharedPreferences.create(
            appContext,
            PREFS_FILE_NAME,
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
        )
    }

    private val prefs: SharedPreferences by lazy {
        runCatching { createEncryptedPrefs() }.getOrElse {
            // If Android Keystore keys were invalidated (e.g., OS restore), clear and recreate cleanly.
            appContext.deleteSharedPreferences(PREFS_FILE_NAME)
            createEncryptedPrefs()
        }
    }

    fun load(): StoredCredentials? {
        return runCatching {
            val baseUrl = prefs.getString(KEY_BASE_URL, null)?.takeIf { it.isNotBlank() } ?: return null
            val token = prefs.getString(KEY_TOKEN, null)?.takeIf { it.isNotBlank() } ?: return null
            val deviceId = prefs.getString(KEY_DEVICE_ID, null)?.takeIf { it.isNotBlank() } ?: return null
            val hostName = prefs.getString(KEY_HOST_NAME, null)?.takeIf { it.isNotBlank() } ?: "Antigravity Host"
            val fingerprint = prefs.getString(KEY_FINGERPRINT, null)?.takeIf { it.isNotBlank() }
            StoredCredentials(
                baseUrl = baseUrl,
                token = token,
                deviceId = deviceId,
                hostName = hostName,
                fingerprint = fingerprint,
            )
        }.getOrNull()
    }

    fun save(credentials: StoredCredentials) {
        prefs.edit()
            .putString(KEY_BASE_URL, credentials.baseUrl)
            .putString(KEY_TOKEN, credentials.token)
            .putString(KEY_DEVICE_ID, credentials.deviceId)
            .putString(KEY_HOST_NAME, credentials.hostName)
            .apply {
                if (credentials.fingerprint.isNullOrBlank()) {
                    remove(KEY_FINGERPRINT)
                } else {
                    putString(KEY_FINGERPRINT, credentials.fingerprint)
                }
            }
            .apply()
    }

    fun clear() {
        runCatching { prefs.edit().clear().apply() }
    }

    companion object {
        private const val PREFS_FILE_NAME = "antigravity_mobile_secure_prefs"
        private const val KEY_BASE_URL = "base_url"
        private const val KEY_TOKEN = "bearer_token"
        private const val KEY_DEVICE_ID = "device_id"
        private const val KEY_HOST_NAME = "host_name"
        private const val KEY_FINGERPRINT = "fingerprint"
    }
}
