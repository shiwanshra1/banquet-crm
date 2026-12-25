import { Hono } from 'hono';
import { z } from 'zod';
import { STOCK_OUTLETS, TransferInput, addDays, todayIST, type OutletType } from '@atithi/shared';
import type { AppEnv } from '../env';
import { IN_LIST, all, audit, first, list, newId, nowIso } from '../lib/db';
import { ApiError, notFound, parse } from '../lib/errors';
import { requireOrg, requirePerm } from '../middleware/auth';

/**
 * Stock by place: the main store (`main`) and each outlet that keeps its own store. Transfers are two
 * moves with the same transfer id (−qty out of one place, +qty into the other), so property totals never change.
 */
export const stock = new Hono<AppEnv>();
stock.use('*', requireOrg);
const manage = requirePerm('inventory.manage');
const view = requirePerm('inventory.view');

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const locParam = (v: string) => (v === 'main' ? null : v);

async function checkLocation(db: D1Database, orgId: string, loc: string | null) {
  if (loc === null) return { id: 'main', name: 'Main store' };
  const o = await first<{ id: string; name: string; shares_with: string | null }>(db, 'SELECT id, name, shares_with FROM outlets WHERE id = ? AND org_id = ? AND active = 1', loc, orgId);
  if (!o) throw notFound('Outlet');
  if (o.shares_with) throw new ApiError(400, 'shared_store', `${o.name} uses another outlet's store. Send stock there instead.`);
  return o;
}

/** On-hand per item at one place. */
async function onHandAt(db: D1Database, orgId: string, loc: string | null, itemIds?: string[]) {
  const filter = itemIds?.length ? ` AND item_id IN ${IN_LIST}` : '';
  const rows = await all<{ item_id: string; q: number }>(db, `SELECT item_id, SUM(qty) AS q FROM stock_moves WHERE org_id = ? AND location_id IS ?${filter} GROUP BY item_id`, orgId, loc, ...(itemIds?.length ? [list(itemIds)] : []));
  return new Map(rows.map((r) => [r.item_id, round3(r.q)]));
}

/** Every place that holds stock, with item count, value, and last 30 days' wastage. */
stock.get('/locations', view, async (c) => {
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const since = `${addDays(todayIST(), -30)}T00:00:00Z`;
  const [outlets, value, waste] = await Promise.all([
    all<{ id: string; name: string; type: OutletType; shares_with: string | null }>(db, 'SELECT id, name, type, shares_with FROM outlets WHERE org_id = ? AND active = 1 ORDER BY created_at', orgId),
    all<{ loc: string | null; items: number; v: number }>(db, 'SELECT loc, COUNT(*) AS items, SUM(v) AS v FROM (SELECT m.location_id AS loc, m.item_id, SUM(m.qty) * i.cost_paise AS v, SUM(m.qty) AS q FROM stock_moves m JOIN items i ON i.id = m.item_id WHERE m.org_id = ? GROUP BY m.location_id, m.item_id) WHERE q > 0 GROUP BY loc', orgId),
    all<{ loc: string | null; v: number }>(db, "SELECT m.location_id AS loc, SUM(-m.qty * i.cost_paise) AS v FROM stock_moves m JOIN items i ON i.id = m.item_id WHERE m.org_id = ? AND m.type = 'wastage' AND m.created_at >= ? GROUP BY m.location_id", orgId, since),
  ]);
  const of = (loc: string | null) => ({ items: value.find((v) => v.loc === loc)?.items ?? 0, valuePaise: Math.round(value.find((v) => v.loc === loc)?.v ?? 0), wastage30Paise: Math.round(waste.find((w) => w.loc === loc)?.v ?? 0) });
  return c.json({
    locations: [
      { id: 'main', name: 'Main store', type: 'main', ...of(null) },
      ...outlets.filter((o) => !o.shares_with && STOCK_OUTLETS.includes(o.type)).map((o) => ({ id: o.id, name: o.name, type: o.type, ...of(o.id) })),
    ],
    sharing: outlets.filter((o) => o.shares_with).map((o) => ({ id: o.id, name: o.name, uses: o.shares_with })),
  });
});

