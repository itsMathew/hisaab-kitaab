package com.hisaabkitaab.reader.sms

object SenderAllowlist {
    val EXACT_SENDERS: Set<String> = setOf(
        "HDFCBK",
        "SBIUPI",
        "SBIINB",
        "ICICIB",
        "AXISBK",
        "KOTAKB",
        "PNBSMS",
        "BOIIND",
        "CANBNK",
        "PAYTMB",
        "PHONEPE",
        "GPAY",
        "AMZPAY"
    )

    private val DLT_PATTERN = Regex("^[A-Z]{2}-[A-Z0-9]{3,8}(-[ST])?$")

    fun isAllowedSender(senderId: String): Boolean {
        val normalized = senderId.trim().uppercase()
        if (normalized.isEmpty()) return false
        if (normalized in EXACT_SENDERS) return true
        if (DLT_PATTERN.matches(normalized)) {
            val core = normalized.substringAfter('-').substringBefore('-')
            return core in EXACT_SENDERS || normalized.endsWith("-T") || normalized.endsWith("-S")
        }
        return EXACT_SENDERS.any { normalized.endsWith(it) && normalized.length <= 12 }
    }
}
