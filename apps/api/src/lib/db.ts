/** Short sortable ids: time prefix + random. */
export function newId(prefix: string): string {
  const t = Date.now().toString(36);
  const r = crypto.getRandomValues(new Uint8Array(6));
  return `${prefix}_${t}${[...r].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 8)}`;
}

/** 6-character invite code without look-alike characters (0/O, 1/I). */
export function inviteCode(): string {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = crypto.getRandomValues(new Uint8Array(6));
  return [...r].map((b) => A[b % A.length]).join('');
}

export const nowIso = () => new Date().toISOString();
export const bool = (v: unknown) => v === 1 || v === true;
export const jsonArr = <T>(s: unknown): T[] => {
  try {
    const v = JSON.parse(String(s ?? '[]'));
    return Array.isArray(v) ? (v as T[]) : [];
  } catch {
    return [];
  }
};

export async function all<T = Record<string, unknown>>(db: D1Database, sql: string, ...args: unknown[]): Promise<T[]> {
  const r = await db.prepare(sql).bind(...args).all<T>();
  return r.results ?? [];
}

export async function first<T = Record<string, unknown>>(db: D1Database, sql: string, ...args: unknown[]): Promise<T | null> {
  return (await db.prepare(sql).bind(...args).first<T>()) ?? null;
}

export async function run(db: D1Database, sql: string, ...args: unknown[]) {
  return db.prepare(sql).bind(...args).run();
}

/** One line in the activity feed. `summary` is the readable text the owner sees ("Logged a wedding enquiry from Sharma"). */
export function audit(db: D1Database, p: { orgId?: string; uid: string; action: string; entity: string; entityId?: string; summary?: string }) {
  return db.prepare('INSERT INTO audit_log (id, org_id, uid, action, entity, entity_id, at, summary) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(newId('au'), p.orgId ?? null, p.uid, p.action, p.entity, p.entityId ?? null, nowIso(), p.summary ?? null);
}

/** SHA-256 hex of a string (keys, tokens, PINs are stored only as hashes). */
export async function sha256(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** URL-safe random token. */
export function randomToken(bytes = 24): string {
  const r = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...r)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Builds "col = ?" SET clauses from an object, skipping undefined values. */
export function setClause(cols: Record<string, unknown>): { sql: string; args: unknown[] } | null {
  const set = Object.entries(cols).filter(([, v]) => v !== undefined);
  if (!set.length) return null;
  return { sql: set.map(([k]) => `${k} = ?`).join(', '), args: set.map(([, v]) => v) };
}

/** Start and end (UTC ISO) of an IST calendar day, for timestamp columns. */
export function istDayRange(date: string): { start: string; end: string } {
  const t = Date.parse(`${date}T00:00:00+05:30`);
  return { start: new Date(t).toISOString(), end: new Date(t + 86_400_000).toISOString() };
}

/** Cancels holds whose time ran out and frees their slots. Optional scope narrows it to one space+date. */
export async function releaseExpiredHolds(db: D1Database, scope?: { spaceId: string; date: string }) {
  const now = nowIso();
  const where = scope ? ' AND space_id = ? AND date = ?' : '';
  const args = scope ? [now, scope.spaceId, scope.date] : [now];
  const expired = await all<{ id: string }>(db, `SELECT id FROM bookings WHERE status = 'hold' AND hold_expires_at <= ?${where}`, ...args);
  if (!expired.length) return 0;
  const stmts = expired.flatMap(({ id }) => [
    db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ? AND status = 'hold'").bind(id),
    db.prepare('DELETE FROM booking_slots WHERE booking_id = ?').bind(id),
  ]);
  await db.batch(stmts);
  return expired.length;
}
