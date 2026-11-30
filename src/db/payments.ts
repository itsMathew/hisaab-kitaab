import { SqliteDb } from './sqlite';

export type PaymentMethod = 'upi' | 'bank' | 'cash';
export type PaymentSource = 'sms' | 'voice' | 'seed';

export const DEFAULT_USER_ID = 'simulator-user';

export interface PaymentRow {
  id: number;
  user_id: string;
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
  userId?: string;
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
  userId?: string;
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
  const userId = filter.userId ?? DEFAULT_USER_ID;
  const clauses: string[] = ['confirmed = 1', 'user_id = ?'];
  const params: unknown[] = [userId];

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

export function listPayments(
  db: SqliteDb,
  limit = 100,
  userId = DEFAULT_USER_ID,
  dateFrom?: string,
  dateTo?: string
): PaymentRow[] {
  const clauses: string[] = ['user_id = ?'];
  const params: unknown[] = [userId];
  if (dateFrom) {
    clauses.push('date >= ?');
    params.push(dateFrom);
  }
  if (dateTo) {
    clauses.push('date <= ?');
    params.push(dateTo);
  }
  params.push(limit);
  return db
    .prepare(`SELECT * FROM payments WHERE ${clauses.join(' AND ')} ORDER BY date DESC, id DESC LIMIT ?`)
    .all(...params) as PaymentRow[];
}

export function getPaymentById(
  db: SqliteDb,
  userId: string,
  paymentId: number
): PaymentRow | null {
  const row = db
    .prepare('SELECT * FROM payments WHERE id = ? AND user_id = ? LIMIT 1')
    .get(paymentId, userId) as PaymentRow | undefined;
  return row ?? null;
}

export function updatePaymentById(
  db: SqliteDb,
  userId: string,
  paymentId: number,
  updates: { amount?: number; payee?: string; date?: string }
): PaymentRow | null {
  const existing = getPaymentById(db, userId, paymentId);
  if (!existing) return null;

  const nextAmount =
    typeof updates.amount === 'number' && Number.isFinite(updates.amount) && updates.amount > 0
      ? Math.round(updates.amount)
      : existing.amount;
  const nextPayee =
    typeof updates.payee === 'string' && updates.payee.trim()
      ? updates.payee.trim()
      : existing.payee;
  const nextDate =
    typeof updates.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(updates.date.trim())
      ? updates.date.trim()
      : existing.date;

  db.prepare('UPDATE payments SET amount = ?, payee = ?, date = ? WHERE id = ? AND user_id = ?').run(
    nextAmount,
    nextPayee,
    nextDate,
    paymentId,
    userId
  );

  return getPaymentById(db, userId, paymentId);
}

export function listDistinctPayees(
  db: SqliteDb,
  userId = DEFAULT_USER_ID,
  limit = 50
): string[] {
  const rows = db
    .prepare(
      `SELECT DISTINCT payee FROM payments
       WHERE confirmed = 1 AND user_id = ?
       ORDER BY id DESC LIMIT ?`
    )
    .all(userId, limit) as Array<{ payee: string }>;
  return rows.map((r) => r.payee);
}

function phoneticKey(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/aa/g, 'a')
    .replace(/ph/g, 'f')
    .replace(/w/g, 'v')
    .replace(/sh/g, 's')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/(.)\1+/g, '$1');
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

function isFuzzyTokenMatch(queryToken: string, candidateToken: string): boolean {
  const qNorm = queryToken.toLowerCase().replace(/[^a-z0-9]/g, '');
  const cNorm = candidateToken.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!qNorm || !cNorm) return false;
  if (qNorm === cNorm) return true;

  const qPhon = phoneticKey(qNorm);
  const cPhon = phoneticKey(cNorm);
  if (qPhon && qPhon === cPhon) return true;

  if (qNorm[0] !== cNorm[0]) return false;
  const minLen = Math.min(qPhon.length, cPhon.length);
  const dist = levenshtein(qPhon, cPhon);
  if (minLen >= 5) return dist <= 1;
  return false;
}

const GENERIC_PAYEE_WORDS = new Set(['bill', 'shop', 'mart', 'store', 'devi', 'sharma', 'kumar']);