/** Items and quantities at one place. */
stock.get('/at/:loc', view, async (c) => {
  const loc = locParam(c.req.param('loc'));
  const place = await checkLocation(c.env.DB, c.get('orgId'), loc);
  const items = await all<{ id: string; name: string; unit: string; category: string; cost_paise: number; reorder_level: number }>(c.env.DB, 'SELECT id, name, unit, category, cost_paise, reorder_level FROM items WHERE org_id = ? AND active = 1 ORDER BY category, name', c.get('orgId'));
  const qty = await onHandAt(c.env.DB, c.get('orgId'), loc);
  return c.json({
    place,
    items: items.map((i) => ({ id: i.id, name: i.name, unit: i.unit, category: i.category, onHand: qty.get(i.id) ?? 0, valuePaise: Math.round((qty.get(i.id) ?? 0) * i.cost_paise), low: loc === null && (qty.get(i.id) ?? 0) <= i.reorder_level })),
  });
});

/** Send stock from one place to another (main store → cafe, cafe → main for returns, …). */
stock.post('/transfers', manage, async (c) => {
  const t = parse(TransferInput, await c.req.json());
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const [from, to] = await Promise.all([checkLocation(db, orgId, t.from), checkLocation(db, orgId, t.to)]);
  const ids = [...new Set(t.lines.map((l) => l.itemId))];
  const known = await all<{ id: string; name: string }>(db, `SELECT id, name FROM items WHERE org_id = ? AND id IN ${IN_LIST}`, orgId, list(ids));
  if (known.length !== ids.length) throw notFound('Item');
  const have = await onHandAt(db, orgId, t.from, ids);
  const need = new Map<string, number>();
  for (const l of t.lines) need.set(l.itemId, round3((need.get(l.itemId) ?? 0) + l.qty));
  for (const [itemId, q] of need) {
    if ((have.get(itemId) ?? 0) < q) throw new ApiError(409, 'not_enough_stock', `Not enough ${known.find((k) => k.id === itemId)?.name} in ${from.name}.`, { itemId, onHand: have.get(itemId) ?? 0 });
  }
  const id = newId('tr');
  const at = nowIso();
  const uid = c.get('caller').uid;
  const note = t.note || `${from.name} → ${to.name}`;
  const ins = (itemId: string, q: number, loc: string | null) => db.prepare("INSERT INTO stock_moves (id, org_id, item_id, type, qty, note, by_uid, created_at, location_id, transfer_id) VALUES (?, ?, ?, 'transfer', ?, ?, ?, ?, ?, ?)").bind(newId('mv'), orgId, itemId, q, note, uid, at, loc, id);
  await db.batch([
    ...[...need].flatMap(([itemId, q]) => [ins(itemId, -q, t.from), ins(itemId, q, t.to)]),
    audit(db, { orgId, uid, action: 'transfer', entity: 'stock', entityId: id, summary: `Sent ${need.size} item${need.size > 1 ? 's' : ''} from ${from.name} to ${to.name}` }),
  ]);
  return c.json({ id }, 201);
});

stock.get('/transfers', view, async (c) => {
  const rows = await all<{ transfer_id: string; created_at: string; note: string; location_id: string | null; item: string; unit: string; qty: number; by_name: string | null }>(c.env.DB,
    `SELECT m.transfer_id, m.created_at, m.note, m.location_id, i.name AS item, i.unit, m.qty, u.name AS by_name FROM stock_moves m JOIN items i ON i.id = m.item_id LEFT JOIN users u ON u.uid = m.by_uid
     WHERE m.org_id = ? AND m.transfer_id IS NOT NULL AND m.qty > 0 ORDER BY m.created_at DESC LIMIT 300`, c.get('orgId'));
  const by = new Map<string, { id: string; at: string; note: string; to: string; byName: string; lines: { item: string; unit: string; qty: number }[] }>();
  for (const r of rows) {
    const t = by.get(r.transfer_id) ?? { id: r.transfer_id, at: r.created_at, note: r.note, to: r.location_id ?? 'main', byName: r.by_name ?? '', lines: [] };
    t.lines.push({ item: r.item, unit: r.unit, qty: r.qty });
    by.set(r.transfer_id, t);
  }
  return c.json({ transfers: [...by.values()].slice(0, 60) });
});

