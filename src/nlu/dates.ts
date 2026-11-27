export type DateLabel = string;

export interface ResolvedDateRange {
  from: string;
  to: string;
  label: DateLabel;
}

const MONTH_INDEX: Record<string, { index: number; display: string }> = {
  jan: { index: 0, display: 'January' },
  january: { index: 0, display: 'January' },
  जनवरी: { index: 0, display: 'January' },
  feb: { index: 1, display: 'February' },
  february: { index: 1, display: 'February' },
  फरवरी: { index: 1, display: 'February' },
  mar: { index: 2, display: 'March' },
  march: { index: 2, display: 'March' },
  मार्च: { index: 2, display: 'March' },
  apr: { index: 3, display: 'April' },
  april: { index: 3, display: 'April' },
  अप्रैल: { index: 3, display: 'April' },
  may: { index: 4, display: 'May' },
  मई: { index: 4, display: 'May' },
  jun: { index: 5, display: 'June' },
  june: { index: 5, display: 'June' },
  जून: { index: 5, display: 'June' },
  jul: { index: 6, display: 'July' },
  july: { index: 6, display: 'July' },
  जुलाई: { index: 6, display: 'July' },
  aug: { index: 7, display: 'August' },
  august: { index: 7, display: 'August' },
  अगस्त: { index: 7, display: 'August' },
  sep: { index: 8, display: 'September' },
  sept: { index: 8, display: 'September' },
  september: { index: 8, display: 'September' },
  सितंबर: { index: 8, display: 'September' },
  oct: { index: 9, display: 'October' },
  october: { index: 9, display: 'October' },
  अक्टूबर: { index: 9, display: 'October' },
  nov: { index: 10, display: 'November' },
  november: { index: 10, display: 'November' },
  नवंबर: { index: 10, display: 'November' },
  dec: { index: 11, display: 'December' },
  december: { index: 11, display: 'December' },
  दिसंबर: { index: 11, display: 'December' },
};

export function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function resolveDateRange(text: string, now = new Date()): ResolvedDateRange | null {
  const lower = text.toLowerCase();

  // Today: today, aaj, आज, ഇന്ന്
  if (/\b(today|aaj)\b/i.test(lower) || text.includes('आज') || text.includes('ഇന്ന്')) {
    const iso = formatIsoDate(now);
    return { from: iso, to: iso, label: 'today' };
  }

  // Yesterday: yesterday, kal, कल, काल, ഇന്നലെ
  if (
    /\b(yesterday|kal)\b/i.test(lower) ||
    text.includes('कल') ||
    text.includes('काल') ||
    text.includes('ഇന്നലെ')
  ) {
    const d = new Date(now);
    d.setDate(d.getDate() - 1);
    const iso = formatIsoDate(d);
    return { from: iso, to: iso, label: 'yesterday' };
  }

  // Last N days / weeks / months (e.g. "last 10 days", "past 2 weeks", "last 3 months")
  const nDuration = lower.match(/\b(?:last|past|pich+le)\s+(\d+)\s+(day|days|week|weeks|month|months|din|hafte|mahine)\b/i);
  if (nDuration) {
    const count = Math.max(1, Number(nDuration[1]));
    const unit = nDuration[2].toLowerCase();
    const from = new Date(now);
    if (unit.startsWith('day') || unit === 'din') {
      from.setDate(from.getDate() - count);
    } else if (unit.startsWith('week') || unit === 'hafte') {
      from.setDate(from.getDate() - count * 7);
    } else {
      from.setMonth(from.getMonth() - count);
    }
    return {
      from: formatIsoDate(from),
      to: formatIsoDate(now),
      label: `last ${count} ${unit}`,
    };
  }

  // Last week: last week, past week, pichle hafte, पिछले हफ्ते, गेल्या आठवड्यात, കഴിഞ്ഞ ആഴ്ച
  if (
    /\b(last\s+week|past\s+week|pich+le\s+hafte|pich+le\s+saptah|pich+la\s+hafta)\b/i.test(lower) ||
    text.includes('पिछले हफ्ते') ||
    text.includes('पिछले सप्ताह') ||
    text.includes('पिछला हफ्ता') ||
    text.includes('गेल्या आठवड्यात') ||
    text.includes('കഴിഞ്ഞ ആഴ്ച')
  ) {
    const from = new Date(now);
    from.setDate(from.getDate() - 7);
    return { from: formatIsoDate(from), to: formatIsoDate(now), label: 'last_week' };
  }

  // Last month: last month, pichle mahine, पिछले महीने, गेल्या महिन्यात, കഴിഞ്ഞ മാസം
  if (
    /\b(last\s+month|past\s+month|pich+le\s+mahine|pich+la\s+mahina)\b/i.test(lower) ||
    text.includes('पिछले महीने') ||
    text.includes('पिछले माह') ||
    text.includes('गेल्या महिन्यात') ||
    text.includes('കഴിഞ്ഞ മാസം')
  ) {
    const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const last = new Date(now.getFullYear(), now.getMonth(), 0);
    return { from: formatIsoDate(first), to: formatIsoDate(last), label: 'last_month' };
  }

  // This month: this month, is mahine, इस महीने, या महिन्यात, ഈ മാസം
  if (
    /\b(this\s+month|iss?\s+mahine|is\s+maah)\b/i.test(lower) ||
    text.includes('इस महीने') ||
    text.includes('इस माह') ||
    text.includes('या महिन्यात') ||
    text.includes('ഈ മാസം')
  ) {
    const from = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: formatIsoDate(from), to: formatIsoDate(now), label: 'this_month' };
  }

  // Specific month name (with optional year): "in October", "October 2025", "नवंबर"
  const tokens = lower.split(/[\s,?.!]+/).filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    const info = MONTH_INDEX[tokens[i]];
    if (info) {
      const nextToken = tokens[i + 1];
      const explicitYear = nextToken && /^(20\d{2})$/.test(nextToken) ? Number(nextToken) : null;
      let year = explicitYear ?? now.getFullYear();
      if (!explicitYear && info.index > now.getMonth()) {
        year -= 1;
      }
      const first = new Date(year, info.index, 1);
      const last = new Date(year, info.index + 1, 0);
      return {
        from: formatIsoDate(first),
        to: formatIsoDate(last),
        label: explicitYear ? `${info.display} ${year}` : info.display,
      };
    }
  }

  return null;
}
