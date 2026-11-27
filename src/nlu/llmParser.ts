import { config } from '../config';
import { isSupportedLanguage } from '../i18n/types';
import { resolveDateRange } from './dates';
import { detectScriptLanguage, extractPayee, Intent, normalizePayeeAlias, ParsedQuery } from './ruleParser';

const VALID_INTENTS = new Set<Intent>([
  'log_cash',
  'check_payment',
  'total_spent',
  'breakdown',
  'confirm_yes',
  'confirm_no',
  'change_language',
  'unknown',
]);

const DEFAULT_SARVAM_CHAT_MODEL = 'sarvam-105b-conversations';
const SARVAM_CHAT_ENDPOINT = 'https://api.sarvam.ai/v1/chat/completions';

const SYSTEM_INSTRUCTION = [
  'Extract intent and slots for a personal payment ledger (English, Hindi, Marathi, Malayalam, or Hinglish).',
  'IMPORTANT: Always translate and normalize "payee" into simple canonical English (e.g., "pani bill" or "पानी बिल" -> "water bill", "light bill" or "बिजली बिल" -> "electricity bill", "राहुल" -> "Rahul", "दवाई" -> "medical shop", "किराना" -> "groceries").',
  'Return ONLY a JSON object with keys:',
  '- intent: one of log_cash, check_payment, total_spent, breakdown, confirm_yes, confirm_no, change_language, unknown',
  '- amount: integer or null',
  '- payee: canonical English person, shop, or bill name, or null if none',
  '- datePhrase: one of today, yesterday, last_week, this_month, or null',
  '- targetLanguage: one of hi, en, mr, ml, or null (only for change_language intent)',
].join('\n');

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
      !/^(null|none|n\/a|unknown)$/i.test(parsed.payee.trim())
        ? parsed.payee.trim()
        : extractPayee(originalText);
    const payee = rawPayee ? normalizePayeeAlias(rawPayee) : null;
    const datePhrase = typeof parsed.datePhrase === 'string' ? parsed.datePhrase : '';
    const dateRange = datePhrase ? resolveDateRange(datePhrase.replace('_', ' '), now) : null;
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
  }
): Promise<ParsedQuery | null> {
  const apiKey = (options?.sarvamApiKey ?? (config.llmApiKey || config.sarvamApiKey)).trim();
  if (!apiKey) {
    return null;
  }

  const fetchFn = options?.fetchFn ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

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
          { role: 'system', content: SYSTEM_INSTRUCTION },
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
