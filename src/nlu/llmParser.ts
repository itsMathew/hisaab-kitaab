import { config } from '../config';
import { isSupportedLanguage } from '../i18n/types';
import { formatIsoDate, resolveDateRange, ResolvedDateRange } from './dates';
import {
  detectScriptLanguage,
  extractPayee,
  hasOpenEndedPayeePhrase,
  Intent,
  normalizePayeeAlias,
  ParsedQuery,
} from './ruleParser';

const VALID_INTENTS = new Set<Intent>([
  'log_cash',
  'check_payment',
  'list_payments',
  'total_spent',
  'breakdown',
  'edit_payment',
  'delete_payment',
  'confirm_yes',
  'confirm_no',
  'change_language',
  'pair_device',
  'greeting',
  'unknown',
]);

const GENERIC_NON_PAYEES = new Set([
  'anyone',
  'anybody',
  'someone',
  'somebody',
  'everyone',
  'everybody',
  'people',
  'person',
  'money',
  'all',
  'koi',
  'kisi',
  'kisko',
  'kisiko',
]);

const DEFAULT_SARVAM_CHAT_MODEL = 'sarvam-105b-conversations';
const SARVAM_CHAT_ENDPOINT = 'https://api.sarvam.ai/v1/chat/completions';

const SYSTEM_INSTRUCTION = [
  'Extract intent and slots for a personal payment ledger (English, Hindi, Marathi, Malayalam, or Hinglish).',
  'IMPORTANT: Always translate and normalize "payee" into simple canonical English (e.g., "pani bill" or "पानी बिल" -> "water bill", "light bill" or "बिजली बिल" -> "electricity bill", "राहुल" -> "Rahul", "दवाई" -> "medical shop", "किराना" -> "groceries").',
  'IMPORTANT: Use "log_cash" whenever the user states they paid, gave, or sent money to someone (e.g., "I paid Sunita 700 rupees today", "I gave Rahul 500"), even if the word "cash" is not mentioned. Only use "check_payment" when they are asking a question (e.g., "Did I pay Rahul?").',
  'IMPORTANT: Use "edit_payment" when the user wants to correct/edit/update a payment amount (e.g., "I want to make a correction I paid Sunita 500 not 700" -> amount: 500, oldAmount: 700). Use "delete_payment" when they want to delete/remove/undo a payment.',
  'IMPORTANT: For open-ended queries about "anyone", "someone", "everyone", "who all", "koi", "kisi ko", "money" (e.g., "did I send money to anyone today?", "who all did I pay today?"), NEVER put "anyone" or "money" in "payee" — set "payee" to null, "openEndedPayee" to true, and use intent "list_payments".',
  'If "Known payees in user\'s ledger" are provided and the user clearly refers to one of them (even across scripts or slight spelling differences like "मैथ्यू" -> "Mathew"), return that exact payee name.',
  'IMPORTANT: Greetings like "Hi", "Hello", "Hey", "Namaste" are intent "greeting" (NEVER "change_language" to "hi"). Only use "change_language" when the user explicitly names a language or asks to switch language.',
  'Return ONLY a JSON object with keys:',
  '- intent: one of log_cash, check_payment, list_payments, total_spent, breakdown, edit_payment, delete_payment, confirm_yes, confirm_no, change_language, pair_device, greeting, unknown',
  '- amount: integer or null (for edit_payment, this is the NEW corrected amount)',
  '- oldAmount: integer or null (for edit_payment, the OLD wrong amount if mentioned)',
  '- payee: canonical English person, shop, or bill name, or null if none/open-ended',
  '- openEndedPayee: boolean (true if asking about "anyone", "who all", "everyone", "koi", "kisko", etc., else false)',
  '- datePhrase: short label like today, yesterday, last_week, this_month, last_month, or month name (e.g. "October", "November 2026", "last 15 days"), or null',
  '- dateFrom: YYYY-MM-DD start date if a date/month/duration is mentioned, or null',
  '- dateTo: YYYY-MM-DD end date if a date/month/duration is mentioned, or null',
  '- isFollowUp: boolean (true ONLY if the user is clearly continuing the previous question without naming a new payee/amount, e.g. "how much?" or "last week?"; false for fresh questions or "anyone" queries)',
  '- targetLanguage: one of hi, en, mr, ml, or null (only for change_language intent)',
].join('\n');

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface NluContext {
  lastPayee?: string | null;
  lastDateFrom?: string | null;
  lastDateTo?: string | null;
  knownPayees?: string[];
}

