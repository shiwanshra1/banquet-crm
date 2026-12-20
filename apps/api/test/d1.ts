/**
 * A minimal D1 stand-in over Node's built-in SQLite (same engine as D1), so API tests run the real SQL,
 * including the UNIQUE slot guard. `batch` is atomic like D1's.
 */
import { readdirSync, readFileSync } from 'node:fs';

interface Sqlite {
  exec(sql: string): void;
  prepare(sql: string): { all(...a: unknown[]): unknown[]; get(...a: unknown[]): unknown; run(...a: unknown[]): { changes: number | bigint } };
}

const norm = (a: unknown[]) => a.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));

class Stmt {
  constructor(private db: Sqlite, readonly sql: string, readonly args: unknown[] = []) {}
  bind(...args: unknown[]) {
    return new Stmt(this.db, this.sql, args);
  }
  async first<T>(col?: string): Promise<T | null> {
    const row = this.db.prepare(this.sql).get(...norm(this.args)) as Record<string, unknown> | undefined;
    if (!row) return null;
    return (col ? row[col] : { ...row }) as T;
  }
  async all<T>() {
    const rows = this.db.prepare(this.sql).all(...norm(this.args)) as T[];
    return { results: rows.map((r) => ({ ...(r as object) })) as T[], success: true, meta: {} };
  }
  async run() {
    return this.exec();
  }
  exec() {
    const r = this.db.prepare(this.sql).run(...norm(this.args));
    return { success: true, meta: { changes: Number(r.changes) }, results: [] };
  }
}

export async function makeD1(): Promise<D1Database> {
  const { DatabaseSync } = (await import('node:sqlite' as string)) as { DatabaseSync: new (p: string) => Sqlite };
  const db = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(f, dir), 'utf8'));
  const d1 = {
    prepare: (sql: string) => new Stmt(db, sql),
    async batch(stmts: Stmt[]) {
      db.exec('BEGIN');
      try {
        const out = stmts.map((s) => s.exec());
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    exec: async (sql: string) => db.exec(sql),
    raw: db,
  };
  return d1 as unknown as D1Database;
}
