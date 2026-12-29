import { todayIST } from '@atithi/shared';
import snapshot from '../demo/snapshot.json';
import { createApp } from './app';
import type { Env } from './env';
import { errorBody } from './lib/errors';

/**
 * The separate DEMO server (wrangler.demo.jsonc): the same app, on its own database that holds only made-up data
 * (scripts/demo/seed.mjs). Anyone may sign in as any job, so this must never point at the live database.
 * The data starts again by itself each new day, and when someone taps "Start the demo again".
 */
export interface Snapshot { at: string; hotel: string; homes: string; tables: { name: string; cols: string[]; rows: (string | number | null)[][] }[] }
const SNAP = snapshot as Snapshot;
const DAY = 86_400_000;
/** The start of the Indian day a moment falls in. */
const dayStart = (ms: number) => Date.parse(`${todayIST(new Date(ms))}T00:00:00+05:30`);

/** Moves every date in the picture so that "today" is today: earlier days by whole days, today's moments by the exact time passed. */
export function moveDates(value: string, from: number, to: number): string {
  const start = dayStart(from);
  const days = Math.round((dayStart(to) - start) / DAY) * DAY;
  return value.replace(/\b(\d{4}-\d{2}-\d{2})(T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)?/g, (all, d: string, t?: string) => {
    if (!t) return Number.isNaN(Date.parse(d)) ? all : new Date(Date.parse(d) + days).toISOString().slice(0, 10);
    const ms = Date.parse(all);
    return new Date(ms + (ms < start ? days : to - from)).toISOString();
  });
}

/** Empties the demo database and fills it from the picture, all or nothing. */
export async function resetDemo(db: D1Database, now = Date.now()) {
  const from = Date.parse(SNAP.at);
  const names = (await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name NOT LIKE '\\_cf%' ESCAPE '\\' AND name != 'd1_migrations'").all<{ name: string }>()).results.map((r) => r.name);
  const month = todayIST(new Date(now)).slice(0, 7);
  await db.batch([
    db.prepare('PRAGMA defer_foreign_keys = on'),
    ...names.map((n) => db.prepare(`DELETE FROM ${n}`)),
    ...SNAP.tables.map((t) => {
      const rows = t.rows.map((r) => r.map((v, i) => (typeof v !== 'string' ? v : t.cols[i] === 'deduct_month' ? month : moveDates(v, from, now))));
      return db.prepare(`INSERT INTO ${t.name} (${t.cols.join(', ')}) SELECT ${t.cols.map((_, i) => `json_extract(value, '$[${i}]')`).join(', ')} FROM json_each(?)`).bind(JSON.stringify(rows));
    }),
    // People came in a few hours before now, so today's shifts start around then too; otherwise everyone looks hours late.
    db.prepare(`UPDATE shifts SET start_time = (SELECT strftime('%H:00', a.check_in_at, '+360 minutes') FROM attendance a WHERE a.staff_id = shifts.staff_id AND a.date = shifts.date),
      end_time = (SELECT strftime('%H:00', a.check_in_at, '+900 minutes') FROM attendance a WHERE a.staff_id = shifts.staff_id AND a.date = shifts.date)
      WHERE date = ? AND EXISTS (SELECT 1 FROM attendance a WHERE a.staff_id = shifts.staff_id AND a.date = shifts.date)`).bind(todayIST(new Date(now))),
  ]);
}

const app = createApp();
const json = (body: unknown, status = 200) => Response.json(body, { status });
/** The day this copy of the server last saw fresh data, so most requests skip the check. */
let fresh = '';
let busy: Promise<void> | null = null;
/** When the data was last filled: the first property is "created" at that moment. */
const filledAt = async (db: D1Database) => (await db.prepare('SELECT created_at FROM orgs WHERE id = ?').bind(SNAP.hotel).first<{ created_at: string }>())?.created_at;

export default {
  async fetch(req: Request, env: Env & { DEMO?: string }, ctx: ExecutionContext) {
    // Two switches must both be on, so this can never run by mistake on the real server.
    if (env.DEMO !== '1' || env.AUTH_DEV_BYPASS !== '1') return json(errorBody('not_found', 'No such route.'), 404);
    const path = new URL(req.url).pathname;
    try {
      if (path === '/demo/reset' && req.method === 'POST') {
        const last = await filledAt(env.DB);
        // Two phones asking together, or someone tapping again and again, share one fresh start.
        if (!last || Date.now() - Date.parse(last) > 60_000) await (busy ??= resetDemo(env.DB).finally(() => { busy = null; }));
        fresh = todayIST();
        return json({ ok: true });
      }
      if (fresh !== todayIST()) {
        const last = await filledAt(env.DB);
        if (!last || todayIST(new Date(last)) !== todayIST()) await (busy ??= resetDemo(env.DB).finally(() => { busy = null; }));
        fresh = todayIST();
      }
    } catch (e) {
      console.error('Demo reset', e instanceof Error ? e.message : typeof e);
      return json(errorBody('demo_reset', 'The demo could not start again. Please try once more.'), 500);
    }
    return app.fetch(req, env, ctx);
  },
} satisfies ExportedHandler<Env & { DEMO?: string }>;
