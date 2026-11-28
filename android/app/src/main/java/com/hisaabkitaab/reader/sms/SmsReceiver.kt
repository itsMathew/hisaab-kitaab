package com.hisaabkitaab.reader.sms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import com.hisaabkitaab.reader.data.AppDatabase
import com.hisaabkitaab.reader.data.QueuedPaymentEntity
import com.hisaabkitaab.reader.data.SecurePrefs
import com.hisaabkitaab.reader.work.UploadWorker
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class SmsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent) ?: return
        if (messages.isEmpty()) return

        // Group multi-part SMS by originating address
        val grouped = linkedMapOf<String, Pair<StringBuilder, Long>>()
        for (sms in messages) {
            val sender = sms.originatingAddress?.trim().orEmpty()
            if (!SenderAllowlist.isAllowedSender(sender)) continue
            val entry = grouped.getOrPut(sender) { StringBuilder() to sms.timestampMillis }
            entry.first.append(sms.messageBody.orEmpty())
        }
        if (grouped.isEmpty()) return

        val pendingResult = goAsync()
        val appContext = context.applicationContext
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val prefs = SecurePrefs(appContext)
                val dao = AppDatabase.getInstance(appContext).paymentQueueDao()
                val toInsert = mutableListOf<QueuedPaymentEntity>()

                for ((sender, bodyAndTime) in grouped) {
                    val body = bodyAndTime.first.toString()
                    val ts = bodyAndTime.second
                    if (!prefs.markProcessedIfNew(sender, ts, body)) continue
                    when (val outcome = SmsParser.parse(sender, body, ts)) {
                        is ParseOutcome.Debit -> {
                            val p = outcome.payment
                            toInsert.add(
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
                        is ParseOutcome.Malformed -> prefs.incrementUnreadable(1)
                        is ParseOutcome.Ignored -> Unit
                    }
                }

                if (toInsert.isNotEmpty()) {
                    dao.insertAll(toInsert)
                    if (prefs.isPaired()) {
                        val uploaded = UploadWorker.uploadAllPending(appContext)
                        if (!uploaded) {
                            UploadWorker.enqueue(appContext)
                        }
                    }
                }
            } finally {
                pendingResult.finish()
            }
        }
    }
}
