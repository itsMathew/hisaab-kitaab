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

object TransactionUploader {
    private val JSON_MEDIA = "application/json; charset=utf-8".toMediaType()
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    fun uploadBatch(
        serverUrl: String,
        pairingCode: String,
        whatsappNumber: String,
        batch: List<QueuedPaymentEntity>
    ): Boolean {
        if (batch.isEmpty()) return true
        val baseUrl = serverUrl.trim().trimEnd('/')
        if (BuildConfig.REQUIRE_HTTPS && !baseUrl.startsWith("https://")) {
            return false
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
            put("whatsappNumber", whatsappNumber)
            put("payments", paymentsJson)
        }

        val request = Request.Builder()
            .url("$baseUrl/api/transactions")
            .addHeader("Authorization", "Bearer $pairingCode")
            .post(payload.toString().toRequestBody(JSON_MEDIA))
            .build()

        return client.newCall(request).execute().use { response ->
            response.isSuccessful
        }
    }
}
