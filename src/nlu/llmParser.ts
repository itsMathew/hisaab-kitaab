import { config } from '../config';
import { isSupportedLanguage } from '../i18n/types';
import { resolveDateRange } from './dates';
import { detectScriptLanguage, Intent, normalizePayeeAlias, ParsedQuery } from './ruleParser';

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

const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';
const DEFAULT_SARVAM_CHAT_MODEL = 'sarvam-105b-conversations';
const SARVAM_CHAT_ENDPOINT = 'https://api.sarvam.ai/v1/chat/completions';

const SYSTEM_INSTRUCTION = [
  'Extract intent and slots for a personal payment ledger (English, Hindi, Marathi, Malayalam, or Hinglish).',
  'Return ONLY a JSON object with keys:',
  '- intent: one of log_cash, check_payment, total_spent, breakdown, confirm_yes, confirm_no, change_language, unknown',
  '- amount: integer or null',
  '- payee: string or null',
  '- datePhrase: one of today, yesterday, last_week, this_month, or null',
  '- targetLanguage: one of hi, en, mr, ml, or null',
].join('\n');

export function buildGeminiEndpoint(apiKey: string, model = DEFAULT_GEMINI_MODEL): string {
  const chosenModel = process.env.GEMINI_MODEL?.trim() || model;
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
}

function parseJsonSlots(rawJsonText: string, originalText: string, now: Date): ParsedQuery | null {
  try {
    // Strip optional markdown code fences if a model wraps JSON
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
    const rawPayee = typeof parsed.payee === 'string' && parsed.payee.trim() ? parsed.payee.trim() : null;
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

async function callGemini(
  text: string,
  apiKey: string,
  now: Date,
  fetchFn: typeof fetch
): Promise<ParsedQuery | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetchFn(buildGeminiEndpoint(apiKey), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: `${SYSTEM_INSTRUCTION}\n\nUser message: ${text}` }],
          },
        ],
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json',
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) return null;

    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const content = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    return content ? parseJsonSlots(content, text, now) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function callSarvamChat(
  text: string,
  apiKey: string,
  now: Date,
  fetchFn: typeof fetch
): Promise<ParsedQuery | null> {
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
    // console.log('Sarvam response status:', response.status, response.body);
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

export async function parseWithLlm(
  text: string,
  now = new Date(),
  options?: {
    geminiApiKey?: string;
    sarvamApiKey?: string;
    fetchFn?: typeof fetch;
  }
): Promise<ParsedQuery | null> {
  const geminiKey = (options?.geminiApiKey ?? config.llmApiKey).trim();
  const sarvamKey = (options?.sarvamApiKey ?? config.sarvamApiKey).trim();
  const fetchFn = options?.fetchFn ?? fetch;

  if (geminiKey) {
    const geminiRes = await callGemini(text, geminiKey, now, fetchFn);
    if (geminiRes) return geminiRes;
  }

  if (sarvamKey) {
    const sarvamRes = await callSarvamChat(text, sarvamKey, now, fetchFn);
    if (sarvamRes) return sarvamRes;
  }

  return null;
}
