import { Language } from '../i18n/types';
import { ResolvedDateRange, resolveDateRange } from './dates';
import { parseNumberAmount } from './numberWords';

export type Intent =
  | 'log_cash'
  | 'check_payment'
  | 'list_payments'
  | 'total_spent'
  | 'breakdown'
  | 'edit_payment'
  | 'delete_payment'
  | 'confirm_yes'
  | 'confirm_no'
  | 'change_language'
  | 'pair_device'
  | 'greeting'
  | 'unknown';

export interface ParsedQuery {
  intent: Intent;
  amount: number | null;
  oldAmount?: number | null;
  payee: string | null;
  dateRange: ResolvedDateRange | null;
  targetLanguage: Language | null;
  detectedScriptLanguage: Language | null;
  isOpenEndedPayee?: boolean;
  isFollowUp?: boolean;
}

const KNOWN_PAYEE_ALIASES: Array<{ pattern: RegExp; canonical: string }> = [
  { pattern: /\b(electricity\s*bill|light\s*bill|power\s*bill|bijli(\s*ka)?\s*bill|bijli|bescom|msedcl)\b/i, canonical: 'electricity bill' },
  { pattern: /(बिजली(\s*का)?\s*बिल|लाइट\s*बिल|बीजली|वीज\s*बिल|കറന്റ്\s*ബിൽ|വൈദ്യുതി\s*ബിൽ)/, canonical: 'electricity bill' },
  { pattern: /\b(water\s*bill|pani(\s*ka)?\s*bill|paani(\s*ka)?\s*bill)\b/i, canonical: 'water bill' },
  { pattern: /(पानी(\s*का)?\s*बिल|पाणी(\s*चे)?\s*बिल|വെള്ളം\s*ബിൽ)/, canonical: 'water bill' },
  { pattern: /\b(medical\s*shop|medicine|pharmacy|chemist|dawai|dava|apollo)\b/i, canonical: 'medical shop' },
  { pattern: /(मेडिकल|दवाई|दवा|औषध|മരുന്ന്)/, canonical: 'medical shop' },
  { pattern: /\b(groceries|grocery|sabzi|kirana|rashan|fresh\s*mart)\b/i, canonical: 'groceries' },
  { pattern: /(किराना|राशन|सब्जी|सब्ज़ी|भाजी|പലചരക്ക്)/, canonical: 'groceries' },
  { pattern: /\b(rahul)\b/i, canonical: 'Rahul' },
  { pattern: /(राहुल|രാഹുൽ)/, canonical: 'Rahul' },
  { pattern: /\b(sunita|didi|maid)\b/i, canonical: 'Sunita' },
  { pattern: /(सुनीता|സുനിത)/, canonical: 'Sunita' },
];

export function detectScriptLanguage(text: string): Language | null {
  if (/[\u0D00-\u0D7F]/.test(text)) {
    return 'ml';
  }
  if (/[\u0900-\u097F]/.test(text)) {
    // Devanagari could be Hindi or Marathi; caller resolves using saved preference.
    return 'hi';
  }
  if (/[a-zA-Z]/.test(text)) {
    // If it contains clear Hinglish markers, don't force English over saved Hindi preference
    if (/\b(maine|ko|diye|diya|kitna|kahan|gaye|bhara|haan|nahi|aaj|kal|mahine|hafte|hazaar|sau)\b/i.test(text)) {
      return null;
    }
    return 'en';
  }
  return null;
}

export function detectLanguageSwitch(text: string): Language | null {
  const lower = text.trim().toLowerCase();
  if (/^(hindi|हिन्दी|हिंदी)$/i.test(lower) || /\b(speak|reply|talk|change|switch)\b.*\bhindi\b/i.test(lower) || text.includes('हिन्दी में') || text.includes('हिंदी में')) {
    return 'hi';
  }
  if (/^(english|अंग्रेजी|अंग्रेज़ी)$/i.test(lower) || /\b(speak|reply|talk|change|switch)\b.*\benglish\b/i.test(lower) || text.includes('अंग्रेजी में')) {
    return 'en';
  }
  if (/^(marathi|मराठी)$/i.test(lower) || /\b(speak|reply|talk|change|switch)\b.*\bmarathi\b/i.test(lower) || text.includes('मराठी')) {
    return 'mr';
  }
  if (/^(malayalam|മലയാളം)$/i.test(lower) || /\b(speak|reply|talk|change|switch)\b.*\bmalayalam\b/i.test(lower) || text.includes('മലയാളം')) {
    return 'ml';
  }
  return null;
}

