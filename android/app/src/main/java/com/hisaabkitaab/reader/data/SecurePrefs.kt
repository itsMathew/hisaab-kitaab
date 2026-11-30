package com.hisaabkitaab.reader.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.hisaabkitaab.reader.BuildConfig
import java.security.MessageDigest

class SecurePrefs(context: Context) {
    private val prefs: SharedPreferences

    init {
        val appContext = context.applicationContext
        val masterKey = MasterKey.Builder(appContext)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        prefs = EncryptedSharedPreferences.create(
            appContext,
            "hisaab_secure_prefs",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    }

    var serverUrl: String
        get() = if (!BuildConfig.DEBUG) {
            BuildConfig.BACKEND_URL
        } else {
            prefs.getString(KEY_SERVER_URL, BuildConfig.BACKEND_URL).orEmpty()
                .ifBlank { BuildConfig.BACKEND_URL }
        }
        set(value) = prefs.edit().putString(KEY_SERVER_URL, value.trim()).apply()

    var pairingCode: String
        get() = prefs.getString(KEY_PAIRING_CODE, "").orEmpty()
        set(value) = prefs.edit().putString(KEY_PAIRING_CODE, value.trim().uppercase()).apply()

    var whatsappNumber: String
        get() = prefs.getString(KEY_WHATSAPP_NUMBER, "").orEmpty()
        set(value) = prefs.edit().putString(KEY_WHATSAPP_NUMBER, value.trim()).apply()

    var setupComplete: Boolean
        get() = prefs.getBoolean(KEY_SETUP_COMPLETE, false)
        set(value) = prefs.edit().putBoolean(KEY_SETUP_COMPLETE, value).apply()

    var language: String
        get() = prefs.getString(KEY_LANGUAGE, "hi").orEmpty().ifBlank { "hi" }
        set(value) = prefs.edit().putString(KEY_LANGUAGE, value).apply()

    var ttsMode: String
        get() = prefs.getString(KEY_TTS_MODE, "voice_only").orEmpty().ifBlank { "voice_only" }
        set(value) = prefs.edit().putString(KEY_TTS_MODE, value).apply()

    var userName: String
        get() = prefs.getString(KEY_USER_NAME, "").orEmpty()
        set(value) = prefs.edit().putString(KEY_USER_NAME, value.trim()).apply()

    var onboardingStep: Int
        get() = prefs.getInt(KEY_ONBOARDING_STEP, 0)
        set(value) = prefs.edit().putInt(KEY_ONBOARDING_STEP, value).apply()

    var unreadableCount: Int
        get() = prefs.getInt(KEY_UNREADABLE_COUNT, 0)
        set(value) = prefs.edit().putInt(KEY_UNREADABLE_COUNT, value).apply()

    var lastSyncError: String
        get() = prefs.getString(KEY_LAST_SYNC_ERROR, "").orEmpty()
        set(value) = prefs.edit().putString(KEY_LAST_SYNC_ERROR, value).apply()

    fun isPaired(): Boolean = pairingCode.isNotBlank() && serverUrl.isNotBlank()

    fun incrementUnreadable(delta: Int) {
        unreadableCount += delta
    }

    fun markProcessedIfNew(sender: String, timestampMillis: Long, body: String): Boolean {
        val hash = sha256("$sender|$timestampMillis|$body")
        val existing = prefs.getStringSet(KEY_PROCESSED_HASHES, emptySet()).orEmpty()
        if (hash in existing) return false
        val updated = (existing + hash).toList().takeLast(500).toSet()
        prefs.edit().putStringSet(KEY_PROCESSED_HASHES, updated).apply()
        return true
    }

    private fun sha256(input: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray())
        return digest.joinToString("") { "%02x".format(it) }.take(16)
    }

    companion object {
        private const val KEY_SERVER_URL = "server_url"
        private const val KEY_PAIRING_CODE = "pairing_code"
        private const val KEY_WHATSAPP_NUMBER = "whatsapp_number"
        private const val KEY_SETUP_COMPLETE = "setup_complete"
        private const val KEY_LANGUAGE = "language"
        private const val KEY_TTS_MODE = "tts_mode"
        private const val KEY_USER_NAME = "user_name"
        private const val KEY_ONBOARDING_STEP = "onboarding_step"
        private const val KEY_UNREADABLE_COUNT = "unreadable_count"
        private const val KEY_LAST_SYNC_ERROR = "last_sync_error"
        private const val KEY_PROCESSED_HASHES = "processed_hashes"
    }
}
