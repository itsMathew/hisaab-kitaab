export type DateLabel = 'today' | 'yesterday' | 'last_week' | 'this_month';

export interface ResolvedDateRange {
  from: string;
  to: string;
  label: DateLabel;
}

export function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function resolveDateRange(text: string, now = new Date()): ResolvedDateRange | null {
  const lower = text.toLowerCase();

  // Today: today, aaj, आज
  if (/\b(today|aaj)\b/i.test(lower) || text.includes('आज')) {
    const iso = formatIsoDate(now);
    return { from: iso, to: iso, label: 'today' };
  }

  // Yesterday: yesterday, kal, कल, beeta kal
  if (/\b(yesterday|kal)\b/i.test(lower) || text.includes('कल')) {
    const d = new Date(now);
    d.setDate(d.getDate() - 1);
    const iso = formatIsoDate(d);
    return { from: iso, to: iso, label: 'yesterday' };
  }

  // Last week: last week, past week, pichle hafte, pichhle hafte, pichle saptah, पिछले हफ्ते, पिछले सप्ताह
  if (
    /\b(last\s+week|past\s+week|pich+le\s+hafte|pich+le\s+saptah|pich+la\s+hafta)\b/i.test(lower) ||
    text.includes('पिछले हफ्ते') ||
    text.includes('पिछले सप्ताह') ||
    text.includes('पिछला हफ्ता')
  ) {
    const to = new Date(now);
    const from = new Date(now);
    from.setDate(from.getDate() - 7);
    return { from: formatIsoDate(from), to: formatIsoDate(to), label: 'last_week' };
  }

  // This month: this month, is mahine, iss mahine, इस महीने, इस माह
  if (
    /\b(this\s+month|iss?\s+mahine|is\s+maah)\b/i.test(lower) ||
    text.includes('इस महीने') ||
    text.includes('इस माह')
  ) {
    const from = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: formatIsoDate(from), to: formatIsoDate(now), label: 'this_month' };
  }

  return null;
}