export function normalizePayeeAlias(payee: string): string {
  const trimmed = payee.trim();
  // Preserve multi-word full names (e.g. "Sunita Devi", "Fresh Mart Groceries", "Rahul Sharma")
  // while still normalizing single-word / non-English / bill aliases.
  if (/\s+/.test(trimmed) && !/\b(bill|बिल्ल|बिल|ബിൽ|shop|दवाई|किराना)\b/i.test(trimmed)) {
    return trimmed;
  }
  for (const alias of KNOWN_PAYEE_ALIASES) {
    if (alias.pattern.test(trimmed)) {
      return alias.canonical;
    }
  }
  return trimmed;
}

export function hasOpenEndedPayeePhrase(text: string): boolean {
  const trimmed = text.trim();
  if (
    /\b(anyone|anybody|someone|somebody|everyone|everybody|who\s+all|whom\s+all|all\s+payments?|all\s+payees?)\b/i.test(
      trimmed
    ) ||
    /\bwho\b.*\b(paid|pay|sent|send|gave|give)\b/i.test(trimmed) ||
    /\b(paid|pay|sent|send|gave|give)\b.*\bwho\b/i.test(trimmed) ||
    /\b(koi|kisi(\s*ko)?|kisko|kis\s*kis(\s*ko)?|sab(\s*ko)?|sabko|kaun(\s*kaun)?)\b/i.test(
      trimmed
    ) ||
    /(कोई|किसी(\s*को)?|किसको|किस[\s-]*किस(\s*को)?|सब(\s*को)?|सबको|कौन[\s-]*कौन)/.test(
      trimmed
    ) ||
    /(कोणाला|कोणा[\s-]*कोणाला|कुणाला|सगळ्यांना)/.test(trimmed) ||
    /(ആർക്കെങ്കിലും|ആരെയെങ്കിലും|ആർക്കൊക്കെ|എല്ലാവർക്കും)/.test(trimmed)
  ) {
    return true;
  }
  return false;
}

export function extractPayee(text: string): string | null {
  for (const alias of KNOWN_PAYEE_ALIASES) {
    if (alias.pattern.test(text)) {
      return alias.canonical;
    }
  }

  // English/Hinglish "<thing> bill" pattern (e.g. "gas bill", "pani bill", "water bill")
  const billMatch = text.match(/\b([a-zA-Z]{2,20}\s+bill)\b/i);
  if (billMatch && billMatch[1]) {
    return billMatch[1].trim();
  }

  // Hindi "<thing> बिल" pattern (e.g. "पानी बिल", "गैस बिल")
  const hiBillMatch = text.match(/([\u0900-\u097F]{2,20}(?:\s+का)?\s+बिल)/);
  if (hiBillMatch && hiBillMatch[1]) {
    return hiBillMatch[1].trim();
  }

  // English patterns: "pay Rahul 500", "gave Sunita 700", "paid to Amit", "delete Rahul 500"
  const enPatterns = [
    /\b(?:pay|paid|gave|give|sent|send|to|delete|remove|edit|update|change)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)/,
    /\b(?:pay|paid|gave|give|sent|send|delete|remove|edit|update|change)\s+([a-z]{3,20})\b/i,
    /\bto\s+([a-z]{3,20})\b/i,
  ];
  const stopWords = new Set([
    'today', 'yesterday', 'cash', 'rupees', 'rs', 'inr', 'this', 'last', 'latest',
    'recent', 'month', 'week', 'the', 'my', 'have', 'did', 'how', 'much', 'where', 'go',
    'transaction', 'entry', 'one', 'delete', 'remove', 'erase', 'undo',
    'edit', 'update', 'change', 'modify', 'correct', 'make',
    'anyone', 'anybody', 'someone', 'somebody', 'everyone', 'everybody', 'nobody',
    'all', 'people', 'person', 'money', 'amount', 'payment', 'payments',
    'paise', 'paisa', 'rupaye', 'koi', 'kisi', 'kisiko', 'kisko', 'sab',
    'sabko', 'kaun', 'whom', 'who',
    'कोई', 'किसी', 'किसको', 'किस', 'सब', 'सबको', 'कौन', 'पैसे', 'रुपये',
    'कोणाला', 'कुणाला',
  ]);

  for (const regex of enPatterns) {
    const match = text.match(regex);
    if (match && match[1]) {
      const candidate = match[1].trim();
      if (!stopWords.has(candidate.toLowerCase())) {
        return candidate;
      }
    }
  }

  // Hindi/Hinglish pattern: "<Name> ko" or "<Name> को"
  const hiKo = text.match(/([a-zA-Z\u0900-\u097F]{2,20})\s+(?:ko|को)\b/i);
  if (hiKo && hiKo[1] && !stopWords.has(hiKo[1].toLowerCase())) {
    return hiKo[1].trim();
  }

  return null;
}

