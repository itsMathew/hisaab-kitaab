package com.hisaabkitaab.reader.sms

import java.security.MessageDigest
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale

enum class PaymentMethod {
    upi,
    card,
    bank
}

data class ParsedPayment(
    val amount: Double,
    val payeeRaw: String,
    val method: PaymentMethod,
    val reference: String?,
    val accountLast4: String?,
    val timestamp: String,
    val senderId: String,
    val confidence: Double
) {
    fun dedupeKey(): String {
        if (!reference.isNullOrBlank()) {
            return "REF:${reference.trim()}"
        }
        val minuteStamp = timestamp.take(16)
        val raw = "${"%.2f".format(Locale.US, amount)}|${payeeRaw.lowercase(Locale.US)}|$minuteStamp|${accountLast4.orEmpty()}"
        val digest = MessageDigest.getInstance("SHA-256").digest(raw.toByteArray(Charsets.UTF_8))
        return "HASH:" + digest.take(12).joinToString("") { "%02x".format(it) }
    }
}

sealed interface ParseOutcome {
    data class Debit(val payment: ParsedPayment) : ParseOutcome
    data object Ignored : ParseOutcome
    data object Malformed : ParseOutcome
}

object SmsParser {
    private val IST_OFFSET = ZoneOffset.ofHoursMinutes(5, 30)
    private val ISO_IST = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ssXXX")

    private val OTP_RE = Regex("\\b(otp|one\\s+time\\s+password|verification\\s+code|do\\s+not\\s+share|valid\\s+for\\s+\\d+\\s+min)\\b", RegexOption.IGNORE_CASE)
    private val PROMO_RE = Regex("\\b(cashback|pre-approved|apply\\s+now|win\\s+up\\s+to|exclusive\\s+offer|loan\\s+offer|mandate|auto-?pay\\s+mandate|upcoming\\s+emi|emi\\s+due|bill\\s+due|due\\s+on|reminder)\\b", RegexOption.IGNORE_CASE)
    private val CREDIT_RE = Regex("\\b(credited|received|deposited|refund|cr\\.?\\s+to)\\b", RegexOption.IGNORE_CASE)
    private val BALANCE_ONLY_RE = Regex("\\b(avl\\s*bal|available\\s+balance|clear\\s+bal|closing\\s+balance)\\b", RegexOption.IGNORE_CASE)
    private val DEBIT_RE = Regex("\\b(debited|paid|sent|spent|withdrawn|dr\\.?|purchase|txn\\s+of)\\b", RegexOption.IGNORE_CASE)

    private val AMOUNT_RE = Regex("(?:rs\\.?|inr|₹)\\s*([\\d,]+(?:\\.\\d{1,2})?)", RegexOption.IGNORE_CASE)
    private val VPA_RE = Regex("\\b([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+)\\b")
    private val REF_RE = Regex("(?:upi\\s*ref(?:\\s*no)?|ref(?:\\s*no|\\s*#|erence)?|utr(?:\\s*no)?|rrn|txn\\s*id|upi)[:.\\s#-]+([A-Za-z0-9]{6,30})", RegexOption.IGNORE_CASE)
    private val UPI_SLASH_REF_RE = Regex("\\bUPI/([0-9]{6,20})", RegexOption.IGNORE_CASE)
    private val LAST4_RE = Regex("(?:a/c|acct|account|card)(?:\\s*(?:no\\.?|ending|with))?[\\s:]*[xX*]*(\\d{3,4})\\b", RegexOption.IGNORE_CASE)

    private val NAMED_PAYEE_RES = listOf(
        Regex("\\bInfo:\\s*UPI/[0-9]+/([A-Za-z0-9 .&'_-]{2,40})", RegexOption.IGNORE_CASE),
        Regex("(?:to\\s+VPA\\s+[a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\\s+)([A-Za-z][A-Za-z0-9 .&'-]{1,40}?)(?=\\s+(?:on|ref|utr|upi|avl|not\\s+you|$))", RegexOption.IGNORE_CASE),
        Regex("[;,]\\s*([A-Za-z][A-Za-z0-9 .&'_-]{1,40}?)\\s+credited\\b", RegexOption.IGNORE_CASE),
        Regex("\\b(?:paid\\s+to|sent\\s+to|transferred\\s+to|to|at)\\s+([A-Za-z][A-Za-z0-9 .&'_-]{1,40}?)(?=\\s+(?:on|via|ref|utr|upi|avl|bal|if\\s+not|not\\s+you|\\(|$)|[.,;])", RegexOption.IGNORE_CASE)
    )

    private val MONTHS = mapOf(
        "jan" to 1, "feb" to 2, "mar" to 3, "apr" to 4, "may" to 5, "jun" to 6,
        "jul" to 7, "aug" to 8, "sep" to 9, "oct" to 10, "nov" to 11, "dec" to 12
    )

