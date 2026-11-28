package com.hisaabkitaab.reader.work

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.hisaabkitaab.reader.data.AppDatabase
import com.hisaabkitaab.reader.data.SecurePrefs
import com.hisaabkitaab.reader.net.TransactionUploader
import java.util.concurrent.TimeUnit

class UploadWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val ok = uploadAllPending(applicationContext)
        return if (ok) Result.success() else Result.retry()
    }

    companion object {
        private const val WORK_NAME = "hisaab_upload_work"

        suspend fun uploadAllPending(context: Context): Boolean {
            val appContext = context.applicationContext
            val prefs = SecurePrefs(appContext)
            if (!prefs.isPaired()) return true

            val dao = AppDatabase.getInstance(appContext).paymentQueueDao()
            while (true) {
                val batch = dao.getPending(limit = 50)
                if (batch.isEmpty()) return true

                val ok = try {
                    TransactionUploader.uploadBatch(
                        serverUrl = prefs.serverUrl,
                        pairingCode = prefs.pairingCode,
                        whatsappNumber = prefs.whatsappNumber,
                        batch = batch
                    )
                } catch (_: Exception) {
                    false
                }

                if (!ok) {
                    return false
                }
                dao.markSent(batch.map { it.dedupeKey })
            }
        }

        fun enqueue(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val request = OneTimeWorkRequestBuilder<UploadWorker>()
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                WORK_NAME,
                ExistingWorkPolicy.REPLACE,
                request
            )
        }
    }
}
