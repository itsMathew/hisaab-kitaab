import crypto from 'node:crypto';
import { isSupportedLanguage, Language } from '../i18n/types';
import { SqliteDb } from './sqlite';

export interface UserState {
  user_id: string;
  preferred_language: Language;
  last_payee: string | null;
  last_date_from: string | null;
  last_date_to: string | null;
  stt_failures: number;
  updated_at: string;
}

export interface PendingCashEntry {
  user_id: string;
  amount: number;
  payee: string;
  date: string;
  created_at: string;
}

export function getUserState(db: SqliteDb, userId: string): UserState {
  const existing = db
    .prepare('SELECT * FROM users WHERE user_id = ?')
    .get(userId) as (Omit<UserState, 'preferred_language'> & { preferred_language: string }) | undefined;

  if (existing) {
    return {
      ...existing,
      preferred_language: isSupportedLanguage(existing.preferred_language)
        ? existing.preferred_language
        : 'hi',
    };
  }

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO users (user_id, preferred_language, stt_failures, updated_at)
     VALUES (?, 'hi', 0, ?)`
  ).run(userId, now);

  return {
    user_id: userId,
    preferred_language: 'hi',
    last_payee: null,
    last_date_from: null,
    last_date_to: null,
    stt_failures: 0,
    updated_at: now,
  };
}

export function setUserLanguage(db: SqliteDb, userId: string, language: Language): void {
  getUserState(db, userId);
  db.prepare('UPDATE users SET preferred_language = ?, updated_at = ? WHERE user_id = ?').run(
    language,
    new Date().toISOString(),
    userId
  );
}

export function updateUserContext(
  db: SqliteDb,
  userId: string,
  context: { lastPayee?: string | null; lastDateFrom?: string | null; lastDateTo?: string | null }
): void {
  const current = getUserState(db, userId);
  const nextPayee = context.lastPayee !== undefined ? context.lastPayee : current.last_payee;
  const nextFrom = context.lastDateFrom !== undefined ? context.lastDateFrom : current.last_date_from;
  const nextTo = context.lastDateTo !== undefined ? context.lastDateTo : current.last_date_to;

  db.prepare(
    `UPDATE users
     SET last_payee = ?, last_date_from = ?, last_date_to = ?, updated_at = ?
     WHERE user_id = ?`
  ).run(nextPayee, nextFrom, nextTo, new Date().toISOString(), userId);
}

export function incrementSttFailures(db: SqliteDb, userId: string): number {
  const current = getUserState(db, userId);
  const next = current.stt_failures + 1;
  db.prepare('UPDATE users SET stt_failures = ?, updated_at = ? WHERE user_id = ?').run(
    next,
    new Date().toISOString(),
    userId
  );
  return next;
}

export function resetSttFailures(db: SqliteDb, userId: string): void {
  getUserState(db, userId);
  db.prepare('UPDATE users SET stt_failures = 0, updated_at = ? WHERE user_id = ?').run(
    new Date().toISOString(),
    userId
  );
}

export function getPendingCash(db: SqliteDb, userId: string): PendingCashEntry | null {
  const row = db
    .prepare('SELECT * FROM pending_cash WHERE user_id = ?')
    .get(userId) as PendingCashEntry | undefined;
  return row ?? null;
}

export function setPendingCash(
  db: SqliteDb,
  userId: string,
  entry: { amount: number; payee: string; date: string }
): void {
  db.prepare(
    `INSERT INTO pending_cash (user_id, amount, payee, date, created_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       amount = excluded.amount,
       payee = excluded.payee,
       date = excluded.date,
       created_at = excluded.created_at`
  ).run(userId, Math.round(entry.amount), entry.payee.trim(), entry.date, new Date().toISOString());
}

export function clearPendingCash(db: SqliteDb, userId: string): void {
  db.prepare('DELETE FROM pending_cash WHERE user_id = ?').run(userId);
}

export type PendingActionType = 'edit' | 'delete';

export interface PendingActionEntry {
  user_id: string;
  action_type: PendingActionType;
  payment_id: number;
  old_amount: number;
  new_amount: number | null;
  payee: string;
  date: string;
  created_at: string;
}

export function getPendingAction(db: SqliteDb, userId: string): PendingActionEntry | null {
  const row = db
    .prepare('SELECT * FROM pending_actions WHERE user_id = ?')
    .get(userId) as PendingActionEntry | undefined;
  return row ?? null;
}

export function setPendingAction(
  db: SqliteDb,
  userId: string,
  entry: {
    actionType: PendingActionType;
    paymentId: number;
    oldAmount: number;
    newAmount?: number | null;
    payee: string;
    date: string;
  }
): void {
  db.prepare(
    `INSERT INTO pending_actions (user_id, action_type, payment_id, old_amount, new_amount, payee, date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       action_type = excluded.action_type,
       payment_id = excluded.payment_id,
       old_amount = excluded.old_amount,
       new_amount = excluded.new_amount,
       payee = excluded.payee,
       date = excluded.date,
       created_at = excluded.created_at`
  ).run(
    userId,
    entry.actionType,
    entry.paymentId,
    Math.round(entry.oldAmount),
    entry.newAmount !== undefined && entry.newAmount !== null ? Math.round(entry.newAmount) : null,
    entry.payee.trim(),
    entry.date,
    new Date().toISOString()
  );
}

export function clearPendingAction(db: SqliteDb, userId: string): void {
  db.prepare('DELETE FROM pending_actions WHERE user_id = ?').run(userId);
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateUserPairingCode(db: SqliteDb, userId: string): string {
  getUserState(db, userId);
  let raw = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    raw += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  const code = `HK-${raw}`;
  db.prepare('UPDATE users SET pairing_code = ?, updated_at = ? WHERE user_id = ?').run(
    code,
    new Date().toISOString(),
    userId
  );
  return code;
}

export function findUserByPairingCode(db: SqliteDb, code: string): string | null {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return null;
  const row = db
    .prepare('SELECT user_id FROM users WHERE UPPER(pairing_code) = ? LIMIT 1')
    .get(normalized) as { user_id: string } | undefined;
  return row?.user_id ?? null;
}
