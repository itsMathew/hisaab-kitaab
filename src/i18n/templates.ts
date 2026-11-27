import { BreakdownItem, PaymentRow } from '../db';
import { DateLabel } from '../nlu/dates';
import { Language } from './types';

function formatRupees(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

function dateLabelText(lang: Language, label?: DateLabel | null): string {
  if (!label) return '';
  const map: Record<Language, Record<DateLabel, string>> = {
    en: {
      today: 'today',
      yesterday: 'yesterday',
      last_week: 'last week',
      this_month: 'this month',
    },
    hi: {
      today: 'आज',
      yesterday: 'कल',
      last_week: 'पिछले हफ्ते',
      this_month: 'इस महीने',
    },
    mr: {
      today: 'आज',
      yesterday: 'काल',
      last_week: 'गेल्या आठवड्यात',
      this_month: 'या महिन्यात',
    },
    ml: {
      today: 'ഇന്ന്',
      yesterday: 'ഇന്നലെ',
      last_week: 'കഴിഞ്ഞ ആഴ്ച',
      this_month: 'ഈ മാസം',
    },
  };
  return map[lang][label];
}

function methodLabel(lang: Language, method: string): string {
  if (lang === 'hi') {
    if (method === 'cash') return 'नकद';
    if (method === 'bank') return 'बैंक';
    return 'UPI';
  }
  if (method === 'cash') return 'cash';
  if (method === 'bank') return 'bank transfer';
  return 'UPI';
}

export interface ReplyTemplates {
  cashConfirmPrompt(amount: number, payee: string, dateLabel: DateLabel): string;
  cashSaved(amount: number, payee: string): string;
  cashDiscarded(): string;
  paymentFound(rows: PaymentRow[]): string;
  paymentNotFound(payee: string | null, amount: number | null, dateLabel?: DateLabel | null): string;
  totalSpent(total: number, count: number, payee: string | null, dateLabel?: DateLabel | null): string;
  breakdown(items: BreakdownItem[], grandTotal: number, dateLabel?: DateLabel | null): string;
  multiplePayees(payees: string[]): string;
  languageChanged(target: Language): string;
  unclearInput(): string;
  unclearSuggestText(): string;
  emptyInput(): string;
}

const enTemplates: ReplyTemplates = {
  cashConfirmPrompt(amount, payee, dateLabel) {
    return `Noted: ${formatRupees(amount)} cash to ${payee}, ${dateLabelText('en', dateLabel)}. Correct?`;
  },
  cashSaved(amount, payee) {
    return `Saved: ${formatRupees(amount)} cash to ${payee}.`;
  },
  cashDiscarded() {
    return "Okay, I didn't save that payment.";
  },
  paymentFound(rows) {
    const first = rows[0];
    if (rows.length === 1) {
      return `Yes, you paid ${formatRupees(first.amount)} to ${first.payee} via ${methodLabel('en', first.method)} on ${first.date}.`;
    }
    const total = rows.reduce((s, r) => s + r.amount, 0);
    return `Yes, I found ${rows.length} payments to ${first.payee} totaling ${formatRupees(total)}. Latest: ${formatRupees(first.amount)} on ${first.date}.`;
  },
  paymentNotFound(payee, amount, dateLabel) {
    const amt = amount !== null ? ` of ${formatRupees(amount)}` : '';
    const who = payee ? ` to ${payee}` : '';
    const when = dateLabel ? ` (${dateLabelText('en', dateLabel)})` : '';
    return `I don't see a payment${amt}${who}${when}.`;
  },
  totalSpent(total, count, payee, dateLabel) {
    if (count === 0) {
      return this.paymentNotFound(payee, null, dateLabel);
    }
    const who = payee ? ` to ${payee}` : '';
    const when = dateLabel ? ` ${dateLabelText('en', dateLabel)}` : '';
    return `You paid ${formatRupees(total)}${who}${when} (${count} ${count === 1 ? 'payment' : 'payments'}).`;
  },
  breakdown(items, grandTotal, dateLabel) {
    if (items.length === 0) {
      return this.paymentNotFound(null, null, dateLabel);
    }
    const when = dateLabel ? ` (${dateLabelText('en', dateLabel)})` : '';
    const lines = items.slice(0, 5).map((i) => `- ${i.payee}: ${formatRupees(i.total)}`);
    return `Total spent${when}: ${formatRupees(grandTotal)}\n${lines.join('\n')}`;
  },
  multiplePayees(payees) {
    return `I found multiple matches: ${payees.join(', ')}. Which one do you mean?`;
  },
  languageChanged(target) {
    const names: Record<Language, string> = {
      en: 'English',
      hi: 'Hindi',
      mr: 'Marathi',
      ml: 'Malayalam',
    };
    return `Okay, I will reply in ${names[target]}.`;
  },
  unclearInput() {
    return "I didn't understand that. Could you please repeat?";
  },
  unclearSuggestText() {
    return "I'm still having trouble understanding. Please send your question as text.";
  },
  emptyInput() {
    return 'Please type a question or payment note.';
  },
};

const hiTemplates: ReplyTemplates = {
  cashConfirmPrompt(amount, payee, dateLabel) {
    return `लिख लिया: ${formatRupees(amount)} नकद ${payee} को, ${dateLabelText('hi', dateLabel)}। क्या यह सही है?`;
  },
  cashSaved(amount, payee) {
    return `सेव हो गया: ${formatRupees(amount)} नकद ${payee} को।`;
  },
  cashDiscarded() {
    return 'ठीक है, मैंने इसे सेव नहीं किया।';
  },
  paymentFound(rows) {
    const first = rows[0];
    if (rows.length === 1) {
      return `हाँ, आपने ${first.payee} को ${formatRupees(first.amount)} (${methodLabel('hi', first.method)}) ${first.date} को दिए हैं।`;
    }
    const total = rows.reduce((s, r) => s + r.amount, 0);
    return `हाँ, ${first.payee} को ${rows.length} भुगतान मिले, कुल ${formatRupees(total)}। आखिरी भुगतान: ${formatRupees(first.amount)} (${first.date})।`;
  },
  paymentNotFound(payee, amount, dateLabel) {
    const amt = amount !== null ? ` ${formatRupees(amount)} का` : '';
    const who = payee ? ` ${payee} को` : '';
    const when = dateLabel ? ` (${dateLabelText('hi', dateLabel)})` : '';
    return `मुझे${who}${amt} कोई भुगतान नहीं मिला${when}।`;
  },
  totalSpent(total, count, payee, dateLabel) {
    if (count === 0) {
      return this.paymentNotFound(payee, null, dateLabel);
    }
    const who = payee ? ` ${payee} को` : '';
    const when = dateLabel ? ` ${dateLabelText('hi', dateLabel)}` : '';
    return `आपने${when}${who} कुल ${formatRupees(total)} दिए हैं (${count} भुगतान)।`;
  },
  breakdown(items, grandTotal, dateLabel) {
    if (items.length === 0) {
      return this.paymentNotFound(null, null, dateLabel);
    }
    const when = dateLabel ? ` (${dateLabelText('hi', dateLabel)})` : '';
    const lines = items.slice(0, 5).map((i) => `- ${i.payee}: ${formatRupees(i.total)}`);
    return `कुल खर्च${when}: ${formatRupees(grandTotal)}\n${lines.join('\n')}`;
  },
  multiplePayees(payees) {
    return `एक से ज़्यादा नाम मिले: ${payees.join(', ')}। आप किसकी बात कर रहे हैं?`;
  },
  languageChanged(target) {
    const names: Record<Language, string> = {
      en: 'English',
      hi: 'हिन्दी',
      mr: 'मराठी',
      ml: 'മലയാളം',
    };
    return `ठीक है, अब मैं ${names[target]} में जवाब दूँगा।`;
  },
  unclearInput() {
    return 'मुझे ठीक से समझ नहीं आया। कृपया फिर से बोलें या लिखें।';
  },
  unclearSuggestText() {
    return 'मुझे समझने में दिक्कत हो रही है। कृपया अपना सवाल लिखकर भेजें।';
  },
  emptyInput() {
    return 'कृपया कोई सवाल या भुगतान की जानकारी लिखें।';
  },
};

export function getTemplates(lang: Language): ReplyTemplates {
  // Marathi and Malayalam full templates will be added in Step 6;
  // fall back to Hindi for Devanagari/default and English for en.
  if (lang === 'en') return enTemplates;
  return hiTemplates;
}