/** Use or waste stock at an outlet (kitchen issue, spoilt milk, broken glass…). */
stock.post('/at/:loc/use', manage, async (c) => {
  const b = parse(z.object({ type: z.enum(['issue', 'wastage']), lines: z.array(z.object({ itemId: z.string(), qty: z.number().positive() })).min(1).max(100), reason: z.string().max(80).optional(), note: z.string().max(200).default('') }), await c.req.json());
  const loc = locParam(c.req.param('loc'));
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const place = await checkLocation(db, orgId, loc);
  const have = await onHandAt(db, orgId, loc, b.lines.map((l) => l.itemId));
  // The same item twice on one list counts together.
  const need = new Map<string, number>();
  for (const l of b.lines) need.set(l.itemId, round3((need.get(l.itemId) ?? 0) + l.qty));
  for (const l of b.lines) if ((have.get(l.itemId) ?? 0) < need.get(l.itemId)!) throw new ApiError(409, 'not_enough_stock', `Not enough stock in ${place.name}.`, { itemId: l.itemId, onHand: have.get(l.itemId) ?? 0 });
  const at = nowIso();
  await db.batch([
    ...b.lines.map((l) => db.prepare('INSERT INTO stock_moves (id, org_id, item_id, type, qty, reason, note, by_uid, created_at, location_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(newId('mv'), orgId, l.itemId, b.type, -l.qty, b.reason ?? null, b.note, c.get('caller').uid, at, loc)),
    audit(db, { orgId, uid: c.get('caller').uid, action: b.type, entity: 'stock', summary: `${b.type === 'wastage' ? 'Wasted' : 'Used'} ${b.lines.length} item${b.lines.length > 1 ? 's' : ''} at ${place.name}${b.reason ? ` (${b.reason})` : ''}` }),
  ]);
  return c.json({ added: b.lines.length }, 201);
});

/** Count an outlet's shelf; differences become adjustments at that place. */
stock.post('/at/:loc/count', manage, async (c) => {
  const b = parse(z.object({ counts: z.array(z.object({ itemId: z.string(), counted: z.number().min(0) })).min(1).max(500) }), await c.req.json());
  const loc = locParam(c.req.param('loc'));
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const place = await checkLocation(db, orgId, loc);
  const ids = [...new Set(b.counts.map((x) => x.itemId))];
  if (ids.length !== b.counts.length) throw new ApiError(400, 'invalid', 'An item is in this count twice.');
  if ((await all(db, `SELECT id FROM items WHERE org_id = ? AND id IN ${IN_LIST}`, orgId, list(ids))).length !== ids.length) throw notFound('Item');
  const have = await onHandAt(db, orgId, loc);
  const diffs = b.counts.map((x) => ({ itemId: x.itemId, diff: round3(x.counted - (have.get(x.itemId) ?? 0)) })).filter((d) => d.diff !== 0);
  if (diffs.length) {
    const at = nowIso();
    await db.batch([
      ...diffs.map((d) => db.prepare("INSERT INTO stock_moves (id, org_id, item_id, type, qty, note, by_uid, created_at, location_id) VALUES (?, ?, ?, 'adjust', ?, 'Stock count', ?, ?, ?)").bind(newId('mv'), orgId, d.itemId, d.diff, c.get('caller').uid, at, loc)),
      audit(db, { orgId, uid: c.get('caller').uid, action: 'count', entity: 'stock', summary: `Counted stock at ${place.name}: ${diffs.length} difference${diffs.length > 1 ? 's' : ''}` }),
    ]);
  }
  return c.json({ adjusted: diffs });
});
