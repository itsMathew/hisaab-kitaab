import { PaymentMethod } from '../db';
import { formatIsoDate } from './dates';

export interface ParsedSmsDebit {
  type: 'debit';
  amount: number;
  payee: string;
  method: PaymentMethod;
  date: string;
  reference: string | null;
  last4: string | null;
}

export interface IgnoredSms {
  type: 'ignored';
  reason: 'empty' | 'otp' | 'promotion' | 'credit' | 'not_a_debit';
}

export type SmsParseResult = ParsedSmsDebit | IgnoredSms;

const MONTHS: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

function parseSmsDate(text: string, now: Date): string {
  // DD-MMM-YY or DD-MMM-YYYY (e.g. 27-Nov-26 or 27-Nov-2026)
  const dmyAlpha = text.match(/\b(\d{1,2})[-/\s]([A-Za-z]{3})[-/\s](\d{2,4})\b/);
  if (dmyAlpha) {
    const day = Number(dmyAlpha[1]);
    const month = MONTHS[dmyAlpha[2].toLowerCase()];
    const rawYear = Number(dmyAlpha[3]);
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    if (month !== undefined && day >= 1 && day <= 31) {
      return formatIsoDate(new Date(year, month, day));
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD-MM-YY
  const dmyNum = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/);
  if (dmyNum) {
    const day = Number(dmyNum[1]);
    const month = Number(dmyNum[2]) - 1;
    const rawYear = Number(dmyNum[3]);
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      return formatIsoDate(new Date(year, month, day));
    }
  }

  // YYYY-MM-DD
  const isoMatch = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  return formatIsoDate(now);
}

function extractAmount(text: string): number | null {
  const match = text.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (!match) return null;
  const num = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
}

function extractReference(text: string): string | null {
  const patterns = [
    /(?:upi\s*ref(?:\s*no)?|ref(?:\s*no|\s*#|erence)?|utr(?:\s*no)?|rrn|txn\s*id|upi)[:.\s#-]+([A-Za-z0-9]{6,30})/i,
    /\bUPI\/([0-9]{6,20})/i,
  ];
  for (const regex of patterns) {
    const m = text.match(regex);
    if (m && m[1]) {
      return m[1].trim();
    }
  }
  return null;
}

function extractLast4(text: string): string | null {
  const m = text.match(/(?:a\/c|acct|account|card)(?:\s*(?:no\.?|ending|with))?[\s:]*[xX*]*(\d{3,4})\b/i);
  return m ? m[1] : null;
}

function extractPayee(text: string): string {
  // Check VPA (e.g. rahul@okicici)
  const vpaMatch = text.match(/\b([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+)\b/);

  const namedPatterns = [
    /\bInfo:\s*UPI\/[0-9]+\/([A-Za-z0-9 .&'_-]{2,40})/i,
    /(?:to\s+VPA\s+[a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\s+)([A-Za-z][A-Za-z0-9 .&'-]{1,40}?)(?=\s+(?:on|ref|utr|upi|avl|not\s+you|$))/i,
    /[;,]\s*([A-Za-z][A-Za-z0-9 .&'_-]{1,40}?)\s+credited\b/i,
    /\b(?:paid\s+to|sent\s+to|transferred\s+to|to|at)\s+([A-Za-z][A-Za-z0-9 .&'_-]{1,40}?)(?=\s+(?:on|via|ref|utr|upi|avl|bal|if\s+not|not\s+you|\(|$)|[.,;])/i,
  ];

  for (const regex of namedPatterns) {
    const m = text.match(regex);
    if (m && m[1]) {
      const candidate = m[1].trim().replace(/\s+/g, ' ').replace(/[.,;]+$/, '');
      if (candidate && !/^\d+$/.test(candidate) && !/^(a\/c|acct|account|vpa|upi)$/i.test(candidate)) {
        return candidate;
      }
    }
  }

  if (vpaMatch) {
    return vpaMatch[1];
  }

  return 'Unknown Merchant';
}

export function parseBankSms(rawText: string, now = new Date()): SmsParseResult {
  const text = rawText.trim();
  if (!text) {
    return { type: 'ignored', reason: 'empty' };
  }

  const lower = text.toLowerCase();

  // 1. Ignore OTPs
  if (
    /\b(otp|one\s+time\s+password|verification\s+code|do\s+not\s+share|valid\s+for\s+\d+\s+min)\b/i.test(
      lower
    )
  ) {
    return { type: 'ignored', reason: 'otp' };
  }

  // 2. Ignore promotions / offers
  if (
    /\b(cashback|pre-approved|apply\s+now|win\s+up\s+to|discount|flat\s+\d+%|exclusive\s+offer|loan\s+offer|credit\s+limit\s+increase|click\s+here)\b/i.test(
      lower
    )
  ) {
    return { type: 'ignored', reason: 'promotion' };
  }

  // 3. Ignore credits / refunds
  if (
    /\b(credited|received|deposited|refund|cashback\s+credited|cr\.?\s+to)\b/i.test(lower) &&
    !/\b(debited|spent|paid|withdrawn)\b/i.test(lower)
  ) {
    return { type: 'ignored', reason: 'credit' };
  }

  // 4. Must have a debit cue
  const isDebit =
    /\b(debited|spent|paid|sent|withdrawn|deducted|purchase|dr\.?\s+from|txn\s+of)\b/i.test(lower);
  if (!isDebit) {
    return { type: 'ignored', reason: 'not_a_debit' };
  }

  const amount = extractAmount(text);
  if (amount === null) {
    return { type: 'ignored', reason: 'not_a_debit' };
  }

  const method: PaymentMethod = /\bupi\b|@/i.test(text) ? 'upi' : 'bank';
  const payee = extractPayee(text);
  const date = parseSmsDate(text, now);
  const reference = extractReference(text);
  const last4 = extractLast4(text);

  return {
    type: 'debit',
    amount,
    payee,
    method,
    date,
    reference,
    last4,
  };
}
