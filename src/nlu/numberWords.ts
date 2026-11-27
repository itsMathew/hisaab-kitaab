const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

const UNIT_WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  ek: 1,
  एक: 1,
  two: 2,
  do: 2,
  दो: 2,
  three: 3,
  teen: 3,
  तीन: 3,
  four: 4,
  char: 4,
  chaar: 4,
  चार: 4,
  five: 5,
  panch: 5,
  paanch: 5,
  पांच: 5,
  पाँच: 5,
  six: 6,
  chhe: 6,
  छह: 6,
  seven: 7,
  saat: 7,
  सात: 7,
  eight: 8,
  aath: 8,
  आठ: 8,
  nine: 9,
  nau: 9,
  नौ: 9,
  ten: 10,
  das: 10,
  दस: 10,
  twenty: 20,
  bees: 20,
  बीस: 20,
  thirty: 30,
  tees: 30,
  तीस: 30,
  forty: 40,
  chalis: 40,
  चालीस: 40,
  fifty: 50,
  pachas: 50,
  पचास: 50,
  // Marathi
  दोन: 2,
  पाच: 5,
  सहा: 6,
  पन्नास: 50,
  // Malayalam
  ഒന്ന്: 1,
  രണ്ട്: 2,
  മൂന്ന്: 3,
  നാല്: 4,
  അഞ്ച്: 5,
  ആറ്: 6,
  ഏഴ്: 7,
  എട്ട്: 8,
  ഒൻപത്: 9,
  പത്ത്: 10,
  ഇരുപത്: 20,
  മുപ്പത്: 30,
  നാൽപത്: 40,
  അൻപത്: 50,
};

const MULTIPLIER_WORDS: Record<string, number> = {
  hundred: 100,
  sau: 100,
  सौ: 100,
  शंभर: 100,
  നൂറ്: 100,
  thousand: 1000,
  hazaar: 1000,
  hajaar: 1000,
  हज़ार: 1000,
  हजार: 1000,
  हजारो: 1000,
  ആയിരം: 1000,
  lakh: 100000,
  लाख: 100000,
};

export function normalizeDevanagariDigits(text: string): string {
  return text.replace(/[०-९]/g, (ch) => DEVANAGARI_DIGITS[ch] ?? ch);
}

/**
 * Extracts the first numeric amount from text supporting Devanagari digits,
 * "3k" shorthand, and Hindi/English number-word phrases like "३ हजार" or "paanch sau".
 */
export function parseNumberAmount(text: string): number | null {
  const normalized = normalizeDevanagariDigits(text).replace(/,/g, '').toLowerCase();

  // Check "<number>k" shorthand (e.g. "3k", "1.5k")
  const kMatch = normalized.match(/\b(\d+(?:\.\d+)?)\s*k\b/);
  if (kMatch) {
    return Math.round(Number(kMatch[1]) * 1000);
  }

  // Check "<number> <multiplier>" (e.g. "3 हजार", "5 sau")
  const tokens = normalized.split(/\s+/).filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    const clean = tokens[i].replace(/[^\p{L}\p{M}\p{N}.]/gu, '');
    const nextClean = i + 1 < tokens.length ? tokens[i + 1].replace(/[^\p{L}\p{M}\p{N}.]/gu, '') : '';

    const baseNum = /^\d+(?:\.\d+)?$/.test(clean)
      ? Number(clean)
      : UNIT_WORDS[clean];

    if (baseNum !== undefined && MULTIPLIER_WORDS[nextClean] !== undefined) {
      return Math.round(baseNum * MULTIPLIER_WORDS[nextClean]);
    }
  }

  // Check standalone digits
  const digitMatch = normalized.match(/\b(\d+(?:\.\d+)?)\b/);
  if (digitMatch) {
    return Math.round(Number(digitMatch[1]));
  }

  // Check standalone multiplier or unit word
  for (const token of tokens) {
    const clean = token.replace(/[^\p{L}\p{M}\p{N}.]/gu, '');
    if (MULTIPLIER_WORDS[clean] !== undefined) {
      return MULTIPLIER_WORDS[clean];
    }
    if (UNIT_WORDS[clean] !== undefined) {
      return UNIT_WORDS[clean];
    }
  }

  return null;
}