function parseJsonSlots(rawJsonText: string, originalText: string, now: Date): ParsedQuery | null {
  try {
    const cleaned = rawJsonText
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '');
    const parsed = JSON.parse(cleaned) as {
      intent?: unknown;
      amount?: unknown;
      oldAmount?: unknown;
      payee?: unknown;
      openEndedPayee?: unknown;
      datePhrase?: unknown;
      dateFrom?: unknown;
      dateTo?: unknown;
      isFollowUp?: unknown;
      targetLanguage?: unknown;
    };

    const intent =
      typeof parsed.intent === 'string' && VALID_INTENTS.has(parsed.intent as Intent)
        ? (parsed.intent as Intent)
        : 'unknown';
    const amount =
      typeof parsed.amount === 'number' && Number.isFinite(parsed.amount)
        ? Math.round(parsed.amount)
        : null;
    const oldAmount =
      typeof parsed.oldAmount === 'number' && Number.isFinite(parsed.oldAmount)
        ? Math.round(parsed.oldAmount)
        : null;
    const rawPayee =
      typeof parsed.payee === 'string' &&
      parsed.payee.trim() &&
      !/^(null|none|n\/a|unknown|anyone|anybody|someone|somebody|koi|kisiko)$/i.test(
        parsed.payee.trim()
      )
        ? parsed.payee.trim()
        : extractPayee(originalText);
    const normalizedPayee = rawPayee ? normalizePayeeAlias(rawPayee) : null;
    const payee =
      normalizedPayee && !GENERIC_NON_PAYEES.has(normalizedPayee.toLowerCase())
        ? normalizedPayee
        : null;
    const isOpenEndedPayee =
      parsed.openEndedPayee === true ||
      intent === 'list_payments' ||
      (payee === null && hasOpenEndedPayeePhrase(originalText));
    const datePhrase =
      typeof parsed.datePhrase === 'string' && !/^(null|none)$/i.test(parsed.datePhrase.trim())
        ? parsed.datePhrase.trim()
        : '';

    let dateRange: ResolvedDateRange | null = null;
    if (
      typeof parsed.dateFrom === 'string' &&
      typeof parsed.dateTo === 'string' &&
      ISO_DATE_RE.test(parsed.dateFrom) &&
      ISO_DATE_RE.test(parsed.dateTo)
    ) {
      dateRange = {
        from: parsed.dateFrom,
        to: parsed.dateTo,
        label: datePhrase || `${parsed.dateFrom} to ${parsed.dateTo}`,
      };
    } else if (datePhrase) {
      dateRange = resolveDateRange(datePhrase.replace(/_/g, ' '), now);
    }

    const targetLanguage =
      typeof parsed.targetLanguage === 'string' && isSupportedLanguage(parsed.targetLanguage)
        ? parsed.targetLanguage
        : null;

    return {
      intent,
      amount,
      oldAmount,
      payee,
      dateRange,
      targetLanguage,
      detectedScriptLanguage: detectScriptLanguage(originalText),
      isOpenEndedPayee,
      isFollowUp: parsed.isFollowUp === true && !isOpenEndedPayee,
    };
  } catch {
    return null;
  }
}

export async function parseWithLlm(
  text: string,
  now = new Date(),
  options?: {
    sarvamApiKey?: string;
    fetchFn?: typeof fetch;
    context?: NluContext;
  }
): Promise<ParsedQuery | null> {
  const apiKey = (options?.sarvamApiKey ?? (config.llmApiKey || config.sarvamApiKey)).trim();
  if (!apiKey) {
    return null;
  }

  const fetchFn = options?.fetchFn ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  const ctxLines = [`Today's date is ${formatIsoDate(now)}.`];
  if (options?.context?.knownPayees && options.context.knownPayees.length > 0) {
    ctxLines.push(
      `Known payees in user's ledger: ${JSON.stringify(options.context.knownPayees)}.`
    );
  }
  if (options?.context?.lastPayee || options?.context?.lastDateFrom) {
    ctxLines.push(
      `Previous context: lastPayee=${options.context.lastPayee ?? 'none'}, lastDateFrom=${options.context.lastDateFrom ?? 'none'}, lastDateTo=${options.context.lastDateTo ?? 'none'}.`
    );
  }

  try {
    const response = await fetchFn(SARVAM_CHAT_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-subscription-key': apiKey,
      },
      body: JSON.stringify({
        model: process.env.SARVAM_CHAT_MODEL?.trim() || DEFAULT_SARVAM_CHAT_MODEL,
        temperature: 0,
        max_tokens: 256,
        messages: [
          { role: 'system', content: `${SYSTEM_INSTRUCTION}\n${ctxLines.join('\n')}` },
          { role: 'user', content: text },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) return null;

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    return content ? parseJsonSlots(content, text, now) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
