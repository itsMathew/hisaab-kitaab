package com.hisaabkitaab.reader.data

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import kotlinx.coroutines.flow.Flow

@Dao
interface PaymentQueueDao {
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertAll(items: List<QueuedPaymentEntity>)

    @Query("SELECT * FROM queued_payments WHERE sent = 0 ORDER BY timestamp ASC LIMIT :limit")
    suspend fun getPending(limit: Int): List<QueuedPaymentEntity>

    @Query("UPDATE queued_payments SET sent = 1 WHERE dedupeKey IN (:keys)")
    suspend fun markSent(keys: List<String>)

    @Query("SELECT COUNT(*) FROM queued_payments WHERE sent = 1")
    fun observeSent(): Flow<Int>

    @Query("SELECT COUNT(*) FROM queued_payments WHERE sent = 0")
    fun observePending(): Flow<Int>
}

@Dao
interface ChatDao {
    @Query("SELECT * FROM chat_messages ORDER BY createdAt ASC, id ASC")
    fun observeAll(): Flow<List<ChatMessageEntity>>

    @Insert
    suspend fun insert(message: ChatMessageEntity): Long

    @Query("UPDATE chat_messages SET pendingType = NULL, pendingSummary = NULL WHERE pendingType IS NOT NULL")
    suspend fun clearPendingButtons()

    @Query("DELETE FROM chat_messages")
    suspend fun clearAll()
}

@Database(
    entities = [QueuedPaymentEntity::class, ChatMessageEntity::class],
    version = 2,
    exportSchema = false
)
abstract class AppDatabase : RoomDatabase() {
    abstract fun paymentQueueDao(): PaymentQueueDao
    abstract fun chatDao(): ChatDao

    companion object {
        @Volatile
        private var INSTANCE: AppDatabase? = null

        fun getInstance(context: Context): AppDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    AppDatabase::class.java,
                    "hisaab_reader.db"
                )
                    .fallbackToDestructiveMigration()
                    .build()
                    .also { INSTANCE = it }
            }
        }
    }
}
