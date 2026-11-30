import { BreakdownItem, PaymentRow } from '../db';
import { DateLabel } from '../nlu/dates';
import { Language } from './types';

function formatRupees(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

function dateLabelText(lang: Language, label?: DateLabel | null): string {
  if (!label) return '';
  const map: Record<Language, Record<string, string>> = {
    en: {
      today: 'today',
      yesterday: 'yesterday',
      last_week: 'last week',
      this_month: 'this month',
      last_month: 'last month',
    },
    hi: {
      today: 'आज',
      yesterday: 'कल',
      last_week: 'पिछले हफ्ते',
      this_month: 'इस महीने',
      last_month: 'पिछले महीने',
    },
    mr: {
      today: 'आज',
      yesterday: 'काल',
      last_week: 'गेल्या आठवड्यात',
      this_month: 'या महिन्यात',
      last_month: 'गेल्या महिन्यात',
    },
    ml: {
      today: 'ഇന്ന്',
      yesterday: 'ഇന്നലെ',
      last_week: 'കഴിഞ്ഞ ആഴ്ച',
      this_month: 'ഈ മാസം',
      last_month: 'കഴിഞ്ഞ മാസം',
    },
  };
  return map[lang][label] ?? label;
}

function methodLabel(lang: Language, method: string): string {
  if (lang === 'hi') {
    if (method === 'cash') return 'नकद';
    if (method === 'bank') return 'बैंक';
    return 'UPI';
  }
  if (lang === 'mr') {
    if (method === 'cash') return 'रोख';
    if (method === 'bank') return 'बँक';
    return 'UPI';
  }
  if (lang === 'ml') {
    if (method === 'cash') return 'പണം';
    if (method === 'bank') return 'ബാങ്ക്';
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
  editConfirmPrompt(oldAmount: number, newAmount: number, payee: string, date: string): string;
  editSaved(oldAmount: number, newAmount: number, payee: string): string;
  deleteConfirmPrompt(amount: number, payee: string, date: string): string;
  deleteSaved(amount: number, payee: string): string;
  actionDiscarded(): string;
  paymentFound(rows: PaymentRow[]): string;
  listPaymentsReply(rows: PaymentRow[], dateLabel?: DateLabel | null): string;
  paymentNotFound(payee: string | null, amount: number | null, dateLabel?: DateLabel | null): string;
  totalSpent(total: number, count: number, payee: string | null, dateLabel?: DateLabel | null): string;
  breakdown(items: BreakdownItem[], grandTotal: number, dateLabel?: DateLabel | null): string;
  multiplePayees(payees: string[]): string;
  languageChanged(target: Language): string;
  pairingCodeGenerated(code: string, pairUrl?: string): string;
  greeting(): string;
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
  editConfirmPrompt(oldAmount, newAmount, payee, date) {
    return `Update ${payee} (${date}) from ${formatRupees(oldAmount)} to ${formatRupees(newAmount)}?`;
  },
  editSaved(oldAmount, newAmount, payee) {
    return `Updated: ${payee} changed from ${formatRupees(oldAmount)} to ${formatRupees(newAmount)}.`;
  },
  deleteConfirmPrompt(amount, payee, date) {
    return `Delete the ${formatRupees(amount)} payment to ${payee} (${date})?`;
  },
  deleteSaved(amount, payee) {
    return `Deleted: ${formatRupees(amount)} payment to ${payee}.`;
  },
  actionDiscarded() {
    return 'Okay, no changes were made.';
  },
  paymentFound(rows) {
    const first = rows[0];
    if (rows.length === 1) {
      return `Yes, you paid ${formatRupees(first.amount)} to ${first.payee} via ${methodLabel('en', first.method)} on ${first.date}.`;
    }
    const distinctPayees = new Set(rows.map((r) => r.payee));
    if (distinctPayees.size > 1) {
      return this.listPaymentsReply(rows);
    }
    const total = rows.reduce((s, r) => s + r.amount, 0);
    return `Yes, I found ${rows.length} payments to ${first.payee} totaling ${formatRupees(total)}. Latest: ${formatRupees(first.amount)} on ${first.date}.`;
  },
  listPaymentsReply(rows, dateLabel) {
    if (rows.length === 0) {
      return this.paymentNotFound(null, null, dateLabel);
    }
    const when = dateLabel ? ` ${dateLabelText('en', dateLabel)}` : '';
    const total = rows.reduce((s, r) => s + r.amount, 0);
    const lines = rows
      .slice(0, 8)
      .map((r) => `- ${r.payee}: ${formatRupees(r.amount)} (${methodLabel('en', r.method)})`);
    return `You made ${rows.length} ${rows.length === 1 ? 'payment' : 'payments'}${when} totaling ${formatRupees(total)}:\n${lines.join('\n')}`;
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
  pairingCodeGenerated(code, pairUrl) {
    const linkLine = pairUrl ? `\nTap to link automatically: ${pairUrl}` : '';
    return `Your pairing code is: ${code}${linkLine}\n(Or copy the code from the next message into Hisaab Kitaab Reader.)`;
  },
  greeting() {
    return 'Namaste! Ask me about your payments or tell me about a cash expense.';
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
  editConfirmPrompt(oldAmount, newAmount, payee, date) {
    return `क्या ${payee} (${date}) का भुगतान ${formatRupees(oldAmount)} से बदलकर ${formatRupees(newAmount)} कर दूँ?`;
  },
  editSaved(oldAmount, newAmount, payee) {
    return `अपडेट हो गया: ${payee} का भुगतान ${formatRupees(oldAmount)} से ${formatRupees(newAmount)} कर दिया गया।`;
  },
  deleteConfirmPrompt(amount, payee, date) {
    return `क्या ${payee} (${date}) का ${formatRupees(amount)} का भुगतान हटा दूँ?`;
  },
  deleteSaved(amount, payee) {
    return `हटा दिया गया: ${payee} को ${formatRupees(amount)} का भुगतान।`;
  },
  actionDiscarded() {
    return 'ठीक है, कोई बदलाव नहीं किया गया।';
  },
  paymentFound(rows) {
    const first = rows[0];
    if (rows.length === 1) {
      return `हाँ, आपने ${first.payee} को ${formatRupees(first.amount)} (${methodLabel('hi', first.method)}) ${first.date} को दिए हैं।`;
    }
    const distinctPayees = new Set(rows.map((r) => r.payee));
    if (distinctPayees.size > 1) {
      return this.listPaymentsReply(rows);
    }
    const total = rows.reduce((s, r) => s + r.amount, 0);
    return `हाँ, ${first.payee} को ${rows.length} भुगतान मिले, कुल ${formatRupees(total)}। आखिरी भुगतान: ${formatRupees(first.amount)} (${first.date})।`;
  },
  listPaymentsReply(rows, dateLabel) {
    if (rows.length === 0) {
      return this.paymentNotFound(null, null, dateLabel);
    }
    const when = dateLabel ? ` ${dateLabelText('hi', dateLabel)}` : '';
    const total = rows.reduce((s, r) => s + r.amount, 0);
    const lines = rows
      .slice(0, 8)
      .map((r) => `- ${r.payee}: ${formatRupees(r.amount)} (${methodLabel('hi', r.method)})`);
    return `आपने${when} ${rows.length} भुगतान किए, कुल ${formatRupees(total)}:\n${lines.join('\n')}`;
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
  pairingCodeGenerated(code, pairUrl) {
    const linkLine = pairUrl ? `\nलिंक करने के लिए यहाँ टैप करें: ${pairUrl}` : '';
    return `आपका पेयरिंग कोड है: ${code}${linkLine}\n(या अगले संदेश से कोड कॉपी करके ऐप में डालें।)`;
  },
  greeting() {
    return 'नमस्ते! मुझसे अपने भुगतान के बारे में पूछें या नकद खर्च लिखवाएं।';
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

const mrTemplates: ReplyTemplates = {
  cashConfirmPrompt(amount, payee, dateLabel) {
    return `नोंद केले: ${formatRupees(amount)} रोख ${payee} यांना, ${dateLabelText('mr', dateLabel)}. हे बरोबर आहे का?`;
  },
  cashSaved(amount, payee) {
    return `सेव्ह झाले: ${formatRupees(amount)} रोख ${payee} यांना.`;
  },
  cashDiscarded() {
    return 'ठीक आहे, मी हे पेमेंट सेव्ह केले नाही.';
  },
  editConfirmPrompt(oldAmount, newAmount, payee, date) {
    return `${payee} (${date}) चे पेमेंट ${formatRupees(oldAmount)} वरून ${formatRupees(newAmount)} करावे का?`;
  },
  editSaved(oldAmount, newAmount, payee) {
    return `अपडेट झाले: ${payee} चे पेमेंट ${formatRupees(oldAmount)} वरून ${formatRupees(newAmount)} केले.`;
  },
  deleteConfirmPrompt(amount, payee, date) {
    return `${payee} (${date}) चे ${formatRupees(amount)} चे पेमेंट काढून टाकावे का?`;
  },
  deleteSaved(amount, payee) {
    return `काढून टाकले: ${payee} यांचे ${formatRupees(amount)} पेमेंट.`;
  },
  actionDiscarded() {
    return 'ठीक आहे, कोणताही बदल केला नाही.';
  },
  paymentFound(rows) {
    const first = rows[0];
    if (rows.length === 1) {
      return `होय, तुम्ही ${first.payee} यांना ${formatRupees(first.amount)} (${methodLabel('mr', first.method)}) ${first.date} रोजी दिले आहेत.`;
    }
    const distinctPayees = new Set(rows.map((r) => r.payee));
    if (distinctPayees.size > 1) {
      return this.listPaymentsReply(rows);
    }
    const total = rows.reduce((s, r) => s + r.amount, 0);
    return `होय, ${first.payee} यांना ${rows.length} पेमेंट सापडले, एकूण ${formatRupees(total)}. शेवटचे पेमेंट: ${formatRupees(first.amount)} (${first.date}).`;
  },
  listPaymentsReply(rows, dateLabel) {
    if (rows.length === 0) {
      return this.paymentNotFound(null, null, dateLabel);
    }
    const when = dateLabel ? ` ${dateLabelText('mr', dateLabel)}` : '';
    const total = rows.reduce((s, r) => s + r.amount, 0);
    const lines = rows
      .slice(0, 8)
      .map((r) => `- ${r.payee}: ${formatRupees(r.amount)} (${methodLabel('mr', r.method)})`);
    return `तुम्ही${when} ${rows.length} पेमेंट केले, एकूण ${formatRupees(total)}:\n${lines.join('\n')}`;
  },
  paymentNotFound(payee, amount, dateLabel) {
    const amt = amount !== null ? ` ${formatRupees(amount)} चे` : '';
    const who = payee ? ` ${payee} यांना` : '';
    const when = dateLabel ? ` (${dateLabelText('mr', dateLabel)})` : '';
    return `मला${who}${amt} कोणतेही पेमेंट सापडले नाही${when}.`;
  },
  totalSpent(total, count, payee, dateLabel) {
    if (count === 0) {
      return this.paymentNotFound(payee, null, dateLabel);
    }
    const who = payee ? ` ${payee} यांना` : '';
    const when = dateLabel ? ` ${dateLabelText('mr', dateLabel)}` : '';
    return `तुम्ही${when}${who} एकूण ${formatRupees(total)} दिले आहेत (${count} पेमेंट).`;
  },
  breakdown(items, grandTotal, dateLabel) {
    if (items.length === 0) {
      return this.paymentNotFound(null, null, dateLabel);
    }
    const when = dateLabel ? ` (${dateLabelText('mr', dateLabel)})` : '';
    const lines = items.slice(0, 5).map((i) => `- ${i.payee}: ${formatRupees(i.total)}`);
    return `एकूण खर्च${when}: ${formatRupees(grandTotal)}\n${lines.join('\n')}`;
  },
  multiplePayees(payees) {
    return `एकापेक्षा जास्त नावे सापडली: ${payees.join(', ')}. तुम्हाला कोणते हवे आहे?`;
  },
  languageChanged(target) {
    const names: Record<Language, string> = {
      en: 'English',
      hi: 'हिन्दी',
      mr: 'मराठी',
      ml: 'മലയാളം',
    };
    return `ठीक आहे, आता मी ${names[target]} मध्ये उत्तर देईन.`;
  },
  pairingCodeGenerated(code, pairUrl) {
    const linkLine = pairUrl ? `\nलिंक करण्यासाठी येथे टॅप करा: ${pairUrl}` : '';
    return `तुमचा पेअरिंग कोड आहे: ${code}${linkLine}\n(किंवा पुढच्या मेसेजमधून कोड कॉपी करून अ‍ॅपमध्ये टाका.)`;
  },
  greeting() {
    return 'नमस्कार! मला तुमच्या पेमेंटबद्दल विचारा किंवा रोख खर्च नोंदवा.';
  },
  unclearInput() {
    return 'मला नीट समजले नाही. कृपया पुन्हा बोला किंवा लिहा.';
  },
  unclearSuggestText() {
    return 'समजण्यात अडचण येत आहे. कृपया तुमचा प्रश्न टाइप करून पाठवा.';
  },
  emptyInput() {
    return 'कृपया प्रश्न किंवा पेमेंटची माहिती लिहा.';
  },
};

const mlTemplates: ReplyTemplates = {
  cashConfirmPrompt(amount, payee, dateLabel) {
    return `രേഖപ്പെടുത്തി: ${payee}-ന് ${formatRupees(amount)} പണം, ${dateLabelText('ml', dateLabel)}. ശരിയാണോ?`;
  },
  cashSaved(amount, payee) {
    return `സേവ് ചെയ്തു: ${payee}-ന് ${formatRupees(amount)} പണം.`;
  },
  cashDiscarded() {
    return 'ശരി, ഞാൻ അത് സേവ് ചെയ്തില്ല.';
  },
  editConfirmPrompt(oldAmount, newAmount, payee, date) {
    return `${payee} (${date}) പേയ്മെന്റ് ${formatRupees(oldAmount)}-ൽ നിന്ന് ${formatRupees(newAmount)} ആക്കി മാറ്റണോ?`;
  },
  editSaved(oldAmount, newAmount, payee) {
    return `അപ്ഡേറ്റ് ചെയ്തു: ${payee} പേയ്മെന്റ് ${formatRupees(oldAmount)}-ൽ നിന്ന് ${formatRupees(newAmount)} ആക്കി.`;
  },
  deleteConfirmPrompt(amount, payee, date) {
    return `${payee} (${date})-നുള്ള ${formatRupees(amount)} പേയ്മെന്റ് ഡിലീറ്റ് ചെയ്യണോ?`;
  },
  deleteSaved(amount, payee) {
    return `ഡിലീറ്റ് ചെയ്തു: ${payee}-നുള്ള ${formatRupees(amount)} പേയ്മെന്റ്.`;
  },
  actionDiscarded() {
    return 'ശരി, മാറ്റങ്ങളൊന്നും വരുത്തിയില്ല.';
  },
  paymentFound(rows) {
    const first = rows[0];
    if (rows.length === 1) {
      return `അതെ, നിങ്ങൾ ${first.payee}-ന് ${formatRupees(first.amount)} (${methodLabel('ml', first.method)}) ${first.date}-ന് നൽകിയിട്ടുണ്ട്.`;
    }
    const distinctPayees = new Set(rows.map((r) => r.payee));
    if (distinctPayees.size > 1) {
      return this.listPaymentsReply(rows);
    }
    const total = rows.reduce((s, r) => s + r.amount, 0);
    return `അതെ, ${first.payee}-ന് ${rows.length} പേയ്മെന്റുകൾ കണ്ടെത്തി, ആകെ ${formatRupees(total)}. അവസാനത്തേത്: ${formatRupees(first.amount)} (${first.date}).`;
  },
  listPaymentsReply(rows, dateLabel) {
    if (rows.length === 0) {
      return this.paymentNotFound(null, null, dateLabel);
    }
    const when = dateLabel ? ` ${dateLabelText('ml', dateLabel)}` : '';
    const total = rows.reduce((s, r) => s + r.amount, 0);
    const lines = rows
      .slice(0, 8)
      .map((r) => `- ${r.payee}: ${formatRupees(r.amount)} (${methodLabel('ml', r.method)})`);
    return `നിങ്ങൾ${when} ${rows.length} പേയ്മെന്റുകൾ നടത്തി, ആകെ ${formatRupees(total)}:\n${lines.join('\n')}`;
  },
  paymentNotFound(payee, amount, dateLabel) {
    const amt = amount !== null ? ` ${formatRupees(amount)}-ന്റെ` : '';
    const who = payee ? ` ${payee}-ന്` : '';
    const when = dateLabel ? ` (${dateLabelText('ml', dateLabel)})` : '';
    return `${who}${amt} പേയ്മെന്റ് ഒന്നും കാണുന്നില്ല${when}.`;
  },
  totalSpent(total, count, payee, dateLabel) {
    if (count === 0) {
      return this.paymentNotFound(payee, null, dateLabel);
    }
    const who = payee ? ` ${payee}-ന്` : '';
    const when = dateLabel ? ` ${dateLabelText('ml', dateLabel)}` : '';
    return `നിങ്ങൾ${when}${who} ആകെ ${formatRupees(total)} നൽകി (${count} പേയ്മെന്റ്).`;
  },
  breakdown(items, grandTotal, dateLabel) {
    if (items.length === 0) {
      return this.paymentNotFound(null, null, dateLabel);
    }
    const when = dateLabel ? ` (${dateLabelText('ml', dateLabel)})` : '';
    const lines = items.slice(0, 5).map((i) => `- ${i.payee}: ${formatRupees(i.total)}`);
    return `ആകെ ചെലവ്${when}: ${formatRupees(grandTotal)}\n${lines.join('\n')}`;
  },
  multiplePayees(payees) {
    return `ഒന്നിലധികം പേരുകൾ കണ്ടെത്തി: ${payees.join(', ')}. ഏതാണ് ഉദ്ദേശിച്ചത്?`;
  },
  languageChanged(target) {
    const names: Record<Language, string> = {
      en: 'English',
      hi: 'हिन्दी',
      mr: 'मराठी',
      ml: 'മലയാളം',
    };
    return `ശരി, ഇനി ഞാൻ ${names[target]}-ൽ മറുപടി നൽകാം.`;
  },
  pairingCodeGenerated(code, pairUrl) {
    const linkLine = pairUrl ? `\nലിങ്ക് ചെയ്യാൻ ഇവിടെ ടാപ്പ് ചെയ്യുക: ${pairUrl}` : '';
    return `നിങ്ങളുടെ പെയറിംഗ് കോഡ്: ${code}${linkLine}\n(അല്ലെങ്കിൽ അടുത്ത സന്ദേശത്തിൽ നിന്ന് കോഡ് കോപ്പി ചെയ്ത് ആപ്പിൽ നൽകുക.)`;
  },
  greeting() {
    return 'നമസ്കാരം! നിങ്ങളുടെ പേയ്മെന്റുകളെക്കുറിച്ച് ചോദിക്കൂ അല്ലെങ്കിൽ പണം ചെലവ് രേഖപ്പെടുത്തൂ.';
  },
  unclearInput() {
    return 'എനിക്ക് വ്യക്തമായി മനസ്സിലായില്ല. ദയവായി വീണ്ടും പറയൂ അല്ലെങ്കിൽ ടൈപ്പ് ചെയ്യൂ.';
  },
  unclearSuggestText() {
    return 'മനസ്സിലാക്കാൻ ബുദ്ധിമുട്ടുണ്ട്. ദയവായി നിങ്ങളുടെ ചോദ്യം ടെക്സ്റ്റ് ആയി അയക്കൂ.';
  },
  emptyInput() {
    return 'ദയവായി ഒരു ചോദ്യം അല്ലെങ്കിൽ പേയ്മെന്റ് വിവരം ടൈപ്പ് ചെയ്യൂ.';
  },
};

export function getTemplates(lang: Language): ReplyTemplates {
  if (lang === 'en') return enTemplates;
  if (lang === 'mr') return mrTemplates;
  if (lang === 'ml') return mlTemplates;
  return hiTemplates;
}
