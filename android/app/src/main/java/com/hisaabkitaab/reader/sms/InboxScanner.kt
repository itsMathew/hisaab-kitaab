package com.hisaabkitaab.reader.sms

import android.content.Context
import android.provider.Telephony
import com.hisaabkitaab.reader.data.AppDatabase
import com.hisaabkitaab.reader.data.QueuedPaymentEntity
import com.hisaabkitaab.reader.data.SecurePrefs
import com.hisaabkitaab.reader.work.UploadWorker
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

data class ScanResult(
    val foundCount: Int,
    val unreadableCount: Int
)

object InboxScanner {
    private const val NINETY_DAYS_MS = 90L * 24L * 60L * 60L * 1000L

    suspend fun scanLast90Days(context: Context): ScanResult = withContext(Dispatchers.IO) {
        val appContext = context.applicationContext
        val cutoff = System.currentTimeMillis() - NINETY_DAYS_MS
        val prefs = SecurePrefs(appContext)
        val dao = AppDatabase.getInstance(appContext).paymentQueueDao()

        val found = mutableListOf<QueuedPaymentEntity>()
        var unreadable = 0

        val projection = arrayOf(
            Telephony.Sms.ADDRESS,
            Telephony.Sms.BODY,
            Telephony.Sms.DATE
        )
        val selection = "${Telephony.Sms.DATE} >= ?"
        val selectionArgs = arrayOf(cutoff.toString())

        appContext.contentResolver.query(
            Telephony.Sms.Inbox.CONTENT_URI,
            projection,
            selection,
            selectionArgs,
            "${Telephony.Sms.DATE} DESC"
        )?.use { cursor ->
            val addrIdx = cursor.getColumnIndex(Telephony.Sms.ADDRESS)
            val bodyIdx = cursor.getColumnIndex(Telephony.Sms.BODY)
            val dateIdx = cursor.getColumnIndex(Telephony.Sms.DATE)

            while (cursor.moveToNext()) {
                val sender = if (addrIdx >= 0) cursor.getString(addrIdx).orEmpty() else ""
                if (!SenderAllowlist.isAllowedSender(sender)) continue

                val body = if (bodyIdx >= 0) cursor.getString(bodyIdx).orEmpty() else ""
                val ts = if (dateIdx >= 0) cursor.getLong(dateIdx) else System.currentTimeMillis()
                if (!prefs.markProcessedIfNew(sender, ts, body)) continue

                when (val outcome = SmsParser.parse(sender, body, ts)) {
                    is ParseOutcome.Debit -> {
                        val p = outcome.payment
                        found.add(
                            QueuedPaymentEntity(
                                dedupeKey = p.dedupeKey(),
                                amount = p.amount,
                                payee = p.payeeRaw,
                                method = p.method.name,
                                reference = p.reference,
                                accountLast4 = p.accountLast4,
                                timestamp = p.timestamp,
                                senderId = p.senderId,
                                confidence = p.confidence
                            )
                        )
                    }
                    is ParseOutcome.Malformed -> unreadable++
                    is ParseOutcome.Ignored -> Unit
                }
            }
        }

        if (found.isNotEmpty()) {
            dao.insertAll(found)
        }
        if (unreadable > 0) {
            prefs.incrementUnreadable(unreadable)
        }
        if (prefs.isPaired() && found.isNotEmpty()) {
            val uploaded = UploadWorker.uploadAllPending(appContext)
            if (!uploaded) {
                UploadWorker.enqueue(appContext)
            }
        }

        ScanResult(foundCount = found.size, unreadableCount = unreadable)
    }
}
