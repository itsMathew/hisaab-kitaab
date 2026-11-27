import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { BindParams, Database as SqlJsDatabase, SqlJsStatic } from 'sql.js';

let sqlModulePromise: Promise<SqlJsStatic> | null = null;

function getSqlModule(): Promise<SqlJsStatic> {
  if (!sqlModulePromise) {
    sqlModulePromise = initSqlJs();
  }
  return sqlModulePromise;
}

function toSqlJsParams(args: unknown[]): BindParams | undefined {
  if (args.length === 0) return undefined;
  if (
    args.length === 1 &&
    args[0] !== null &&
    typeof args[0] === 'object' &&
    !Array.isArray(args[0]) &&
    !(args[0] instanceof Uint8Array)
  ) {
    const obj = args[0] as Record<string, unknown>;
    const mapped: Record<string, string | number | Uint8Array | null> = {};
    for (const [k, v] of Object.entries(obj)) {
      const key = k.startsWith('@') || k.startsWith(':') || k.startsWith('$') ? k : `@${k}`;
      mapped[key] = (v === undefined ? null : v) as string | number | Uint8Array | null;
    }
    return mapped;
  }
  return args.map((v) => (v === undefined ? null : v)) as Array<string | number | Uint8Array | null>;
}

export interface PreparedStatement {
  get(...args: unknown[]): unknown;
  all(...args: unknown[]): unknown[];
  run(...args: unknown[]): { lastInsertRowid: number; changes: number };
}

export class SqliteDb {
  private readonly inner: SqlJsDatabase;
  private readonly filePath: string | null;
  private inTransaction = false;

  constructor(inner: SqlJsDatabase, filePath: string | null) {
    this.inner = inner;
    this.filePath = filePath;
  }

  static async open(dbPath: string): Promise<SqliteDb> {
    const SQL = await getSqlModule();
    if (dbPath === ':memory:') {
      return new SqliteDb(new SQL.Database(), null);
    }

    const resolved = path.resolve(dbPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    const data = fs.existsSync(resolved) ? fs.readFileSync(resolved) : undefined;
    const inner = data ? new SQL.Database(data) : new SQL.Database();
    return new SqliteDb(inner, resolved);
  }

  private persist(): void {
    if (!this.filePath || this.inTransaction) return;
    const bytes = this.inner.export();
    fs.writeFileSync(this.filePath, Buffer.from(bytes));
  }

  exec(sql: string): void {
    this.inner.exec(sql);
    this.persist();
  }

  prepare(sql: string): PreparedStatement {
    return {
      get: (...args: unknown[]): unknown => {
        const stmt = this.inner.prepare(sql);
        try {
          const bound = toSqlJsParams(args);
          if (bound) stmt.bind(bound);
          if (!stmt.step()) return undefined;
          return stmt.getAsObject();
        } finally {
          stmt.free();
        }
      },
      all: (...args: unknown[]): unknown[] => {
        const stmt = this.inner.prepare(sql);
        try {
          const bound = toSqlJsParams(args);
          if (bound) stmt.bind(bound);
          const rows: unknown[] = [];
          while (stmt.step()) {
            rows.push(stmt.getAsObject());
          }
          return rows;
        } finally {
          stmt.free();
        }
      },
      run: (...args: unknown[]): { lastInsertRowid: number; changes: number } => {
        const stmt = this.inner.prepare(sql);
        try {
          const bound = toSqlJsParams(args);
          if (bound) stmt.bind(bound);
          stmt.step();
        } finally {
          stmt.free();
        }
        const changes = this.inner.getRowsModified();
        const rowidRes = this.inner.exec('SELECT last_insert_rowid() AS id');
        const lastId = Number(rowidRes[0]?.values?.[0]?.[0] ?? 0);
        this.persist();
        return { lastInsertRowid: lastId, changes };
      },
    };
  }

  transaction<T>(fn: (arg: T) => void): (arg: T) => void {
    return (arg: T) => {
      this.inTransaction = true;
      this.inner.exec('BEGIN TRANSACTION');
      try {
        fn(arg);
        this.inner.exec('COMMIT');
      } catch (err) {
        this.inner.exec('ROLLBACK');
        throw err;
      } finally {
        this.inTransaction = false;
      }
      this.persist();
    };
  }

  close(): void {
    this.persist();
    this.inner.close();
  }
}