    fun parse(senderId: String, body: String, receivedAtMillis: Long): ParseOutcome {
        val text = body.trim()
        if (text.isEmpty()) return ParseOutcome.Ignored

        if (OTP_RE.containsMatchIn(text)) return ParseOutcome.Ignored
        if (PROMO_RE.containsMatchIn(text)) return ParseOutcome.Ignored
        if (CREDIT_RE.containsMatchIn(text) && !DEBIT_RE.containsMatchIn(text)) return ParseOutcome.Ignored
        if (!DEBIT_RE.containsMatchIn(text)) {
            return if (BALANCE_ONLY_RE.containsMatchIn(text)) ParseOutcome.Ignored else ParseOutcome.Ignored
        }

        val amount = extractAmount(text) ?: return ParseOutcome.Malformed
        val vpa = VPA_RE.find(text)?.groupValues?.getOrNull(1)
        val rawPayee = extractPayee(text, vpa)
        val hasPayee = rawPayee != null
        val payeeClean = rawPayee ?: "Unknown Merchant"

        val method = when {
            vpa != null || text.contains("upi", ignoreCase = true) -> PaymentMethod.upi
            text.contains("card", ignoreCase = true) -> PaymentMethod.card
            else -> PaymentMethod.bank
        }

        val reference = extractReference(text)
        val last4 = LAST4_RE.find(text)?.groupValues?.getOrNull(1)
        val timestamp = extractTimestampIso(text, receivedAtMillis)
        val confidence = if (hasPayee) 0.95 else 0.55

        return ParseOutcome.Debit(
            ParsedPayment(
                amount = amount,
                payeeRaw = payeeClean,
                method = method,
                reference = reference,
                accountLast4 = last4,
                timestamp = timestamp,
                senderId = senderId.trim().uppercase(Locale.US),
                confidence = confidence
            )
        )
    }

    private fun extractAmount(text: String): Double? {
        val match = AMOUNT_RE.find(text) ?: return null
        val parsed = match.groupValues[1].replace(",", "").toDoubleOrNull() ?: return null
        return if (parsed > 0.0) parsed else null
    }

    private fun extractReference(text: String): String? {
        REF_RE.find(text)?.groupValues?.getOrNull(1)?.trim()?.let { return it }
        UPI_SLASH_REF_RE.find(text)?.groupValues?.getOrNull(1)?.trim()?.let { return it }
        return null
    }

    private fun extractPayee(text: String, vpa: String?): String? {
        for (regex in NAMED_PAYEE_RES) {
            val candidate = regex.find(text)?.groupValues?.getOrNull(1)
                ?.trim()
                ?.replace(Regex("\\s+"), " ")
                ?.replace(Regex("\\s+(?:ref|on|via|upi).*$", RegexOption.IGNORE_CASE), "")
                ?.trimEnd('.', ',', ';', ' ')
            if (!candidate.isNullOrBlank() &&
                !candidate.matches(Regex("^\\d+$")) &&
                !candidate.matches(Regex("^(a/c|acct|account|vpa|upi|\\d{2}[-/]\\d{2}[-/]\\d{2,4})$", RegexOption.IGNORE_CASE))
            ) {
                return candidate
            }
        }
        return vpa
    }

    private fun extractTimestampIso(text: String, receivedAtMillis: Long): String {
        val fallback = Instant.ofEpochMilli(receivedAtMillis).atOffset(IST_OFFSET)
        val time = extractTime(text) ?: fallback.toLocalTime().withNano(0)

        // 28Nov26 or 28-Nov-26 or 28-Nov-2026
        val alphaDate = Regex("\\b(\\d{1,2})[-/\\s]?([A-Za-z]{3})[-/\\s]?(\\d{2,4})\\b").find(text)
        if (alphaDate != null) {
            val day = alphaDate.groupValues[1].toIntOrNull()
            val month = MONTHS[alphaDate.groupValues[2].lowercase(Locale.US)]
            val rawYear = alphaDate.groupValues[3].toIntOrNull()
            if (day != null && month != null && rawYear != null) {
                val year = if (rawYear < 100) 2000 + rawYear else rawYear
                runCatching { LocalDate.of(year, month, day) }.getOrNull()?.let { d ->
                    return LocalDateTime.of(d, time).atOffset(IST_OFFSET).format(ISO_IST)
                }
            }
        }

        // 28-11-26 or 28/11/2026
        val numDate = Regex("\\b(\\d{1,2})[/-](\\d{1,2})[/-](\\d{2,4})\\b").find(text)
        if (numDate != null) {
            val day = numDate.groupValues[1].toIntOrNull()
            val month = numDate.groupValues[2].toIntOrNull()
            val rawYear = numDate.groupValues[3].toIntOrNull()
            if (day != null && month != null && rawYear != null) {
                val year = if (rawYear < 100) 2000 + rawYear else rawYear
                runCatching { LocalDate.of(year, month, day) }.getOrNull()?.let { d ->
                    return LocalDateTime.of(d, time).atOffset(IST_OFFSET).format(ISO_IST)
                }
            }
        }

        return fallback.withNano(0).format(ISO_IST)
    }

    private fun extractTime(text: String): LocalTime? {
        val m = Regex("\\b(\\d{1,2}):(\\d{2})(?::(\\d{2}))?\\b").find(text) ?: return null
        val hour = m.groupValues[1].toIntOrNull() ?: return null
        val min = m.groupValues[2].toIntOrNull() ?: return null
        val sec = m.groupValues[3].toIntOrNull() ?: 0
        return runCatching { LocalTime.of(hour, min, sec) }.getOrNull()
    }
}
