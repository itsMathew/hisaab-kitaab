package com.hisaabkitaab.reader.data

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "queued_payments")
data class QueuedPaymentEntity(
    @PrimaryKey val dedupeKey: String,
    val amount: Double,
    val payee: String,
    val method: String,
    val reference: String?,
    val accountLast4: String?,
    val timestamp: String,
    val senderId: String,
    val confidence: Double,
    val sent: Boolean = false
)

@Entity(tableName = "chat_messages")
data class ChatMessageEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val text: String,
    val isUser: Boolean,
    val transcript: String? = null,
    val audioBase64: String? = null,
    val language: String = "hi",
    val pendingType: String? = null,
    val pendingSummary: String? = null,
    val createdAt: Long = System.currentTimeMillis()
)
