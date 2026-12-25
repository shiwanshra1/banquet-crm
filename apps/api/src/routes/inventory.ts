import { Hono } from 'hono';
import {
  CountInput, ItemInput, MoveInput, PackageInput, PoInput, VendorInput, addDays, expectedVsActual, expiringSoon, movers,
  reorderPlan, reservations, round3, signedQty, todayIST, type Unit,
} from '@atithi/shared';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { IN_LIST, all, audit, first, jsonArr, list, newId, nowIso } from '../lib/db';
import { ApiError, notFound, parse, parsePatch } from '../lib/errors';
import { requireAny, requireOrg, requirePerm } from '../middleware/auth';

export const inventory = new Hono<AppEnv>();
inventory.use('*', requireOrg, requirePerm('inventory.view'));
const manage = requirePerm('inventory.manage');

const LOOKBACK_DAYS = 28;

interface ItemRow { id: string; name: string; category: string; unit: Unit; reorder_level: number; cost_paise: number; shelf_life_days: number; on_hand: number; main_qty: number; used: number }

/** Items with on-hand (ledger sum) and outflow over the look-back window. One query. */
async function itemsWithStock(db: D1Database, orgId: string) {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86_400_000).toISOString();
  return all<ItemRow>(
    db,
    `SELECT i.id, i.name, i.category, i.unit, i.reorder_level, i.cost_paise, i.shelf_life_days,
       COALESCE((SELECT SUM(m.qty) FROM stock_moves m WHERE m.item_id = i.id), 0) AS on_hand,
       COALESCE((SELECT SUM(m.qty) FROM stock_moves m WHERE m.item_id = i.id AND m.location_id IS NULL), 0) AS main_qty,
       COALESCE((SELECT -SUM(m.qty) FROM stock_moves m WHERE m.item_id = i.id AND m.type IN ('issue', 'wastage') AND m.created_at >= ?), 0) AS used
     FROM items i WHERE i.org_id = ? AND i.active = 1 ORDER BY i.name`,
    since, orgId,
  );
}

async function upcomingReservations(db: D1Database, orgId: string, days: number) {
  const from = todayIST();
  const [bookings, lines] = await Promise.all([
    all<{ id: string; date: string; status: 'hold' | 'confirmed'; guests: number; package_id: string | null; hold_expires_at: string | null }>(db, "SELECT id, date, status, guests, package_id, hold_expires_at FROM bookings WHERE org_id = ? AND status IN ('hold', 'confirmed') AND date BETWEEN ? AND ?", orgId, from, addDays(from, days)),
    all<{ package_id: string; item_id: string; qty_per_plate: number }>(db, 'SELECT l.package_id, l.item_id, l.qty_per_plate FROM package_lines l JOIN packages p ON p.id = l.package_id WHERE p.org_id = ?', orgId),
  ]);
  const pk = new Map<string, { id: string; lines: { itemId: string; qtyPerPlate: number }[] }>();
  for (const l of lines) {
    const p = pk.get(l.package_id) ?? { id: l.package_id, lines: [] };
    p.lines.push({ itemId: l.item_id, qtyPerPlate: l.qty_per_plate });
    pk.set(l.package_id, p);
  }
  return reservations(
    bookings.map((b) => ({ id: b.id, date: b.date, status: b.status, guests: b.guests, packageId: b.package_id ?? undefined, holdExpiresAt: b.hold_expires_at ?? undefined })),
    [...pk.values()], from, days,
  );
}

// ── Items ─────────────────────────────────────────────────────────────────
inventory.get('/items', async (c) => {
  const days = Math.min(30, Math.max(1, Number(c.req.query('days') ?? 7) || 7));
  const [rows, reserved] = await Promise.all([itemsWithStock(c.env.DB, c.get('orgId')), upcomingReservations(c.env.DB, c.get('orgId'), days)]);
  const plan = reorderPlan(
    rows.map((r) => ({ itemId: r.id, name: r.name, unit: r.unit, onHand: round3(r.on_hand), reorderLevel: r.reorder_level, avgDailyUse: round3(r.used / LOOKBACK_DAYS), costPaise: r.cost_paise })),
    reserved, days,
  );
  const cat = new Map(rows.map((r) => [r.id, r]));
  return c.json({ days, items: plan.map((p) => ({ ...p, mainQty: round3(cat.get(p.itemId)?.main_qty ?? 0), category: cat.get(p.itemId)?.category, shelfLifeDays: cat.get(p.itemId)?.shelf_life_days })) });
});

