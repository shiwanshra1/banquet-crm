import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { HelpInput, HelpReplyInput, addDays, todayIST } from '@atithi/shared';
import type { AppEnv } from '../env';
import { all, audit, first, newId, nowIso } from '../lib/db';
import { ApiError, notFound, parse } from '../lib/errors';
import { requireOrg } from '../middleware/auth';

/**
 * AtithiFlow's own staff: the emails in the ADMIN_EMAILS secret (never in the code, which is public).
 * Google must have confirmed the email, so nobody can get in by typing someone else's address.
 */
export function isAdmin(c: Context<AppEnv>): boolean {
  const { email, emailVerified } = c.get('caller');
  const list = (c.env.ADMIN_EMAILS ?? '').toLowerCase().split(/[\s,]+/).filter(Boolean);
  return !!email && emailVerified === true && list.includes(email.toLowerCase());
}

/** Notes that this person opened the app today. It must never stop them from working, so a failure is ignored. */
export const markOpen = (c: Context<AppEnv>) =>
  c.env.DB.prepare('INSERT INTO app_opens (uid, org_id, day, role, last_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(uid, org_id, day) DO UPDATE SET opens = opens + 1, last_at = excluded.last_at, role = excluded.role')
    .bind(c.get('caller').uid, c.get('orgId'), todayIST(), c.get('role'), nowIso()).run().catch(() => undefined);

