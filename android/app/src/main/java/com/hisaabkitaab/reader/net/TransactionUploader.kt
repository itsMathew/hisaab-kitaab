package com.hisaabkitaab.reader.net

import com.hisaabkitaab.reader.BuildConfig
import com.hisaabkitaab.reader.data.QueuedPaymentEntity
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

data class UploadResult(
    val ok: Boolean,
    val errorMessage: String? = null
)

object TransactionUploader {
    private val JSON_MEDIA = "application/json; charset=utf-8".toMediaType()
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .build()

    fun uploadBatch(
        serverUrl: String,
        pairingCode: String,
        whatsappNumber: String,
        batch: List<QueuedPaymentEntity>
    ): UploadResult {
        if (batch.isEmpty()) return UploadResult(ok = true)
        val baseUrl = serverUrl.trim().trimEnd('/')
        if (BuildConfig.REQUIRE_HTTPS && !baseUrl.startsWith("https://")) {
            return UploadResult(ok = false, errorMessage = "Release build requires HTTPS")
        }

        val paymentsJson = JSONArray()
        for (item in batch) {
            paymentsJson.put(
                JSONObject().apply {
                    put("amount", item.amount)
                    put("payee", item.payee)
                    put("method", item.method)
                    if (!item.reference.isNullOrBlank()) put("reference", item.reference)
                    if (!item.accountLast4.isNullOrBlank()) put("accountLast4", item.accountLast4)
                    put("timestamp", item.timestamp)
                    put("senderId", item.senderId)
                    put("confidence", item.confidence)
                }
            )
        }

        val payload = JSONObject().apply {
            if (whatsappNumber.isNotBlank()) put("whatsappNumber", whatsappNumber)
            put("payments", paymentsJson)
        }

        val request = Request.Builder()
            .url("$baseUrl/api/transactions")
            .addHeader("Authorization", "Bearer ${pairingCode.trim().uppercase()}")
            .post(payload.toString().toRequestBody(JSON_MEDIA))
            .build()

        return try {
            client.newCall(request).execute().use { response ->
                if (response.isSuccessful) {
                    UploadResult(ok = true)
                } else {
                    val body = response.body?.string()?.take(120).orEmpty()
                    UploadResult(ok = false, errorMessage = "HTTP ${response.code}: $body")
                }
            }
        } catch (e: Exception) {
            UploadResult(ok = false, errorMessage = "${e.javaClass.simpleName}: ${e.message ?: "network error"}")
        }
    }
}