inventory.post('/items', manage, async (c) => {
  const b = parse(ItemInput.extend({ openingQty: z.number().min(0).optional() }), await c.req.json());
  const id = newId('it');
  const stmts = [c.env.DB.prepare('INSERT INTO items (id, org_id, name, category, unit, reorder_level, cost_paise, shelf_life_days) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, c.get('orgId'), b.name, b.category, b.unit, b.reorderLevel, b.costPaise, b.shelfLifeDays)];
  if (b.openingQty) stmts.push(c.env.DB.prepare("INSERT INTO stock_moves (id, org_id, item_id, type, qty, unit_cost_paise, note, by_uid, created_at) VALUES (?, ?, ?, 'adjust', ?, ?, 'Opening stock', ?, ?)").bind(newId('mv'), c.get('orgId'), id, b.openingQty, b.costPaise, c.get('caller').uid, nowIso()));
  await c.env.DB.batch(stmts);
  return c.json({ id }, 201);
});

inventory.patch('/items/:id', manage, async (c) => {
  const b = parsePatch(ItemInput.partial().extend({ active: z.boolean().optional() }), await c.req.json());
  if (b.unit !== undefined) {
    const it = await first<{ unit: string; moves: number }>(c.env.DB, 'SELECT unit, (SELECT COUNT(*) FROM stock_moves m WHERE m.item_id = items.id) AS moves FROM items WHERE id = ? AND org_id = ?', c.req.param('id'), c.get('orgId'));
    if (it && it.unit !== b.unit && it.moves > 0) throw new ApiError(409, 'unit_in_use', `This item already has entries in ${it.unit}. Changing the unit would make old quantities wrong. Add a new item instead.`, { fields: { unit: 'Already in use' } });
  }
  const cols: Record<string, unknown> = { name: b.name, category: b.category, unit: b.unit, reorder_level: b.reorderLevel, cost_paise: b.costPaise, shelf_life_days: b.shelfLifeDays, active: b.active === undefined ? undefined : b.active ? 1 : 0 };
  const set = Object.entries(cols).filter(([, v]) => v !== undefined);
  if (!set.length) return c.json({ ok: true });
  const r = await c.env.DB.prepare(`UPDATE items SET ${set.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ? AND org_id = ?`).bind(...set.map(([, v]) => v), c.req.param('id'), c.get('orgId')).run();
  if (!r.meta.changes) throw notFound('Item');
  return c.json({ ok: true });
});

inventory.get('/items/:id/moves', async (c) => {
  const it = await first(c.env.DB, 'SELECT id, name, unit FROM items WHERE id = ? AND org_id = ?', c.req.param('id'), c.get('orgId'));
  if (!it) throw notFound('Item');
  const moves = await all(c.env.DB, 'SELECT id, type, qty, unit_cost_paise AS unitCostPaise, booking_id AS bookingId, reason, expires_on AS expiresOn, note, created_at AS createdAt FROM stock_moves WHERE item_id = ? AND org_id = ? ORDER BY created_at DESC LIMIT 200', c.req.param('id'), c.get('orgId'));
  return c.json({ item: it, moves });
});

// ── Ledger ────────────────────────────────────────────────────────────────
inventory.post('/moves', manage, async (c) => {
  const body = (await c.req.json()) as { moves?: unknown };
  const adds = parse(z.object({ moves: z.array(MoveInput).min(1).max(200) }), Array.isArray(body?.moves) ? body : { moves: [body] }).moves;
  const orgId = c.get('orgId');
  const ids = [...new Set(adds.map((m) => m.itemId))];
  // These moves happen in the main store, so only what is in the main store counts (not the cafe's own shelf).
  const known = await all<{ id: string; name: string; on_hand: number }>(c.env.DB, `SELECT i.id, i.name, COALESCE((SELECT SUM(qty) FROM stock_moves m WHERE m.item_id = i.id AND m.location_id IS NULL), 0) AS on_hand FROM items i WHERE i.org_id = ? AND i.id IN ${IN_LIST}`, orgId, list(ids));
  const events = [...new Set(adds.map((m) => m.bookingId).filter((x): x is string => !!x))];
  if (events.length && (await all(c.env.DB, `SELECT id FROM bookings WHERE org_id = ? AND id IN ${IN_LIST}`, orgId, list(events))).length !== events.length) throw notFound('Booking');
  if (known.length !== ids.length) throw notFound('Item');
  // Never issue or waste more than is on hand.
  const left = new Map(known.map((k) => [k.id, k.on_hand]));
  for (const m of adds) {
    const q = signedQty(m.type, m.qty);
    const after = round3((left.get(m.itemId) ?? 0) + q);
    if (after < 0) throw new ApiError(409, 'not_enough_stock', `Only ${round3(left.get(m.itemId) ?? 0)} of ${known.find((k) => k.id === m.itemId)!.name} is left in the main store.`, { itemId: m.itemId, onHand: left.get(m.itemId) });
    left.set(m.itemId, after);
  }
  const at = nowIso();
  await c.env.DB.batch(
    adds.map((m) =>
      c.env.DB.prepare('INSERT INTO stock_moves (id, org_id, item_id, type, qty, unit_cost_paise, booking_id, reason, expires_on, note, by_uid, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(newId('mv'), orgId, m.itemId, m.type, signedQty(m.type, m.qty), m.unitCostPaise ?? null, m.bookingId ?? null, m.reason ?? null, m.expiresOn ?? null, m.note, c.get('caller').uid, at),
    ),
  );
  return c.json({ added: adds.length }, 201);
});

/** Physical count of the main store (outlets count their own shelf under /stock): differences become `adjust` moves. */
inventory.post('/count', manage, async (c) => {
  const { counts } = parse(CountInput, await c.req.json());
  const rows = await itemsWithStock(c.env.DB, c.get('orgId'));
  const onHand = new Map(rows.map((r) => [r.id, r.main_qty]));
  if (new Set(counts.map((x) => x.itemId)).size !== counts.length) throw new ApiError(400, 'invalid', 'An item is in this count twice.');
  const at = nowIso();
  const diffs = counts.filter((x) => onHand.has(x.itemId)).map((x) => ({ itemId: x.itemId, diff: round3(x.counted - (onHand.get(x.itemId) ?? 0)) })).filter((d) => d.diff !== 0);
  if (diffs.length) {
    await c.env.DB.batch([
      ...diffs.map((d) => c.env.DB.prepare("INSERT INTO stock_moves (id, org_id, item_id, type, qty, note, by_uid, created_at) VALUES (?, ?, ?, 'adjust', ?, 'Stock count', ?, ?)").bind(newId('mv'), c.get('orgId'), d.itemId, d.diff, c.get('caller').uid, at)),
      audit(c.env.DB, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'count', entity: 'inventory', summary: `Counted the main store: ${diffs.length} difference${diffs.length > 1 ? 's' : ''}` }),
    ]);
  }
  return c.json({ adjusted: diffs });
});

// ── Insights ──────────────────────────────────────────────────────────────
inventory.get('/movers', async (c) => {
  const rows = await itemsWithStock(c.env.DB, c.get('orgId'));
  return c.json({ windowDays: LOOKBACK_DAYS, movers: movers(rows.map((r) => ({ itemId: r.id, name: r.name, usedQty: round3(r.used), costPaise: r.cost_paise, onHand: round3(r.on_hand), unit: r.unit }))) });
});

inventory.get('/expiring', async (c) => {
  const today = todayIST();
  const rows = await all<{ item_id: string; name: string; unit: string; qty: number; expires_on: string }>(
    c.env.DB,
    "SELECT m.item_id, i.name, i.unit, m.qty, m.expires_on FROM stock_moves m JOIN items i ON i.id = m.item_id WHERE m.org_id = ? AND m.type = 'purchase' AND m.expires_on IS NOT NULL AND m.expires_on <= ? AND m.expires_on >= ? ORDER BY m.expires_on",
    c.get('orgId'), addDays(today, 7), addDays(today, -3),
  );
  return c.json({ batches: expiringSoon(rows.map((r) => ({ itemId: r.item_id, name: r.name, unit: r.unit, qty: r.qty, expiresOn: r.expires_on })), today, 7) });
});

/** Recipe-expected use for one event vs what was issued against it. */
inventory.get('/events/:bookingId/variance', async (c) => {
  const orgId = c.get('orgId');
  const b = await first<{ id: string; guests: number; actual_guests: number | null; package_id: string | null; title: string }>(c.env.DB, 'SELECT id, guests, actual_guests, package_id, title FROM bookings WHERE id = ? AND org_id = ?', c.req.param('bookingId'), orgId);
  if (!b) throw notFound('Booking');
  const plates = b.actual_guests ?? b.guests;
  const lines = b.package_id ? await all<{ item_id: string; qty_per_plate: number }>(c.env.DB, 'SELECT item_id, qty_per_plate FROM package_lines WHERE package_id = ?', b.package_id) : [];
  const issued = await all<{ item_id: string; q: number }>(c.env.DB, "SELECT item_id, -SUM(qty) AS q FROM stock_moves WHERE booking_id = ? AND org_id = ? AND type IN ('issue', 'return') GROUP BY item_id", b.id, orgId);
  const items = await all<{ id: string; name: string; unit: Unit; cost_paise: number }>(c.env.DB, 'SELECT id, name, unit, cost_paise FROM items WHERE org_id = ?', orgId);
  const r = expectedVsActual(
    Object.fromEntries(lines.map((l) => [l.item_id, l.qty_per_plate * plates])),
    Object.fromEntries(issued.map((i) => [i.item_id, i.q])),
    new Map(items.map((i) => [i.id, { name: i.name, unit: i.unit, costPaise: i.cost_paise }])),
  );
  return c.json({ booking: { id: b.id, title: b.title, plates }, ...r });
});

// ── Menu packages (recipes / BOM) ─────────────────────────────────────────
inventory.get('/packages', async (c) => {
  const pk = await all<{ id: string; name: string; kind: string; plate_paise: number }>(c.env.DB, 'SELECT id, name, kind, plate_paise FROM packages WHERE org_id = ? ORDER BY name', c.get('orgId'));
  const lines = await all<{ package_id: string; item_id: string; qty_per_plate: number; name: string; unit: string; cost_paise: number }>(c.env.DB, 'SELECT l.package_id, l.item_id, l.qty_per_plate, i.name, i.unit, i.cost_paise FROM package_lines l JOIN packages p ON p.id = l.package_id JOIN items i ON i.id = l.item_id WHERE p.org_id = ?', c.get('orgId'));
  return c.json({
    packages: pk.map((p) => {
      const ls = lines.filter((l) => l.package_id === p.id).map((l) => ({ itemId: l.item_id, name: l.name, unit: l.unit, qtyPerPlate: l.qty_per_plate, costPaise: Math.round(l.qty_per_plate * l.cost_paise) }));
      const foodCost = ls.reduce((s, l) => s + l.costPaise, 0);
      return { id: p.id, name: p.name, kind: p.kind, platePaise: p.plate_paise, lines: ls, foodCostPaise: foodCost, foodCostPct: p.plate_paise ? Math.round((foodCost / p.plate_paise) * 1000) / 10 : null };
    }),
  });
});

/** Every item must be this property's own, and appear once. */
async function checkItems(db: D1Database, orgId: string, itemIds: string[]) {
  const ids = [...new Set(itemIds)];
  if (ids.length !== itemIds.length) throw new ApiError(400, 'invalid', 'The same item is on this list twice.', { fields: { lines: 'Item added twice' } });
  if (ids.length && (await all(db, `SELECT id FROM items WHERE org_id = ? AND id IN ${IN_LIST}`, orgId, list(ids))).length !== ids.length) throw notFound('Item');
}

async function writePackage(db: D1Database, orgId: string, id: string, b: z.infer<typeof PackageInput>, create: boolean) {
  await checkItems(db, orgId, b.lines.map((l) => l.itemId));
  const stmts = [
    create
      ? db.prepare('INSERT INTO packages (id, org_id, name, kind, plate_paise) VALUES (?, ?, ?, ?, ?)').bind(id, orgId, b.name, b.kind, b.platePaise)
      : db.prepare('UPDATE packages SET name = ?, kind = ?, plate_paise = ? WHERE id = ? AND org_id = ?').bind(b.name, b.kind, b.platePaise, id, orgId),
    db.prepare('DELETE FROM package_lines WHERE package_id = ?').bind(id),
    ...b.lines.map((l) => db.prepare('INSERT INTO package_lines (package_id, item_id, qty_per_plate) VALUES (?, ?, ?)').bind(id, l.itemId, l.qtyPerPlate)),
  ];
  await db.batch(stmts);
}

inventory.post('/packages', manage, async (c) => {
  const b = parse(PackageInput, await c.req.json());
  const id = newId('pk');
  await writePackage(c.env.DB, c.get('orgId'), id, b, true);
  return c.json({ id }, 201);
});

inventory.put('/packages/:id', manage, async (c) => {
  const b = parse(PackageInput, await c.req.json());
  if (!(await first(c.env.DB, 'SELECT 1 AS x FROM packages WHERE id = ? AND org_id = ?', c.req.param('id'), c.get('orgId')))) throw notFound('Package');
  await writePackage(c.env.DB, c.get('orgId'), c.req.param('id'), b, false);
  return c.json({ ok: true });
});

// ── Vendors & purchase orders ─────────────────────────────────────────────
inventory.get('/vendors', async (c) => {
  const rows = await all<Record<string, unknown>>(c.env.DB, 'SELECT * FROM vendors WHERE org_id = ? ORDER BY name', c.get('orgId'));
  return c.json({ vendors: rows.map((v) => ({ id: v.id, name: v.name, phone: v.phone ?? '', gstin: v.gstin ?? '', categories: jsonArr(v.categories_json) })) });
});

inventory.post('/vendors', manage, async (c) => {
  const v = parse(VendorInput, await c.req.json());
  const id = newId('vd');
  await c.env.DB.prepare('INSERT INTO vendors (id, org_id, name, phone, categories_json, gstin) VALUES (?, ?, ?, ?, ?, ?)').bind(id, c.get('orgId'), v.name, v.phone || null, JSON.stringify(v.categories), v.gstin || null).run();
  return c.json({ id }, 201);
});

inventory.get('/pos', async (c) => {
  const pos = await all<Record<string, unknown>>(c.env.DB, 'SELECT p.*, v.name AS vendor_name, v.phone AS vendor_phone FROM purchase_orders p JOIN vendors v ON v.id = p.vendor_id WHERE p.org_id = ? ORDER BY p.created_at DESC LIMIT 100', c.get('orgId'));
  const lines = await all<Record<string, unknown>>(c.env.DB, 'SELECT l.*, i.name, i.unit FROM po_lines l JOIN purchase_orders p ON p.id = l.po_id JOIN items i ON i.id = l.item_id WHERE p.org_id = ?', c.get('orgId'));
  return c.json({
    pos: pos.map((p) => {
      const ls = lines.filter((l) => l.po_id === p.id).map((l) => ({ itemId: l.item_id, name: l.name, unit: l.unit, qty: l.qty, unitCostPaise: l.unit_cost_paise }));
      return { id: p.id, vendorId: p.vendor_id, vendorName: p.vendor_name, vendorPhone: p.vendor_phone ?? '', status: p.status, expectedOn: p.expected_on ?? undefined, note: p.note, createdAt: p.created_at, receivedAt: p.received_at ?? undefined, paidPaise: p.paid_paise ?? undefined, paidMethod: p.paid_method ?? undefined, paidAt: p.paid_at ?? undefined, lines: ls, totalPaise: ls.reduce((s, l) => s + Math.round(Number(l.qty) * Number(l.unitCostPaise)), 0) };
    }),
  });
});

inventory.post('/pos', manage, async (c) => {
  const b = parse(PoInput, await c.req.json());
  if (!(await first(c.env.DB, 'SELECT 1 AS x FROM vendors WHERE id = ? AND org_id = ?', b.vendorId, c.get('orgId')))) throw notFound('Vendor');
  await checkItems(c.env.DB, c.get('orgId'), b.lines.map((l) => l.itemId));
  const id = newId('po');
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO purchase_orders (id, org_id, vendor_id, status, expected_on, note, created_by, created_at) VALUES (?, ?, ?, 'draft', ?, ?, ?, ?)").bind(id, c.get('orgId'), b.vendorId, b.expectedOn ?? null, b.note, c.get('caller').uid, nowIso()),
    ...b.lines.map((l) => c.env.DB.prepare('INSERT INTO po_lines (po_id, item_id, qty, unit_cost_paise) VALUES (?, ?, ?, ?)').bind(id, l.itemId, l.qty, l.unitCostPaise)),
  ]);
  return c.json({ id }, 201);
});