// ── What owners and staff see: ask for help, read the answer ──────────────
export const help = new Hono<AppEnv>();
help.use('*', requireOrg);
help.get('/', async (c) => {
  const rows = await all(c.env.DB, 'SELECT id, kind, message, status, reply, created_at AS createdAt, replied_at AS repliedAt FROM help_requests WHERE uid = ? AND org_id = ? ORDER BY created_at DESC LIMIT 50', c.get('caller').uid, c.get('orgId'));
  return c.json({ requests: rows });
});
help.post('/', async (c) => {
  const b = parse(HelpInput, await c.req.json());
  const { uid } = c.get('caller');
  const n = await first<{ n: number }>(c.env.DB, 'SELECT COUNT(*) AS n FROM help_requests WHERE uid = ? AND created_at > ?', uid, new Date(Date.now() - 86_400_000).toISOString());
  if ((n?.n ?? 0) >= 10) throw new ApiError(429, 'too_many', 'You have sent 10 messages today. We will answer those first.');
  const id = newId('hq');
  await c.env.DB.prepare('INSERT INTO help_requests (id, org_id, uid, kind, message, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, c.get('orgId'), uid, b.kind, b.message, nowIso()).run();
  return c.json({ id }, 201);
});

// ── The super admin dashboard ─────────────────────────────────────────────
/** Counts, names and sign-ins only. Guests, leads, bills and amounts of a property are never shown here. */
export const admin = new Hono<AppEnv>();
admin.use('*', createMiddleware<AppEnv>(async (c, next) => {
  // The same answer as a page that does not exist.
  if (!isAdmin(c)) throw notFound('Page');
  await next();
}));

const HELP = `SELECT h.id, h.kind, h.message, h.status, h.reply, h.created_at AS createdAt, h.replied_at AS repliedAt, o.id AS orgId, o.name AS property, o.city, u.name, u.email, m.role
  FROM help_requests h JOIN orgs o ON o.id = h.org_id LEFT JOIN users u ON u.uid = h.uid LEFT JOIN members m ON m.org_id = h.org_id AND m.uid = h.uid`;
/** Last time anybody used a property: opened the app, or (before openings were counted) changed something in it. */
const LAST = "MAX(COALESCE((SELECT MAX(last_at) FROM app_opens a WHERE a.org_id = o.id), ''), COALESCE((SELECT MAX(at) FROM audit_log l WHERE l.org_id = o.id), ''))";

admin.get('/', async (c) => {
  const db = c.env.DB;
  const today = todayIST();
  const week = addDays(today, -6);
  const month = addDays(today, -29);
  const from = new Date(Date.parse(`${month}T00:00:00+05:30`)).toISOString();
  const quiet = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const [orgs, people, roles, staff, opens, days, helpOpen, latest, attention] = await Promise.all([
    all<{ type: string; n: number; fresh: number }>(db, 'SELECT venue_type AS type, COUNT(*) AS n, SUM(created_at >= ?) AS fresh FROM orgs GROUP BY venue_type ORDER BY n DESC', from),
    first<{ signed: number; fresh: number; owners: number; working: number; alone: number }>(db, "SELECT (SELECT COUNT(*) FROM users) AS signed, (SELECT COUNT(*) FROM users WHERE created_at >= ?) AS fresh, (SELECT COUNT(DISTINCT uid) FROM members WHERE role = 'owner') AS owners, (SELECT COUNT(DISTINCT uid) FROM members WHERE role != 'owner') AS working, (SELECT COUNT(*) FROM users u WHERE NOT EXISTS (SELECT 1 FROM members m WHERE m.uid = u.uid)) AS alone", from),
    all<{ role: string; n: number; today: number; week: number }>(db, 'SELECT m.role, COUNT(*) AS n, SUM(EXISTS (SELECT 1 FROM app_opens a WHERE a.uid = m.uid AND a.org_id = m.org_id AND a.day = ?)) AS today, SUM(EXISTS (SELECT 1 FROM app_opens a WHERE a.uid = m.uid AND a.org_id = m.org_id AND a.day >= ?)) AS week FROM members m GROUP BY m.role ORDER BY n DESC', today, week),
    first<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM staff WHERE active = 1'),
    first<{ today: number; week: number; month: number; since: string | null }>(db, 'SELECT COUNT(DISTINCT CASE WHEN day = ? THEN uid END) AS today, COUNT(DISTINCT CASE WHEN day >= ? THEN uid END) AS week, COUNT(DISTINCT uid) AS month, (SELECT MIN(day) FROM app_opens) AS since FROM app_opens WHERE day >= ?', today, week, month),
    all<{ day: string; people: number }>(db, 'SELECT day, COUNT(DISTINCT uid) AS people FROM app_opens WHERE day >= ? GROUP BY day', addDays(today, -13)),
    first<{ open: number; complaints: number }>(db, "SELECT COUNT(*) AS open, COALESCE(SUM(kind = 'complaint'), 0) AS complaints FROM help_requests WHERE status = 'open'"),
    all(db, `${HELP} WHERE h.status = 'open' ORDER BY h.kind = 'complaint' DESC, h.created_at LIMIT 3`),
    all<{ id: string; name: string; city: string; last: string; created: string; members: number; waiting: number }>(db, `SELECT * FROM (SELECT o.id, o.name, o.city, ${LAST} AS last, o.created_at AS created, (SELECT COUNT(*) FROM members m WHERE m.org_id = o.id) AS members, (SELECT COUNT(*) FROM join_requests j WHERE j.org_id = o.id AND j.status = 'pending' AND j.created_at < ?) AS waiting FROM orgs o) WHERE waiting > 0 OR (last < ? AND created < ?) OR (members = 1 AND created < ?) ORDER BY waiting DESC, last DESC LIMIT 20`, new Date(Date.now() - 2 * 86_400_000).toISOString(), quiet, quiet, new Date(Date.now() - 3 * 86_400_000).toISOString()),
  ]);
  return c.json({
    today, properties: { total: orgs.reduce((s, o) => s + o.n, 0), fresh: orgs.reduce((s, o) => s + o.fresh, 0), byType: orgs.map((o) => ({ type: o.type, n: o.n })) },
    people: { ...people, staffRecords: staff?.n ?? 0 }, roles, active: opens,
    days: Array.from({ length: 14 }, (_, i) => addDays(today, i - 13)).map((d) => ({ date: d, people: days.find((x) => x.day === d)?.people ?? 0 })),
    help: { open: helpOpen?.open ?? 0, complaints: helpOpen?.complaints ?? 0, latest },
    attention: attention.map((a) => ({ id: a.id, name: a.name, city: a.city, why: a.waiting ? 'waiting' : a.last < quiet && a.created < quiet ? 'quiet' : 'alone', waiting: a.waiting, lastAt: a.last || undefined })),
  });
});

admin.get('/properties', async (c) => {
  const q = `%${(c.req.query('q') ?? '').trim().slice(0, 60).replace(/[%_]/g, '')}%`;
  const rows = await all(c.env.DB, `SELECT o.id, o.name, o.city, o.venue_type AS type, o.phone, o.created_at AS createdAt, NULLIF(${LAST}, '') AS lastAt,
      (SELECT COALESCE(u.name, u.email) FROM members m JOIN users u ON u.uid = m.uid WHERE m.org_id = o.id AND m.role = 'owner' ORDER BY m.created_at LIMIT 1) AS owner,
      (SELECT COUNT(*) FROM members m WHERE m.org_id = o.id) AS logins, (SELECT COUNT(*) FROM staff s WHERE s.org_id = o.id AND s.active = 1) AS staff
    FROM orgs o WHERE o.name LIKE ? OR o.city LIKE ? OR EXISTS (SELECT 1 FROM members m JOIN users u ON u.uid = m.uid WHERE m.org_id = o.id AND m.role = 'owner' AND (u.name LIKE ? OR u.email LIKE ?)) ORDER BY o.created_at DESC LIMIT 200`, q, q, q, q);
  return c.json({ properties: rows });
});

admin.get('/properties/:id', async (c) => {
  const db = c.env.DB;
  const id = c.req.param('id');
  const o = await first<Record<string, unknown>>(db, 'SELECT id, name, city, venue_type AS type, phone, created_at AS createdAt FROM orgs WHERE id = ?', id);
  if (!o) throw notFound('Property');
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [people, used, asked] = await Promise.all([
    all(db, 'SELECT u.name, u.email, m.role, m.created_at AS joinedAt, (SELECT MAX(last_at) FROM app_opens a WHERE a.uid = m.uid AND a.org_id = m.org_id) AS lastAt, (SELECT COUNT(*) FROM app_opens a WHERE a.uid = m.uid AND a.org_id = m.org_id AND a.day >= ?) AS days FROM members m LEFT JOIN users u ON u.uid = m.uid WHERE m.org_id = ? ORDER BY m.role != \'owner\', m.role, u.name LIMIT 300', addDays(todayIST(), -29), id),
    first(db, 'SELECT (SELECT COUNT(*) FROM leads WHERE org_id = ?1 AND created_at >= ?2) AS leads, (SELECT COUNT(*) FROM bookings WHERE org_id = ?1 AND created_at >= ?2) AS bookings, (SELECT COUNT(*) FROM stays WHERE org_id = ?1 AND created_at >= ?2) AS stays, (SELECT COUNT(*) FROM orders WHERE org_id = ?1 AND opened_at >= ?2) AS orders, (SELECT COUNT(*) FROM audit_log WHERE org_id = ?1 AND at >= ?2) AS changes', id, since),
    all(db, `${HELP} WHERE h.org_id = ? ORDER BY h.created_at DESC LIMIT 20`, id),
  ]);
  return c.json({ property: o, people, used, help: asked });
});

/** Who opened the app, latest first. `role` narrows it to one job. */
admin.get('/logins', async (c) => {
  const role = c.req.query('role') ?? '';
  const rows = await all(c.env.DB, `SELECT u.name, u.email, m.role, o.id AS orgId, o.name AS property, MAX(a.last_at) AS lastAt, COUNT(*) AS days, SUM(a.opens) AS opens
    FROM app_opens a JOIN members m ON m.uid = a.uid AND m.org_id = a.org_id JOIN orgs o ON o.id = a.org_id LEFT JOIN users u ON u.uid = a.uid
    WHERE a.day >= ? AND (? = '' OR m.role = ?) GROUP BY a.uid, a.org_id ORDER BY lastAt DESC LIMIT 200`, addDays(todayIST(), -29), role, role);
  return c.json({ logins: rows });
});

admin.get('/help', async (c) => {
  const done = c.req.query('status') === 'done';
  return c.json({ requests: await all(c.env.DB, `${HELP} WHERE h.status = ? ORDER BY ${done ? 'h.replied_at DESC' : "h.kind = 'complaint' DESC, h.created_at"} LIMIT 200`, done ? 'done' : 'open') });
});
admin.post('/help/:id', async (c) => {
  const b = parse(HelpReplyInput, await c.req.json());
  const h = await first<{ id: string }>(c.env.DB, 'SELECT id FROM help_requests WHERE id = ?', c.req.param('id'));
  if (!h) throw notFound('Message');
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE help_requests SET reply = ?, status = ?, replied_at = ? WHERE id = ?').bind(b.reply, b.done ? 'done' : 'open', nowIso(), h.id),
    audit(c.env.DB, { uid: c.get('caller').uid, action: 'help_reply', entity: 'help', entityId: h.id }),
  ]);
  return c.json({ ok: true });
});
