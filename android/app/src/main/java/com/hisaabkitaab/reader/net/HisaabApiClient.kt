package com.hisaabkitaab.reader.net

import com.hisaabkitaab.reader.BuildConfig
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

data class PendingConfirmation(
    val type: String,
    val summary: String
)

data class ChatResponse(
    val reply: String,
    val language: String,
    val transcript: String? = null,
    val audioBase64: String? = null,
    val audioMimeType: String? = null,
    val pending: PendingConfirmation? = null
)

data class LedgerPayment(
    val id: Long,
    val amount: Int,
    val payee: String,
    val method: String,
    val date: String,
    val source: String,
    val reference: String?
)

object HisaabApiClient {
    private val JSON_MEDIA = "application/json; charset=utf-8".toMediaType()
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(35, TimeUnit.SECONDS)
        .writeTimeout(25, TimeUnit.SECONDS)
        .build()

    private fun checkUrl(serverUrl: String): String {
        val base = serverUrl.trim().trimEnd('/')
        if (BuildConfig.REQUIRE_HTTPS && !base.startsWith("https://")) {
            throw IllegalStateException("Release build requires HTTPS")
        }
        return base
    }

    fun validatePairingCode(serverUrl: String, code: String): Result<String> = runCatching {
        val base = checkUrl(serverUrl)
        val trimmed = code.trim().uppercase()
        val body = JSONObject().put("code", trimmed).toString().toRequestBody(JSON_MEDIA)
        val req = Request.Builder()
            .url("$base/api/pair/validate")
            .post(body)
            .build()
        client.newCall(req).execute().use { res ->
            val raw = res.body?.string().orEmpty()
            if (!res.isSuccessful) {
                throw IllegalStateException(
                    if (res.code == 401) "Invalid pairing code" else "HTTP ${res.code}"
                )
            }
            val json = JSONObject(raw)
            json.optString("userId").ifBlank { throw IllegalStateException("Missing userId") }
        }
    }

    fun quickStart(serverUrl: String, language: String, demo: Boolean = false): Result<Pair<String, String>> = runCatching {
        val base = checkUrl(serverUrl)
        val payload = JSONObject().apply {
            put("language", language)
            put("demo", demo)
        }
        val req = Request.Builder()
            .url("$base/api/pair/quick")
            .post(payload.toString().toRequestBody(JSON_MEDIA))
            .build()
        client.newCall(req).execute().use { res ->
            val raw = res.body?.string().orEmpty()
            if (!res.isSuccessful) throw IllegalStateException("HTTP ${res.code}")
            val json = JSONObject(raw)
            val code = json.getString("code")
            val userId = json.getString("userId")
            code to userId
        }
    }

    fun fetchBotWhatsappNumber(serverUrl: String): Result<String> = runCatching {
        val base = checkUrl(serverUrl)
        val req = Request.Builder()
            .url("$base/api/config")
            .get()
            .build()
        client.newCall(req).execute().use { res ->
            val raw = res.body?.string().orEmpty()
            if (!res.isSuccessful) throw IllegalStateException("HTTP ${res.code}")
            val json = JSONObject(raw)
            val digits = json.optString("whatsappBotNumber").filter { it.isDigit() }
            digits.ifBlank { throw IllegalStateException("Missing whatsappBotNumber") }
        }
    }

    fun simulateText(
        serverUrl: String,
        pairingCode: String,
        text: String,
        language: String,
        speak: Boolean
    ): Result<ChatResponse> = runCatching {
        val base = checkUrl(serverUrl)
        val payload = JSONObject().apply {
            put("text", text)
            put("language", language)
            put("speak", speak)
        }
        val req = Request.Builder()
            .url("$base/api/simulate")
            .addHeader("Authorization", "Bearer ${pairingCode.trim().uppercase()}")
            .post(payload.toString().toRequestBody(JSON_MEDIA))
            .build()
        client.newCall(req).execute().use { res ->
            val raw = res.body?.string().orEmpty()
            if (!res.isSuccessful) throw IllegalStateException("HTTP ${res.code}")
            parseChatResponse(JSONObject(raw), language)
        }
    }