/** The supplier was paid. Cash comes off the drawer at day close. */
inventory.post('/pos/:id/paid', requireAny('inventory.manage', 'money.view'), async (c) => {
  const b = parse(z.object({ amountPaise: z.number().int().min(1).max(1e11), method: z.enum(['cash', 'upi', 'bank', 'card']) }), await c.req.json());
  const db = c.env.DB;
  const po = await first<{ id: string; status: string; paid_at: string | null; vendor: string }>(db, 'SELECT id, status, paid_at, (SELECT name FROM vendors v WHERE v.id = purchase_orders.vendor_id) AS vendor FROM purchase_orders WHERE id = ? AND org_id = ?', c.req.param('id'), c.get('orgId'));
  if (!po) throw notFound('Purchase order');
  if (po.status !== 'received' && po.status !== 'sent') throw new ApiError(409, 'bad_state', 'Only an order that was sent or received can be paid.');
  const r = await db.prepare('UPDATE purchase_orders SET paid_paise = ?, paid_method = ?, paid_at = ? WHERE id = ? AND paid_at IS NULL').bind(b.amountPaise, b.method, nowIso(), po.id).run();
  if (!r.meta.changes) throw new ApiError(409, 'closed', 'This supplier bill is already paid.');
  await audit(db, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'po_paid', entity: 'po', entityId: po.id, summary: `Paid ₹${b.amountPaise / 100} to ${po.vendor} by ${b.method}` }).run();
  return c.json({ ok: true });
});