function parseNumericToken(raw: string): number | null {
  const n = Number(raw.replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

function extractEditAmounts(text: string): { newAmount: number | null; oldAmount: number | null } {
  // e.g. "500 not 700" or "500 instead of 700"
  const newNotOld = text.match(/\b(\d[\d,]*)\s+(?:not|instead\s+of)\s+(\d[\d,]*)\b/i);
  if (newNotOld) {
    return {
      newAmount: parseNumericToken(newNotOld[1]),
      oldAmount: parseNumericToken(newNotOld[2]),
    };
  }

  // e.g. "not 700, 500" or "instead of 700 it was 500"
  const oldThenNew = text.match(
    /\b(?:not|instead\s+of)\s+(\d[\d,]*)[,\s]+(?:it\s+was|it's|its|actually|paid|gave|sent|make\s+it)?\s*(\d[\d,]*)\b/i
  );
  if (oldThenNew) {
    return {
      newAmount: parseNumericToken(oldThenNew[2]),
      oldAmount: parseNumericToken(oldThenNew[1]),
    };
  }

  // e.g. "change 700 to 500" or "from 700 to 500"
  const fromTo = text.match(/\b(?:from\s+)?(\d[\d,]*)\s+(?:to|->)\s+(\d[\d,]*)\b/i);
  if (fromTo) {
    return {
      newAmount: parseNumericToken(fromTo[2]),
      oldAmount: parseNumericToken(fromTo[1]),
    };
  }

  return { newAmount: parseNumberAmount(text), oldAmount: null };
}

export function parseWithRules(text: string, now = new Date()): ParsedQuery {
  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();
  const detectedScriptLanguage = detectScriptLanguage(trimmed);

  // 0. Greetings ("Hi", "Hello", "Namaste") — must not be confused with "hi" (Hindi)
  if (/^(hi|hii+|hello|hey|namaste|namaskar|नमस्ते|नमस्कार)[!.,\s]*$/i.test(trimmed)) {
    return {
      intent: 'greeting',
      amount: null,
      payee: null,
      dateRange: null,
      targetLanguage: null,
      detectedScriptLanguage,
    };
  }

  // 0b. Pair Android device ("pair", "pairing code", "link phone")
  if (
    /^(pair|pairing\s*code|link\s*(phone|app|device)|connect\s*(phone|app))$/i.test(trimmed) ||
    /(पेयरिंग\s*कोड|फोन\s*जोड़ें|पെയർ)/i.test(trimmed)
  ) {
    return {
      intent: 'pair_device',
      amount: null,
      payee: null,
      dateRange: null,
      targetLanguage: null,
      detectedScriptLanguage,
    };
  }

  // 1. Confirm yes / no
  if (
    /^(yes|y|yeah|yep|ok|okay|correct|right|sure|haan|han|ha|ji|sahi|theek|thik|हाँ|हां|जी|सही|ठीक|हो|होय|बरोबर|അതെ|ശരി)(\s+hai|\s+हैं|\s+आहे)?[.!]?$/i.test(
      lower
    )
  ) {
    return {
      intent: 'confirm_yes',
      amount: null,
      payee: null,
      dateRange: null,
      targetLanguage: null,
      detectedScriptLanguage,
    };
  }

  if (
    /^(no|n|nope|nah|wrong|cancel|nahi|nahin|na|mat|galat|नहीं|नही|ना|गलत|मत|नाही|नको|चुकीचे|അല്ല|വേണ്ട)[.!]?$/i.test(
      lower
    )
  ) {
    return {
      intent: 'confirm_no',
      amount: null,
      payee: null,
      dateRange: null,
      targetLanguage: null,
      detectedScriptLanguage,
    };
  }

  // 2. Change language
  const targetLanguage = detectLanguageSwitch(trimmed);
  if (targetLanguage) {
    return {
      intent: 'change_language',
      amount: null,
      payee: null,
      dateRange: null,
      targetLanguage,
      detectedScriptLanguage,
    };
  }

  const amount = parseNumberAmount(trimmed);
  const payee = extractPayee(trimmed);
  const dateRange = resolveDateRange(trimmed, now);
  const isOpenEndedPayee = payee === null && hasOpenEndedPayeePhrase(trimmed);

  // 3a. Edit / correction ("i want to make a correction i paid sunita 500 not 700", "change Rahul payment to 600")
  const hasEditCue =
    /\b(correction|correct|edit|update|change|modify|instead\s+of|not\s+\d+)\b/i.test(lower) ||
    /(सुधार|बदल|गलत|बदला|तिरुत्तുക|തിരുത്തുക|മാറ്റുക)/.test(trimmed);

  if (hasEditCue) {
    const { newAmount, oldAmount } = extractEditAmounts(trimmed);
    return {
      intent: 'edit_payment',
      amount: newAmount,
      oldAmount,
      payee,
      dateRange,
      targetLanguage: null,
      detectedScriptLanguage,
      isOpenEndedPayee: false,
    };
  }

  // 3b. Delete / remove ("delete my last payment", "remove 700 payment to Sunita")
  const hasDeleteCue =
    /\b(delete|remove|erase|undo)\b/i.test(lower) ||
    /(हटा|डिलीट|मिटा|काढ|रद्द|കളയുക|നീക്കം)/.test(trimmed);

  if (hasDeleteCue) {
    return {
      intent: 'delete_payment',
      amount,
      payee,
      dateRange,
      targetLanguage: null,
      detectedScriptLanguage,
      isOpenEndedPayee: false,
    };
  }

  // 4. Log payment ("I gave Sunita 700 rupees today", "I paid Sunita 700 rupees today", "Sunita ko 700 diye")
  const isQuestion =
    trimmed.includes('?') ||
    /^(did|have|how|where|what|when|who|whom|kya|kitna|kitne|kahan|kaun|कहाँ|क्या|कितना|कितने|कौन)\b/i.test(lower) ||
    /\b(kya|क्या)\b/i.test(lower);

  const hasCashCue =
    /\b(cash|nakad|naqad|gave|given|paid|pay|sent|send|transferred|spent|diye|diya|de\s+diya|bhara|bheja|bheje)\b/i.test(
      lower
    ) ||
    /(नकद|कैश|दिए|दिया|भेजा|भेजे|भरा|रोख|दिले|भरले|പണം|കൊടുത്തു|അയച്ചു|അടച്ചു)/.test(
      trimmed
    );

  if (!isQuestion && hasCashCue && amount !== null && payee !== null) {
    return {
      intent: 'log_cash',
      amount,
      payee,
      dateRange,
      targetLanguage: null,
      detectedScriptLanguage,
      isOpenEndedPayee: false,
    };
  }

  // 4. Breakdown ("Where did my 3,000 go last week?", "kahan gaye", "kharch")
  if (
    /\b(where\s+did|breakdown|summary|kahan\s+gaye|kaha\s+gaye|kahan\s+kharch|hisab|hisaab)\b/i.test(
      lower
    ) ||
    /(कहाँ\s+गए|कहां\s+गए|कहाँ\s+खर्च|हिसाब|ब्योरा|कुठे\s+गेले|खर्च|എവിടെ\s+പോയി)/.test(trimmed)
  ) {
    return {
      intent: 'breakdown',
      amount,
      payee,
      dateRange,
      targetLanguage: null,
      detectedScriptLanguage,
      isOpenEndedPayee,
    };
  }

  const isGeneralAnyone =
    /\b(anyone|anybody|someone|somebody|koi|kisiko|kisi\s+ko)\b/i.test(lower) ||
    /(किसी\s*को|कोई)/.test(trimmed);

  // 5. Total spent ("How much did I pay Sunita this month?", "kitna diya")
  if (
    /\b(how\s+much|total|kitna|kitne|kul)\b/i.test(lower) ||
    /(कितना|कितने|कुल|किती|एकूण|എത്ര|ആകെ)/.test(trimmed)
  ) {
    return {
      intent: 'total_spent',
      amount,
      payee,
      dateRange,
      targetLanguage: null,
      detectedScriptLanguage,
      isOpenEndedPayee,
      isFollowUp: payee === null && amount === null && !isOpenEndedPayee,
    };
  }

  // 6. Open-ended list queries ("Did I send money to anyone today?", "Who all did I pay today?", "list payments")
  if (isOpenEndedPayee || /\b(list\s+payments?|show\s+payments?|all\s+payments?)\b/i.test(lower)) {
    return {
      intent: 'list_payments',
      amount,
      payee: null,
      dateRange,
      targetLanguage: null,
      detectedScriptLanguage,
      isOpenEndedPayee: true,
      isFollowUp: false,
    };
  }

  // 7. Check payment ("Did I pay Rahul 500?", "Have I paid my electricity bill?", "kya maine Rahul ko 500 diye?")
  if (
    /\b(did\s+i|have\s+i|paid|pay|sent|send|bhara|diya|diye|bheja|bheje|mila|check)\b/i.test(lower) ||
    /(दिए|दिया|भेजा|भेजे|भरा|भुगतान|पेमेंट|दिले|भरले|കൊടുത്തോ|അടച്ചോ)/.test(trimmed) ||
    payee !== null
  ) {
    return {
      intent: 'check_payment',
      amount,
      payee,
      dateRange,
      targetLanguage: null,
      detectedScriptLanguage,
      isOpenEndedPayee,
      isFollowUp: payee === null && amount === null && !isOpenEndedPayee,
    };
  }

  return {
    intent: 'unknown',
    amount,
    payee,
    dateRange,
    targetLanguage: null,
    detectedScriptLanguage,
    isOpenEndedPayee,
  };
}
