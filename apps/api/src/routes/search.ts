import { Hono, type Context } from 'hono';
import type { AppEnv } from '../env';
import { all, first } from '../lib/db';
import { waitingFor } from '../lib/waiting';
import { has, requireOrg } from '../middleware/auth';

/** Search across the whole property. Each kind of record appears only to people who may open it. */
export const search = new Hono<AppEnv>();
search.use('*', requireOrg);

const isHomes = async (c: Context<AppEnv>) => (await first<{ t: string }>(c.env.DB, 'SELECT venue_type AS t FROM orgs WHERE id = ?', c.get('orgId')))?.t === 'airbnb';

interface Hit { kind: string; icon: string; title: string; sub: string; path: string }

search.get('/', async (c) => {
  const q = (c.req.query('q') ?? '').trim().slice(0, 60);
  if (q.length < 2) return c.json({ q, hits: [] });
  const org = c.get('orgId');
  const db = c.env.DB;
  // % and _ are wildcards in LIKE; people never mean them that way.
  const like = `%${q.replace(/[%_]/g, '')}%`;
  const digits = q.replace(/\D/g, '');
  const phone = digits.length >= 4 ? `%${digits.slice(-10)}%` : '\u0000';
  type R = Record<string, string | number | null>;
  const find = async (ok: boolean, sql: string, args: unknown[], to: (r: R) => Hit) => (ok ? (await all<R>(db, sql, ...args)).map(to) : []);
  const homes = await isHomes(c);
  const groups = await Promise.all([
    find(has(c, 'events.view'), 'SELECT id, title, date, status FROM bookings WHERE org_id = ? AND (title LIKE ? OR client_name LIKE ? OR client_phone LIKE ?) ORDER BY date DESC LIMIT 6', [org, like, like, has(c, 'crm.manage') ? phone : '\u0000'],
      (r) => ({ kind: 'Event', icon: 'party-popper', title: String(r.title), sub: `${r.date} · ${r.status}`, path: `/booking/${r.id}` })),
    find(has(c, 'crm.manage'), 'SELECT id, name, phone, stage FROM leads WHERE org_id = ? AND (name LIKE ? OR phone LIKE ?) ORDER BY updated_at DESC LIMIT 6', [org, like, phone],
      (r) => ({ kind: 'Lead', icon: 'account-search-outline', title: String(r.name), sub: `${r.phone} · ${String(r.stage).replace('_', ' ')}`, path: `/lead/${r.id}` })),
    find(has(c, 'rooms.manage'), 'SELECT s.id, s.guest_name, s.check_in, s.status, r.number FROM stays s JOIN rooms r ON r.id = s.room_id WHERE s.org_id = ? AND (s.guest_name LIKE ? OR s.guest_phone LIKE ? OR r.number = ? OR s.invoice_no LIKE ?) ORDER BY s.check_in DESC LIMIT 6', [org, like, phone, q, like],
      (r) => ({ kind: 'Guest', icon: 'bed-outline', title: String(r.guest_name), sub: `${homes ? '' : 'Room '}${r.number} · ${r.check_in}`, path: homes ? `/homes/stay/${r.id}` : `/folio/${r.id}` })),
    find(has(c, 'inventory.view'), 'SELECT id, name, category, unit FROM items WHERE org_id = ? AND active = 1 AND name LIKE ? ORDER BY name LIMIT 6', [org, like],
      (r) => ({ kind: 'Stock', icon: 'package-variant-closed', title: String(r.name), sub: String(r.category), path: `/stock/${r.id}` })),
    find(has(c, 'hrms.manage'), 'SELECT id, name, title, phone FROM staff WHERE org_id = ? AND active = 1 AND (name LIKE ? OR phone LIKE ?) ORDER BY name LIMIT 6', [org, like, phone],
      (r) => ({ kind: 'Staff', icon: 'account-hard-hat-outline', title: String(r.name), sub: String(r.title || 'Staff'), path: `/hr/staff?id=${r.id}` })),
    find(has(c, 'inventory.view'), 'SELECT id, name, phone FROM vendors WHERE org_id = ? AND (name LIKE ? OR phone LIKE ?) ORDER BY name LIMIT 4', [org, like, phone],
      (r) => ({ kind: 'Supplier', icon: 'truck-outline', title: String(r.name), sub: String(r.phone ?? ''), path: '/stock/pos' })),
    find(has(c, 'pos.use'), 'SELECT id, name, category FROM menu_items WHERE org_id = ? AND active = 1 AND name LIKE ? ORDER BY name LIMIT 4', [org, like],
      (r) => ({ kind: 'Dish', icon: 'silverware-fork-knife', title: String(r.name), sub: String(r.category ?? 'Menu'), path: homes ? '/cafe/setup' : '/cafe' })),
  ]);
  return c.json({ q, hits: groups.flat() });
});

/** The bell: everything that waits for this person. `stamp` changes when something new comes in. */
export const inbox = new Hono<AppEnv>();
inbox.use('*', requireOrg);
inbox.get('/', async (c) => {
  let items = await waitingFor(c);
  // Homes have no night audit and no hotel room pages: guests and cleaning are on their own home page.
  if (await isHomes(c)) items = items.filter((i) => i.path !== '/night-audit').map((i) => (/^\/(rooms|housekeeping|command)\b/.test(i.path) ? { ...i, path: '/' } : i));
  return c.json({ items, stamp: items.map((i) => `${i.key}:${i.count}`).join('|') });
});