    fun simulateAudio(
        serverUrl: String,
        pairingCode: String,
        audioBase64: String,
        mimeType: String,
        filename: String,
        language: String,
        speak: Boolean
    ): Result<ChatResponse> = runCatching {
        val base = checkUrl(serverUrl)
        val payload = JSONObject().apply {
            put("audioBase64", audioBase64)
            put("mimeType", mimeType)
            put("filename", filename)
            put("language", language)
            put("speak", speak)
        }
        val req = Request.Builder()
            .url("$base/api/simulate-audio")
            .addHeader("Authorization", "Bearer ${pairingCode.trim().uppercase()}")
            .post(payload.toString().toRequestBody(JSON_MEDIA))
            .build()
        client.newCall(req).execute().use { res ->
            val raw = res.body?.string().orEmpty()
            if (!res.isSuccessful) throw IllegalStateException("HTTP ${res.code}")
            parseChatResponse(JSONObject(raw), language)
        }
    }

    fun getPayments(
        serverUrl: String,
        pairingCode: String,
        from: String? = null,
        to: String? = null
    ): Result<List<LedgerPayment>> = runCatching {
        val base = checkUrl(serverUrl)
        val qs = buildList {
            if (!from.isNullOrBlank()) add("from=$from")
            if (!to.isNullOrBlank()) add("to=$to")
        }.joinToString("&")
        val url = if (qs.isNotEmpty()) "$base/api/payments?$qs" else "$base/api/payments"
        val req = Request.Builder()
            .url(url)
            .addHeader("Authorization", "Bearer ${pairingCode.trim().uppercase()}")
            .get()
            .build()
        client.newCall(req).execute().use { res ->
            val raw = res.body?.string().orEmpty()
            if (!res.isSuccessful) throw IllegalStateException("HTTP ${res.code}")
            val arr = JSONObject(raw).getJSONArray("payments")
            List(arr.length()) { idx ->
                val o = arr.getJSONObject(idx)
                LedgerPayment(
                    id = o.getLong("id"),
                    amount = o.getInt("amount"),
                    payee = o.getString("payee"),
                    method = o.optString("method", "upi"),
                    date = o.getString("date"),
                    source = o.optString("source", "app"),
                    reference = o.optString("reference").takeIf { it.isNotBlank() && it != "null" }
                )
            }
        }
    }

    fun updatePayment(
        serverUrl: String,
        pairingCode: String,
        id: Long,
        amount: Int,
        payee: String,
        date: String
    ): Result<LedgerPayment> = runCatching {
        val base = checkUrl(serverUrl)
        val payload = JSONObject().apply {
            put("amount", amount)
            put("payee", payee)
            put("date", date)
        }
        val req = Request.Builder()
            .url("$base/api/payments/$id")
            .addHeader("Authorization", "Bearer ${pairingCode.trim().uppercase()}")
            .patch(payload.toString().toRequestBody(JSON_MEDIA))
            .build()
        client.newCall(req).execute().use { res ->
            val raw = res.body?.string().orEmpty()
            if (!res.isSuccessful) throw IllegalStateException("HTTP ${res.code}")
            val o = JSONObject(raw).getJSONObject("payment")
            LedgerPayment(
                id = o.getLong("id"),
                amount = o.getInt("amount"),
                payee = o.getString("payee"),
                method = o.optString("method", "upi"),
                date = o.getString("date"),
                source = o.optString("source", "app"),
                reference = o.optString("reference").takeIf { it.isNotBlank() && it != "null" }
            )
        }
    }

    fun deletePayment(
        serverUrl: String,
        pairingCode: String,
        id: Long
    ): Result<Unit> = runCatching {
        val base = checkUrl(serverUrl)
        val req = Request.Builder()
            .url("$base/api/payments/$id")
            .addHeader("Authorization", "Bearer ${pairingCode.trim().uppercase()}")
            .delete()
            .build()
        client.newCall(req).execute().use { res ->
            if (!res.isSuccessful) throw IllegalStateException("HTTP ${res.code}")
        }
    }

    private fun parseChatResponse(json: JSONObject, fallbackLang: String): ChatResponse {
        val pendingObj = json.optJSONObject("pending")
        val pending = if (pendingObj != null) {
            PendingConfirmation(
                type = pendingObj.optString("type", "log"),
                summary = pendingObj.optString("summary", "")
            )
        } else {
            null
        }
        return ChatResponse(
            reply = json.optString("reply", ""),
            language = json.optString("language", fallbackLang),
            transcript = json.optString("transcript").takeIf { it.isNotBlank() && it != "null" },
            audioBase64 = json.optString("audioBase64").takeIf { it.isNotBlank() && it != "null" },
            audioMimeType = json.optString("audioMimeType").takeIf { it.isNotBlank() && it != "null" },
            pending = pending
        )
    }
}
