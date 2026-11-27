import Database from 'better-sqlite3';

export type PaymentMethod = 'upi' | 'bank' | 'cash';
export type PaymentSource = 'sms' | 'voice' | 'seed';

export interface PaymentRow {
  id: number;
  amount: number;
  payee: string;
  payee_nickname: string | null;
  method: PaymentMethod;
  date: string;
  source: PaymentSource;
  reference: string | null;
  confirmed: number;
}

export interface NewPaymentInput {
  amount: number;
  payee: string;
  payee_nickname?: string | null;
  method: PaymentMethod;
  date: string;
  source: PaymentSource;
  reference?: string | null;
  confirmed?: number;
}

export interface PaymentFilter {
  payee?: string;
  amount?: number;
  dateFrom?: string;
  dateTo?: string;
}

export interface BreakdownItem {
  payee: string;
  total: number;
  count: number;
}

function buildFilterWhere(filter: PaymentFilter): { sql: string; params: unknown[] } {
  const clauses: string[] = ['confirmed = 1'];
  const params: unknown[] = [];

  if (filter.payee && filter.payee.trim()) {
    const pattern = `%${filter.payee.trim().toLowerCase()}%`;
    clauses.push('(LOWER(payee) LIKE ? OR LOWER(COALESCE(payee_nickname, \'\')) LIKE ?)');
    params.push(pattern, pattern);
  }
  if (typeof filter.amount === 'number' && Number.isFinite(filter.amount)) {
    clauses.push('amount = ?');
    params.push(Math.round(filter.amount));
  }
  if (filter.dateFrom) {
    clauses.push('date >= ?');
    params.push(filter.dateFrom);
  }
  if (filter.dateTo) {
    clauses.push('date <= ?');
    params.push(filter.dateTo);
  }

  return { sql: clauses.join(' AND '), params };
}

export function listPayments(db: Database.Database, limit = 100): PaymentRow[] {
  return db
    .prepare('SELECT * FROM payments ORDER BY date DESC, id DESC LIMIT ?')
    .all(limit) as PaymentRow[];
}

export function findMatchingPayees(db: Database.Database, payeeQuery: string): string[] {
  const trimmed = payeeQuery.trim().toLowerCase();
  if (!trimmed) return [];
  const pattern = `%${trimmed}%`;
  const rows = db
    .prepare(
      `SELECT DISTINCT payee FROM payments
       WHERE confirmed = 1
         AND (LOWER(payee) LIKE ? OR LOWER(COALESCE(payee_nickname, '')) LIKE ?)
       ORDER BY payee ASC`
    )
    .all(pattern, pattern) as Array<{ payee: string }>;
  return rows.map((r) => r.payee);
}

export function checkPayment(db: Database.Database, filter: PaymentFilter): PaymentRow[] {
  const { sql, params } = buildFilterWhere(filter);
  return db
    .prepare(`SELECT * FROM payments WHERE ${sql} ORDER BY date DESC, id DESC`)
    .all(...params) as PaymentRow[];
}

export function getTotalSpent(
  db: Database.Database,
  filter: PaymentFilter
): { total: number; count: number } {
  const { sql, params } = buildFilterWhere(filter);
  const row = db
    .prepare(`SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count FROM payments WHERE ${sql}`)
    .get(...params) as { total: number; count: number };
  return { total: row.total ?? 0, count: row.count ?? 0 };
}

export function getBreakdown(
  db: Database.Database,
  filter: Pick<PaymentFilter, 'dateFrom' | 'dateTo'>
): { items: BreakdownItem[]; grandTotal: number } {
  const { sql, params } = buildFilterWhere(filter);
  const items = db
    .prepare(
      `SELECT payee, SUM(amount) AS total, COUNT(*) AS count
       FROM payments
       WHERE ${sql}
       GROUP BY payee
       ORDER BY total DESC, payee ASC`
    )
    .all(...params) as BreakdownItem[];

  const grandTotal = items.reduce((acc, item) => acc + item.total, 0);
  return { items, grandTotal };
}

export function insertPayment(
  db: Database.Database,
  input: NewPaymentInput
): { inserted: boolean; id?: number; duplicate?: boolean } {
  const ref = input.reference?.trim() || null;

  if (ref) {
    const existing = db
      .prepare('SELECT id FROM payments WHERE reference = ? LIMIT 1')
      .get(ref) as { id: number } | undefined;
    if (existing) {
      return { inserted: false, duplicate: true, id: existing.id };
    }
  }

  const info = db
    .prepare(
      `INSERT INTO payments (amount, payee, payee_nickname, method, date, source, reference, confirmed)
       VALUES (@amount, @payee, @payee_nickname, @method, @date, @source, @reference, @confirmed)`
    )
    .run({
      amount: Math.round(input.amount),
      payee: input.payee.trim(),
      payee_nickname: input.payee_nickname?.trim() || null,
      method: input.method,
      date: input.date,
      source: input.source,
      reference: ref,
      confirmed: input.confirmed ?? 1,
    });

  return { inserted: true, id: Number(info.lastInsertRowid) };
}
