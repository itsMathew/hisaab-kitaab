package com.hisaabkitaab.reader.sms

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SmsParserTest {
    private val fixedMillis = 1795860000000L // fallback timestamp

    @Test
    fun parsesHdfcUpiDebit() {
        val res = SmsParser.parse(
            "HDFCBK",
            "Rs.1,240.00 debited from A/c XX1234 on 05-11-26 to VPA msedcl@okaxis MSEDCL. UPI Ref 432198765432.",
            fixedMillis
        )
        assertTrue(res is ParseOutcome.Debit)
        val p = (res as ParseOutcome.Debit).payment
        assertEquals(1240.0, p.amount, 0.01)
        assertEquals("MSEDCL", p.payeeRaw)
        assertEquals(PaymentMethod.upi, p.method)
        assertEquals("432198765432", p.reference)
        assertEquals("1234", p.accountLast4)
        assertTrue(p.timestamp.startsWith("2026-11-05"))
        assertTrue(p.timestamp.endsWith("+05:30"))
    }

    @Test
    fun parsesSbiUpiDebit() {
        val res = SmsParser.parse(
            "SBIUPI",
            "Dear UPI user A/C X5678 debited by 500.0 on date 28Nov26 trf to Rahul Sharma Refno 633219845123.",
            fixedMillis
        )
        assertTrue(res is ParseOutcome.Debit)
        val p = (res as ParseOutcome.Debit).payment
        assertEquals(500.0, p.amount, 0.01)
        assertEquals("Rahul Sharma", p.payeeRaw)
        assertEquals(PaymentMethod.upi, p.method)
        assertEquals("633219845123", p.reference)
    }

    @Test
    fun parsesIciciCardDebit() {
        val res = SmsParser.parse(
            "ICICIB",
            "INR 850.50 spent on ICICI Bank Card ending 4321 at Fresh Mart on 24/11/2026 14:20. Txn ID TXN889911.",
            fixedMillis
        )
        assertTrue(res is ParseOutcome.Debit)
        val p = (res as ParseOutcome.Debit).payment
        assertEquals(850.5, p.amount, 0.01)
        assertEquals("Fresh Mart", p.payeeRaw)
        assertEquals(PaymentMethod.card, p.method)
        assertEquals("4321", p.accountLast4)
        assertEquals("TXN889911", p.reference)
        assertEquals("2026-11-24T14:20:00+05:30", p.timestamp)
    }

    @Test
    fun parsesAxisBankTransferDebit() {
        val res = SmsParser.parse(
            "AXISBK",
            "INR 2,500.00 debited from A/c no. XX9012 on 26-11-2026. Info: UPI/9876543210/Apollo Medical.",
            fixedMillis
        )
        assertTrue(res is ParseOutcome.Debit)
        val p = (res as ParseOutcome.Debit).payment
        assertEquals(2500.0, p.amount, 0.01)
        assertEquals("Apollo Medical", p.payeeRaw)
        assertEquals(PaymentMethod.upi, p.method)
        assertEquals("9012", p.accountLast4)
    }

    @Test
    fun parsesKotakBankDebitWithoutUpi() {
        val res = SmsParser.parse(
            "KOTAKB",
            "Rs 3,200 debited from a/c *3344 on 20-11-26 paid to City Hospital. Ref No 5544332211.",
            fixedMillis
        )
        assertTrue(res is ParseOutcome.Debit)
        val p = (res as ParseOutcome.Debit).payment
        assertEquals(3200.0, p.amount, 0.01)
        assertEquals("City Hospital", p.payeeRaw)
        assertEquals(PaymentMethod.bank, p.method)
        assertEquals("3344", p.accountLast4)
    }

    @Test
    fun parsesPaytmDebit() {
        val res = SmsParser.parse(
            "PAYTMB",
            "Paid ₹150 to Tea Stall via Paytm UPI. UPI Ref No 112233445566.",
            fixedMillis
        )
        assertTrue(res is ParseOutcome.Debit)
        val p = (res as ParseOutcome.Debit).payment
        assertEquals(150.0, p.amount, 0.01)
        assertEquals("Tea Stall", p.payeeRaw)
        assertEquals(PaymentMethod.upi, p.method)
    }

    @Test
    fun parsesPhonePeDebitWithVpaFallback() {
        val res = SmsParser.parse(
            "PHONEPE",
            "Sent Rs. 420.00 to kirana@ybl using PhonePe UPI. RRN 778899001122.",
            fixedMillis
        )
        assertTrue(res is ParseOutcome.Debit)
        val p = (res as ParseOutcome.Debit).payment
        assertEquals(420.0, p.amount, 0.01)
        assertEquals("kirana@ybl", p.payeeRaw)
        assertEquals(PaymentMethod.upi, p.method)
        assertEquals("778899001122", p.reference)
    }

    @Test
    fun parsesGpayDebitWithoutExplicitDateUsingReceivedTimestamp() {
        val res = SmsParser.parse(
            "GPAY",
            "You paid Rs 90 to Auto Driver via Google Pay UPI.",
            fixedMillis
        )
        assertTrue(res is ParseOutcome.Debit)
        val p = (res as ParseOutcome.Debit).payment
        assertEquals(90.0, p.amount, 0.01)
        assertEquals("Auto Driver", p.payeeRaw)
        assertTrue(p.timestamp.endsWith("+05:30"))
    }

    @Test
    fun parsesAtmWithdrawnAsBankDebit() {
        val res = SmsParser.parse(
            "PNBSMS",
            "Rs. 2,000.00 withdrawn from A/c XX7788 at SBI ATM on 27-11-26.",
            fixedMillis
        )
        assertTrue(res is ParseOutcome.Debit)
        val p = (res as ParseOutcome.Debit).payment
        assertEquals(2000.0, p.amount, 0.01)
        assertEquals(PaymentMethod.bank, p.method)
        assertEquals("7788", p.accountLast4)
    }

    @Test
    fun ignoresCreditSms() {
        val res = SmsParser.parse(
            "HDFCBK",
            "Rs 5,000.00 credited to A/c XX1234 on 27-11-26 by NEFT. Ref 998877.",
            fixedMillis
        )
        assertEquals(ParseOutcome.Ignored, res)
    }

    @Test
    fun ignoresRefundSms() {
        val res = SmsParser.parse(
            "AMZPAY",
            "Refund of Rs. 349.00 has been credited to your Amazon Pay balance.",
            fixedMillis
        )
        assertEquals(ParseOutcome.Ignored, res)
    }

    @Test
    fun ignoresOtpSms() {
        val res = SmsParser.parse(
            "HDFCBK",
            "Your OTP for transaction of Rs. 500 is 482910. Do not share with anyone.",
            fixedMillis
        )
        assertEquals(ParseOutcome.Ignored, res)
    }

    @Test
    fun ignoresPromoSms() {
        val res = SmsParser.parse(
            "AXISBK",
            "Exclusive offer! Get flat 20% cashback on spending Rs. 1000. Apply now.",
            fixedMillis
        )
        assertEquals(ParseOutcome.Ignored, res)
    }

    @Test
    fun ignoresBalanceOnlyAlert() {
        val res = SmsParser.parse(
            "SBIINB",
            "Your A/c XX1234 Avl Bal is Rs. 14,520.00 as on 28-11-26.",
            fixedMillis
        )
        assertEquals(ParseOutcome.Ignored, res)
    }

    @Test
    fun ignoresEmiDueReminder() {
        val res = SmsParser.parse(
            "ICICIB",
            "Reminder: Your EMI due on 05-12-26 for Rs. 4,500.00. Keep sufficient balance.",
            fixedMillis
        )
        assertEquals(ParseOutcome.Ignored, res)
    }

    @Test
    fun marksMalformedDebitWithoutAmountAndChecksDedupeKey() {
        val malformed = SmsParser.parse(
            "HDFCBK",
            "Your A/c XX1234 was debited today. Check statement for details.",
            fixedMillis
        )
        assertEquals(ParseOutcome.Malformed, malformed)

        val d1 = SmsParser.parse("GPAY", "Paid Rs 250 to Milkman via UPI.", 1795860010000L) as ParseOutcome.Debit
        val d2 = SmsParser.parse("GPAY", "Paid Rs 250 to Milkman via UPI.", 1795860020000L) as ParseOutcome.Debit
        assertEquals(d1.payment.dedupeKey(), d2.payment.dedupeKey())
        assertNotEquals("", d1.payment.dedupeKey())
    }

    @Test
    fun parsesIciciBankCreditedPayeeAndUpiColonRefIgnoringSmsBlockNumber() {
        val res = SmsParser.parse(
            "ICICIB",
            "ICICI Bank Acct XX999 debited for Rs 1250.00 on 23-Nov-26; Rohan Verma  credited. UPI:998877665544. Call 18002662 for dispute. SMS BLOCK 999 to 9876543210.",
            fixedMillis
        )
        assertTrue(res is ParseOutcome.Debit)
        val p = (res as ParseOutcome.Debit).payment
        assertEquals(1250.0, p.amount, 0.01)
        assertEquals("Rohan Verma", p.payeeRaw)
        assertEquals(PaymentMethod.upi, p.method)
        assertEquals("998877665544", p.reference)
        assertEquals("999", p.accountLast4)
        assertTrue(p.timestamp.startsWith("2026-11-23"))
    }
}
