import { SqliteDb } from './sqlite';

let dbInstance: SqliteDb | null = null;

function formatIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function daysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return formatIsoDate(d);
}

export function createTables(db: SqliteDb): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'simulator-user',
      amount INTEGER NOT NULL,
      payee TEXT NOT NULL,
      payee_nickname TEXT,
      method TEXT NOT NULL CHECK (method IN ('upi', 'bank', 'cash')),
      date TEXT NOT NULL,
      source TEXT NOT NULL CHECK (source IN ('sms', 'voice', 'seed')),
      reference TEXT,
      confirmed INTEGER NOT NULL DEFAULT 1
    );

    CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(date);
    CREATE INDEX IF NOT EXISTS idx_payments_payee ON payments(payee);

    CREATE TABLE IF NOT EXISTS users (
      user_id TEXT PRIMARY KEY,
      preferred_language TEXT NOT NULL DEFAULT 'hi',
      last_payee TEXT,
      last_date_from TEXT,
      last_date_to TEXT,
      stt_failures INTEGER NOT NULL DEFAULT 0,
      pairing_code TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pending_cash (
      user_id TEXT PRIMARY KEY,
      amount INTEGER NOT NULL,
      payee TEXT NOT NULL,
      date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pending_actions (
      user_id TEXT PRIMARY KEY,
      action_type TEXT NOT NULL CHECK (action_type IN ('edit', 'delete')),
      payment_id INTEGER NOT NULL,
      old_amount INTEGER NOT NULL,
      new_amount INTEGER,
      payee TEXT NOT NULL,
      date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  // Migrate existing DBs created before user_id / pairing_code were added
  const cols = db.prepare('PRAGMA table_info(payments)').all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === 'user_id')) {
    db.exec(`ALTER TABLE payments ADD COLUMN user_id TEXT NOT NULL DEFAULT 'simulator-user';`);
  }
  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'pairing_code')) {
    db.exec(`ALTER TABLE users ADD COLUMN pairing_code TEXT;`);
  }

  db.exec(`
    DROP INDEX IF EXISTS idx_payments_reference;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_user_reference
      ON payments(user_id, reference)
      WHERE reference IS NOT NULL AND reference != '';
    CREATE INDEX IF NOT EXISTS idx_payments_user_id ON payments(user_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_pairing_code
      ON users(pairing_code)
      WHERE pairing_code IS NOT NULL AND pairing_code != '';
  `);

  // Ensure the built-in web simulator / demo user always has HK-DEMO01
  db.prepare(
    `INSERT INTO users (user_id, preferred_language, stt_failures, pairing_code, updated_at)
     VALUES ('simulator-user', 'hi', 0, 'HK-DEMO01', ?)
     ON CONFLICT(user_id) DO UPDATE SET
       pairing_code = COALESCE(users.pairing_code, 'HK-DEMO01')`
  ).run(new Date().toISOString());
}

export function seedPaymentsIfEmpty(db: SqliteDb): void {
  const row = db.prepare('SELECT COUNT(*) AS count FROM payments').get() as { count: number };
  if (row.count > 0) return;

  const insert = db.prepare(`
    INSERT INTO payments (amount, payee, payee_nickname, method, date, source, reference, confirmed)
    VALUES (@amount, @payee, @payee_nickname, @method, @date, 'seed', @reference, 1)
  `);

  const seedRows = [
    {
      amount: 500,
      payee: 'Rahul Sharma',
      payee_nickname: 'Rahul',
      method: 'upi',
      date: daysAgo(2),
      reference: 'SEED-UPI-1001',
    },
    {
      amount: 1850,
      payee: 'Electricity Bill (BESCOM)',
      payee_nickname: 'electricity bill, light bill, bijli bill',
      method: 'upi',
      date: daysAgo(4),
      reference: 'SEED-UPI-1002',
    },
    {
      amount: 1500,
      payee: 'Sunita Devi',
      payee_nickname: 'Sunita, maid, didi',
      method: 'cash',
      date: daysAgo(5),
      reference: 'SEED-CASH-1003',
    },
    {
      amount: 850,
      payee: 'Fresh Mart Groceries',
      payee_nickname: 'groceries, sabzi, kirana',
      method: 'upi',
      date: daysAgo(6),
      reference: 'SEED-UPI-1004',
    },
    {
      amount: 650,
      payee: 'Apollo Medical Shop',
      payee_nickname: 'medical shop, medicine, dawai, pharmacy',
      method: 'upi',
      date: daysAgo(8),
      reference: 'SEED-UPI-1005',
    },
    {
      amount: 450,
      payee: 'Kirana Groceries',
      payee_nickname: 'groceries, rashan',
      method: 'cash',
      date: daysAgo(1),
      reference: 'SEED-CASH-1006',
    },
  ];

  const tx = db.transaction((items: typeof seedRows) => {
    for (const item of items) {
      insert.run(item);
    }
  });
  tx(seedRows);
}

export async function initDb(dbPath: string): Promise<SqliteDb> {
  if (dbInstance) {
    return dbInstance;
  }
  const db = await SqliteDb.open(dbPath);
  createTables(db);
  seedPaymentsIfEmpty(db);
  dbInstance = db;
  return db;
}

export async function createTestDb(): Promise<SqliteDb> {
  const db = await SqliteDb.open(':memory:');
  createTables(db);
  seedPaymentsIfEmpty(db);
  return db;
}

export function getDb(): SqliteDb {
  if (!dbInstance) {
    throw new Error('Database not initialized. Call initDb() first.');
  }
  return dbInstance;
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