export function findMatchingPayees(
  db: SqliteDb,
  payeeQuery: string,
  userId = DEFAULT_USER_ID
): string[] {
  const trimmed = payeeQuery.trim().toLowerCase();
  if (!trimmed) return [];
  const pattern = `%${trimmed}%`;
  const rows = db
    .prepare(
      `SELECT DISTINCT payee FROM payments
       WHERE confirmed = 1 AND user_id = ?
         AND (LOWER(payee) LIKE ? OR LOWER(COALESCE(payee_nickname, '')) LIKE ?)
       ORDER BY payee ASC`
    )
    .all(userId, pattern, pattern) as Array<{ payee: string }>;

  if (rows.length > 0) {
    return rows.map((r) => r.payee);
  }

  // Fallback: phonetic / typo-tolerant matching across distinct payees
  const queryTokens = trimmed
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !GENERIC_PAYEE_WORDS.has(t));
  if (queryTokens.length === 0) return [];

  const allPayees = db
    .prepare(
      'SELECT DISTINCT payee, payee_nickname FROM payments WHERE confirmed = 1 AND user_id = ? ORDER BY payee ASC'
    )
    .all(userId) as Array<{ payee: string; payee_nickname: string | null }>;

  const matched: string[] = [];
  for (const row of allPayees) {
    const candidateTokens = `${row.payee} ${row.payee_nickname ?? ''}`
      .toLowerCase()
      .split(/[\s,()]+/)
      .filter((t) => t.length >= 2 && !GENERIC_PAYEE_WORDS.has(t));

    const allQueryTokensMatch = queryTokens.every((qt) =>
      candidateTokens.some((ct) => isFuzzyTokenMatch(qt, ct))
    );
    if (allQueryTokensMatch) {
      matched.push(row.payee);
    }
  }

  return matched;
}

export function checkPayment(db: SqliteDb, filter: PaymentFilter): PaymentRow[] {
  const { sql, params } = buildFilterWhere(filter);
  return db
    .prepare(`SELECT * FROM payments WHERE ${sql} ORDER BY date DESC, id DESC`)
    .all(...params) as PaymentRow[];
}

export function getTotalSpent(
  db: SqliteDb,
  filter: PaymentFilter
): { total: number; count: number } {
  const { sql, params } = buildFilterWhere(filter);
  const row = db
    .prepare(`SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count FROM payments WHERE ${sql}`)
    .get(...params) as { total: number; count: number };
  return { total: row.total ?? 0, count: row.count ?? 0 };
}

export function getBreakdown(
  db: SqliteDb,
  filter: Pick<PaymentFilter, 'userId' | 'dateFrom' | 'dateTo'>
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
  db: SqliteDb,
  input: NewPaymentInput
): { inserted: boolean; id?: number; duplicate?: boolean } {
  const userId = input.userId?.trim() || DEFAULT_USER_ID;
  const ref = input.reference?.trim() || null;

  if (ref) {
    const existing = db
      .prepare('SELECT id FROM payments WHERE user_id = ? AND reference = ? LIMIT 1')
      .get(userId, ref) as { id: number } | undefined;
    if (existing) {
      return { inserted: false, duplicate: true, id: existing.id };
    }
  }

  const info = db
    .prepare(
      `INSERT INTO payments (user_id, amount, payee, payee_nickname, method, date, source, reference, confirmed)
       VALUES (@user_id, @amount, @payee, @payee_nickname, @method, @date, @source, @reference, @confirmed)`
    )
    .run({
      user_id: userId,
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

export function updatePaymentAmount(
  db: SqliteDb,
  userId: string,
  paymentId: number,
  newAmount: number
): boolean {
  const info = db
    .prepare('UPDATE payments SET amount = ? WHERE id = ? AND user_id = ?')
    .run(Math.round(newAmount), paymentId, userId);
  return Number(info.changes) > 0;
}

export function deletePaymentById(
  db: SqliteDb,
  userId: string,
  paymentId: number
): boolean {
  const info = db
    .prepare('DELETE FROM payments WHERE id = ? AND user_id = ?')
    .run(paymentId, userId);
  return Number(info.changes) > 0;
}
