import { config } from '../config';
import { isSupportedLanguage } from '../i18n/types';
import { formatIsoDate, resolveDateRange, ResolvedDateRange } from './dates';
import { detectScriptLanguage, Intent, normalizePayeeAlias, ParsedQuery } from './ruleParser';

const VALID_INTENTS = new Set<Intent>([
  'log_cash',
  'check_payment',
  'total_spent',
  'breakdown',
  'confirm_yes',
  'confirm_no',
  'change_language',
  'pair_device',
  'greeting',
  'unknown',
]);

const DEFAULT_SARVAM_CHAT_MODEL = 'sarvam-105b-conversations';
const SARVAM_CHAT_ENDPOINT = 'https://api.sarvam.ai/v1/chat/completions';

const SYSTEM_INSTRUCTION = [
  'Extract intent and slots for a personal payment ledger (English, Hindi, Marathi, Malayalam, or Hinglish).',
  'IMPORTANT: Always translate and normalize "payee" into simple canonical English (e.g., "pani bill" or "पानी बिल" -> "water bill", "light bill" or "बिजली बिल" -> "electricity bill", "राहुल" -> "Rahul", "दवाई" -> "medical shop", "किराना" -> "groceries").',
  'If "Known payees in user\'s ledger" are provided and the user clearly refers to one of them (even across scripts or slight spelling differences like "मैथ्यू" -> "Mathew"), return that exact payee name.',
  'IMPORTANT: Greetings like "Hi", "Hello", "Hey", "Namaste" are intent "greeting" (NEVER "change_language" to "hi"). Only use "change_language" when the user explicitly names a language or asks to switch language.',
  'Return ONLY a JSON object with keys:',
  '- intent: one of log_cash, check_payment, total_spent, breakdown, confirm_yes, confirm_no, change_language, pair_device, greeting, unknown',
  '- amount: integer or null',
  '- payee: canonical English person, shop, or bill name, or null if none (words like "anyone", "someone", "koi" mean all payees -> set payee to null)',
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
      payee?: unknown;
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
    const rawPayee =
      typeof parsed.payee === 'string' &&
      parsed.payee.trim() &&
      !/^(null|none|n\/a|unknown|anyone|anybody|someone|somebody|koi|kisiko)$/i.test(
        parsed.payee.trim()
      )
        ? parsed.payee.trim()
        : null;
    const payee = rawPayee ? normalizePayeeAlias(rawPayee) : null;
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
      payee,
      dateRange,
      targetLanguage,
      detectedScriptLanguage: detectScriptLanguage(originalText),
      isFollowUp: parsed.isFollowUp === true,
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