/** Mark sent / cancelled, or received: receiving books every line into stock as a purchase. */
inventory.post('/pos/:id/:action{sent|cancelled|received}', manage, async (c) => {
  const action = c.req.param('action') as 'sent' | 'cancelled' | 'received';
  const po = await first<{ id: string; status: string; vendor: string }>(c.env.DB, 'SELECT id, status, (SELECT name FROM vendors v WHERE v.id = purchase_orders.vendor_id) AS vendor FROM purchase_orders WHERE id = ? AND org_id = ?', c.req.param('id'), c.get('orgId'));
  if (!po) throw notFound('Purchase order');
  if (po.status === 'received' || po.status === 'cancelled') throw new ApiError(409, 'closed', `This order is already ${po.status}.`);
  const at = nowIso();
  const stmts: D1PreparedStatement[] = [];
  const stillOpen = "EXISTS (SELECT 1 FROM purchase_orders WHERE id = ? AND status IN ('draft', 'sent'))";
  if (action === 'received') {
    const body = await c.req.json().catch(() => ({}));
    const got = parse(z.object({ lines: z.array(z.object({ itemId: z.string(), qty: z.number().min(0), expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional() })).optional() }), body);
    const lines = await all<{ item_id: string; qty: number; unit_cost_paise: number }>(c.env.DB, 'SELECT item_id, qty, unit_cost_paise FROM po_lines WHERE po_id = ?', po.id);
    for (const l of lines) {
      const g = got.lines?.find((x) => x.itemId === l.item_id);
      const qty = g ? g.qty : l.qty;
      if (qty > 0) stmts.push(c.env.DB.prepare(`INSERT INTO stock_moves (id, org_id, item_id, type, qty, unit_cost_paise, expires_on, note, by_uid, created_at) SELECT ?, ?, ?, 'purchase', ?, ?, ?, ?, ?, ? WHERE ${stillOpen}`).bind(newId('mv'), c.get('orgId'), l.item_id, qty, l.unit_cost_paise, g?.expiresOn ?? null, `PO ${po.id}`, c.get('caller').uid, at, po.id));
      // A free sample or a blank price must not wipe the known cost.
      if (qty > 0 && l.unit_cost_paise > 0) stmts.push(c.env.DB.prepare('UPDATE items SET cost_paise = ? WHERE id = ? AND org_id = ?').bind(l.unit_cost_paise, l.item_id, c.get('orgId')));
    }
  }
  stmts.push(c.env.DB.prepare(`UPDATE purchase_orders SET status = ?, received_at = ? WHERE id = ? AND status IN ('draft', 'sent')`).bind(action, action === 'received' ? at : null, po.id));
  const r = await c.env.DB.batch(stmts);
  if (!r[r.length - 1]!.meta.changes) throw new ApiError(409, 'closed', 'Someone else just closed this order.');
  await audit(c.env.DB, { orgId: c.get('orgId'), uid: c.get('caller').uid, action, entity: 'po', entityId: po.id, summary: `Purchase order from ${po.vendor}: ${action}` }).run();
  return c.json({ ok: true });
});
