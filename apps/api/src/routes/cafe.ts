import { Hono, type Context } from 'hono';
import { MenuItemInput, OpenOrderInput, OrderLinesInput, PayOrderInput, TableInput, gstBreakup, todayIST, upiLink } from '@atithi/shared';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { IN_LIST, all, audit, first, jsonArr, list, newId, nowIso } from '../lib/db';
import { ApiError, notFound, parse } from '../lib/errors';
import { requireOrg, requirePerm, has, inOutlet } from '../middleware/auth';
import { issueLocation } from '../lib/stock';
import { createApproval } from './team';

export const cafe = new Hono<AppEnv>();
cafe.use('*', requireOrg, requirePerm('pos.use'));

/** Limits a list to the outlets this person works in. Rows with no outlet belong to everyone. */
const scope = (c: Context<AppEnv>, col: string): { sql: string; args: unknown[] } => {
  const mine = c.get('outlets');
  return mine ? { sql: ` AND (${col} IS NULL OR ${col} IN ${IN_LIST})`, args: [list(mine)] } : { sql: '', args: [] };
};

/** Menu and tables are set up by the owner or the kitchen/store manager. */
const setup = requirePerm('inventory.manage');

async function mustOwnOutlets(db: D1Database, orgId: string, ids: (string | null | undefined)[]) {
  const want = [...new Set(ids.filter((x): x is string => !!x))];
  if (want.length && (await all(db, `SELECT id FROM outlets WHERE org_id = ? AND id IN ${IN_LIST}`, orgId, list(want))).length !== want.length) throw notFound('Outlet');
}

// ── Tables ────────────────────────────────────────────────────────────────
cafe.get('/tables', async (c) => {
  const sc = scope(c, 't.outlet_id');
  const rows = await all<Record<string, unknown>>(
    c.env.DB,
    `SELECT t.id, t.name, t.seats, t.zone, t.outlet_id, o.id AS order_id, o.opened_at, o.guest_name,
       (SELECT COALESCE(SUM(l.qty * l.price_paise), 0) FROM order_lines l WHERE l.order_id = o.id) AS subtotal,
       (SELECT COUNT(*) FROM order_lines l WHERE l.order_id = o.id AND l.kot = 'new') AS unsent
     FROM cafe_tables t LEFT JOIN orders o ON o.table_id = t.id AND o.status = 'open'
     WHERE t.org_id = ? AND t.active = 1 AND (? IS NULL OR t.outlet_id = ?)${sc.sql} ORDER BY t.zone, t.name`,
    c.get('orgId'), c.req.query('outletId') ?? null, c.req.query('outletId') ?? null, ...sc.args,
  );
  return c.json({
    tables: rows.map((r) => ({
      id: r.id, name: r.name, seats: r.seats, zone: r.zone, outletId: r.outlet_id ?? null,
      order: r.order_id ? { id: r.order_id, openedAt: r.opened_at, guestName: r.guest_name, subtotalPaise: r.subtotal, unsent: r.unsent } : null,
    })),
  });
});

cafe.post('/tables', setup, async (c) => {
  const body = (await c.req.json()) as { tables?: unknown };
  const adds = Array.isArray(body?.tables) ? body.tables.map((t) => parse(TableInput, t)) : [parse(TableInput, body)];
  await mustOwnOutlets(c.env.DB, c.get('orgId'), adds.map((t) => t.outletId));
  await c.env.DB.batch(adds.map((t) => c.env.DB.prepare('INSERT INTO cafe_tables (id, org_id, name, seats, zone, outlet_id) VALUES (?, ?, ?, ?, ?, ?)').bind(newId('tb'), c.get('orgId'), t.name, t.seats, t.zone, t.outletId ?? null)));
  return c.json({ added: adds.length }, 201);
});

cafe.delete('/tables/:id', setup, async (c) => {
  if (await first(c.env.DB, "SELECT 1 AS x FROM orders WHERE table_id = ? AND org_id = ? AND status = 'open'", c.req.param('id'), c.get('orgId'))) throw new ApiError(409, 'table_busy', 'This table has an open bill. Settle or move it first.');
  await c.env.DB.prepare('UPDATE cafe_tables SET active = 0 WHERE id = ? AND org_id = ?').bind(c.req.param('id'), c.get('orgId')).run();
  return c.json({ ok: true });
});

// ── Menu ──────────────────────────────────────────────────────────────────
cafe.get('/menu', async (c) => {
  const items = await all<Record<string, unknown>>(c.env.DB, 'SELECT * FROM menu_items WHERE org_id = ? AND (? IS NULL OR outlet_id IS NULL OR outlet_id = ?) ORDER BY category, name', c.get('orgId'), c.req.query('outletId') ?? null, c.req.query('outletId') ?? null);
  const lines = await all<{ menu_item_id: string; item_id: string; qty: number; name: string; unit: string; cost_paise: number }>(
    c.env.DB,
    'SELECT l.menu_item_id, l.item_id, l.qty, i.name, i.unit, i.cost_paise FROM menu_item_lines l JOIN menu_items m ON m.id = l.menu_item_id JOIN items i ON i.id = l.item_id WHERE m.org_id = ?',
    c.get('orgId'),
  );
  const showCost = has(c, 'money.view') || has(c, 'inventory.manage');
  return c.json({
    menu: items.map((m) => {
      const ls = lines.filter((l) => l.menu_item_id === m.id);
      const cost = Math.round(ls.reduce((s, l) => s + l.qty * l.cost_paise, 0));
      return {
        id: m.id, name: m.name, category: m.category, pricePaise: m.price_paise, diet: m.diet, active: m.active === 1, outletId: m.outlet_id ?? null,
        lines: ls.map((l) => ({ itemId: l.item_id, name: l.name, unit: l.unit, qty: l.qty })),
        ...(showCost ? { costPaise: cost, foodCostPct: Number(m.price_paise) ? Math.round((cost / Number(m.price_paise)) * 1000) / 10 : null } : {}),
      };
    }),
  });
});

async function writeMenuItem(db: D1Database, orgId: string, id: string, m: z.infer<typeof MenuItemInput>, create: boolean) {
  await mustOwnOutlets(db, orgId, [m.outletId]);
  if (m.lines.length) {
    const ids = [...new Set(m.lines.map((l) => l.itemId))];
    if (ids.length !== m.lines.length) throw new ApiError(400, 'invalid', 'The same stock item is in this recipe twice.', { fields: { lines: 'Item added twice' } });
    const known = await all(db, `SELECT id FROM items WHERE org_id = ? AND id IN ${IN_LIST}`, orgId, list(ids));
    if (known.length !== ids.length) throw notFound('Stock item');
  }
  await db.batch([
    create
      ? db.prepare('INSERT INTO menu_items (id, org_id, name, category, price_paise, diet, outlet_id) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, orgId, m.name, m.category, m.pricePaise, m.diet, m.outletId ?? null)
      : db.prepare('UPDATE menu_items SET name = ?, category = ?, price_paise = ?, diet = ?, outlet_id = ? WHERE id = ? AND org_id = ?').bind(m.name, m.category, m.pricePaise, m.diet, m.outletId ?? null, id, orgId),
    db.prepare('DELETE FROM menu_item_lines WHERE menu_item_id = ?').bind(id),
    ...m.lines.map((l) => db.prepare('INSERT INTO menu_item_lines (menu_item_id, item_id, qty) VALUES (?, ?, ?)').bind(id, l.itemId, l.qty)),
  ]);
}

cafe.post('/menu', setup, async (c) => {
  const m = parse(MenuItemInput, await c.req.json());
  const id = newId('mi');
  await writeMenuItem(c.env.DB, c.get('orgId'), id, m, true);
  return c.json({ id }, 201);
});

cafe.put('/menu/:id', setup, async (c) => {
  const m = parse(MenuItemInput, await c.req.json());
  if (!(await first(c.env.DB, 'SELECT 1 AS x FROM menu_items WHERE id = ? AND org_id = ?', c.req.param('id'), c.get('orgId')))) throw notFound('Dish');
  await writeMenuItem(c.env.DB, c.get('orgId'), c.req.param('id'), m, false);
  return c.json({ ok: true });
});

/** Hide or show a dish (sold out today). */
cafe.post('/menu/:id/:action{hide|show}', setup, async (c) => {
  await c.env.DB.prepare('UPDATE menu_items SET active = ? WHERE id = ? AND org_id = ?').bind(c.req.param('action') === 'show' ? 1 : 0, c.req.param('id'), c.get('orgId')).run();
  return c.json({ ok: true });
});

// ── Orders ────────────────────────────────────────────────────────────────
type OrderLineRow = { id: string; order_id: string; menu_item_id: string; name: string; diet: string; qty: number; price_paise: number; note: string; kot: string };

/** Any number of orders in two queries (the free plan allows 50 database calls per request). */
async function loadOrders(db: D1Database, orgId: string, ids: string[]) {
  if (!ids.length) return [];
  const [orders, lines] = await Promise.all([
    all<Record<string, unknown>>(db, `SELECT o.*, t.name AS table_name FROM orders o LEFT JOIN cafe_tables t ON t.id = o.table_id WHERE o.org_id = ? AND o.id IN ${IN_LIST}`, orgId, list(ids)),
    all<OrderLineRow>(db, `SELECT l.id, l.order_id, l.menu_item_id, m.name, m.diet, l.qty, l.price_paise, l.note, l.kot FROM order_lines l JOIN menu_items m ON m.id = l.menu_item_id WHERE l.order_id IN ${IN_LIST} ORDER BY l.created_at`, list(ids)),
  ]);
  const byOrder = new Map<string, OrderLineRow[]>();
  for (const l of lines) byOrder.set(l.order_id, [...(byOrder.get(l.order_id) ?? []), l]);
  const byId = new Map(orders.map((o) => [String(o.id), o]));
  return ids.flatMap((id) => (byId.has(id) ? [orderOut(byId.get(id)!, byOrder.get(id) ?? [])] : []));
}

function orderOut(o: Record<string, unknown>, lines: OrderLineRow[]) {
  const subtotal = lines.reduce((s, l) => s + l.qty * l.price_paise, 0);
  const discount = Math.min(Number(o.discount_paise), subtotal);
  const gst = gstBreakup(subtotal - discount, Number(o.gst_percent));
  return {
    id: String(o.id), tableId: (o.table_id as string) ?? undefined, tableName: (o.table_name as string) ?? undefined, status: String(o.status),
    guestName: String(o.guest_name ?? ''), guestPhone: (o.guest_phone as string) ?? undefined, openedAt: String(o.opened_at), closedAt: (o.closed_at as string) ?? undefined,
    payMethod: (o.pay_method as string) ?? undefined, pays: o.pays_json ? jsonArr<{ method: string; amountPaise: number }>(o.pays_json) : undefined, gstPercent: Number(o.gst_percent), outletId: (o.outlet_id as string) ?? undefined, stayId: (o.stay_id as string) ?? undefined,
    cancelReason: (o.cancel_reason as string) ?? undefined,
    lines: lines.map((l) => ({ id: l.id, menuItemId: l.menu_item_id, name: l.name, diet: l.diet, qty: l.qty, pricePaise: l.price_paise, note: l.note, kot: l.kot })),
    subtotalPaise: subtotal, discountPaise: discount, gst, totalPaise: subtotal - discount + gst.total,
  };
}
type OrderOut = ReturnType<typeof orderOut>;

/** One order, only if this person works in its outlet. */
async function loadOrder(c: Context<AppEnv>, id: string): Promise<OrderOut> {
  const [o] = await loadOrders(c.env.DB, c.get('orgId'), [id]);
  if (!o) throw notFound('Order');
  if (!inOutlet(c, o.outletId)) throw new ApiError(403, 'other_outlet', 'You do not work in this outlet.');
  return o;
}

/** The same, and it must still be open. */
async function openOrder(c: Context<AppEnv>, id: string): Promise<OrderOut> {
  const o = await loadOrder(c, id);
  if (o.status !== 'open') throw new ApiError(409, 'closed', `This order is already ${o.status}.`);
  return o;
}

/** Open an order on a table (or a takeaway with no table). One open order per table. */
cafe.post('/orders', async (c) => {
  const b = parse(OpenOrderInput, await c.req.json());
  const db = c.env.DB;
  const table = b.tableId ? await first<{ outlet_id: string | null }>(db, 'SELECT outlet_id FROM cafe_tables WHERE id = ? AND org_id = ? AND active = 1', b.tableId, c.get('orgId')) : null;
  if (b.tableId && !table) throw notFound('Table');
  const outletId = table?.outlet_id ?? b.outletId ?? null;
  if (!inOutlet(c, outletId)) throw new ApiError(403, 'other_outlet', 'You do not work in this outlet.');
  if (b.stayId && !(await first(db, "SELECT 1 AS x FROM stays WHERE id = ? AND org_id = ? AND status = 'in'", b.stayId, c.get('orgId')))) throw new ApiError(400, 'not_in_house', 'That guest is not checked in.');
  const id = newId('or');
  try {
    await db.prepare('INSERT INTO orders (id, org_id, table_id, guest_name, guest_phone, opened_by, opened_at, outlet_id, stay_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, c.get('orgId'), b.tableId ?? null, b.guestName, b.guestPhone || null, c.get('caller').uid, nowIso(), outletId, b.stayId ?? null).run();
  } catch (e) {
    if (/UNIQUE|constraint/i.test(String(e))) {
      const open = await first<{ id: string }>(db, "SELECT id FROM orders WHERE table_id = ? AND status = 'open'", b.tableId);
      throw new ApiError(409, 'table_busy', 'This table already has an open order.', { orderId: open?.id });
    }
    throw e;
  }
  return c.json({ id }, 201);
});

cafe.get('/orders', async (c) => {
  const date = c.req.query('date') ?? todayIST();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new ApiError(400, 'invalid', 'Dates must be YYYY-MM-DD.');
  const sc = scope(c, 'outlet_id');
  const status = c.req.query('status') ?? 'paid';
  // Orders are stamped in UTC; an IST day runs 18:30 UTC the day before → 18:30 UTC.
  const start = new Date(Date.parse(`${date}T00:00:00+05:30`)).toISOString();
  const end = new Date(Date.parse(`${date}T00:00:00+05:30`) + 86_400_000).toISOString();
  const rows = await all<{ id: string }>(c.env.DB, `SELECT id FROM orders WHERE org_id = ? AND status = ? AND ${status === 'open' ? '1 = 1' : 'closed_at >= ? AND closed_at < ?'}${sc.sql} ORDER BY opened_at DESC LIMIT 1000`, ...(status === 'open' ? [c.get('orgId'), status] : [c.get('orgId'), status, start, end]), ...sc.args);
  const orders = await loadOrders(c.env.DB, c.get('orgId'), rows.map((r) => r.id));
  const money = has(c, 'money.view');
  const byMethod: Record<string, number> = {};
  for (const o of orders) if (o.status === 'paid' && o.payMethod) for (const x of o.pays ?? [{ method: o.payMethod, amountPaise: o.totalPaise }]) byMethod[x.method] = (byMethod[x.method] ?? 0) + x.amountPaise;
  return c.json({ date, orders, ...(money ? { salesPaise: orders.filter((o) => o.status === 'paid').reduce((s, o) => s + o.totalPaise, 0), byMethod } : {}) });
});

/** The last discount asked for on this order and what the manager said, so the bill can show it. */
async function withDiscountAsk(c: Context<AppEnv>, o: OrderOut) {
  const a = await first<{ status: string; amount_paise: number; decision_note: string }>(c.env.DB, "SELECT status, amount_paise, decision_note FROM approvals WHERE org_id = ? AND kind = 'discount' AND ref_id = ? ORDER BY requested_at DESC LIMIT 1", c.get('orgId'), o.id);
  return a ? { ...o, discountAsk: { status: a.status, amountPaise: a.amount_paise, note: a.decision_note } } : o;
}

cafe.get('/orders/:id', async (c) => c.json({ order: await withDiscountAsk(c, await loadOrder(c, c.req.param('id'))) }));

cafe.post('/orders/:id/lines', async (c) => {
  const { lines } = parse(OrderLinesInput, await c.req.json());
  const db = c.env.DB;
  await openOrder(c, c.req.param('id'));
  const ids = [...new Set(lines.map((l) => l.menuItemId))];
  const menu = await all<{ id: string; price_paise: number }>(db, `SELECT id, price_paise FROM menu_items WHERE org_id = ? AND active = 1 AND id IN ${IN_LIST}`, c.get('orgId'), list(ids));
  if (menu.length !== ids.length) throw new ApiError(409, 'unavailable', 'A dish is not on the menu right now.');
  const price = new Map(menu.map((m) => [m.id, m.price_paise]));
  const at = nowIso();
  await db.batch(lines.map((l) => db.prepare('INSERT INTO order_lines (id, order_id, menu_item_id, qty, price_paise, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(newId('ol'), c.req.param('id'), l.menuItemId, l.qty, price.get(l.menuItemId), l.note, at)));
  return c.json({ order: await loadOrder(c, c.req.param('id')) }, 201);
});

/** Remove a line. Once the kitchen has it, only a manager can, with a reason. */
cafe.delete('/orders/:id/lines/:lineId', async (c) => {
  const o = await openOrder(c, c.req.param('id'));
  const l = o.lines.find((x) => x.id === c.req.param('lineId'));
  if (!l) throw notFound('Dish');
  const reason = (c.req.query('reason') ?? '').trim().slice(0, 200);
  if (l.kot !== 'new') {
    if (!has(c, 'approvals.manage')) throw new ApiError(409, 'sent', 'The kitchen already has this. Ask a manager to remove it.');
    if (reason.length < 3) throw new ApiError(400, 'invalid', 'Say why it is being removed.', { fields: { reason: 'Needed' } });
  }
  const r = await c.env.DB.prepare('DELETE FROM order_lines WHERE id = ? AND order_id = ? AND kot = ?').bind(l.id, o.id, l.kot).run();
  if (!r.meta.changes) throw new ApiError(409, 'sent', 'The kitchen just got this dish. Refresh and try again.');
  if (l.kot !== 'new') await audit(c.env.DB, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'line_removed', entity: 'order', entityId: o.id, summary: `Removed ${l.qty} × ${l.name} after the kitchen got it: ${reason}` }).run();
  return c.json({ order: await loadOrder(c, o.id) });
});

/** The party moved to another table. */
cafe.post('/orders/:id/move', async (c) => {
  const { tableId } = parse(z.object({ tableId: z.string().min(3) }), await c.req.json());
  const o = await openOrder(c, c.req.param('id'));
  const t = await first<{ name: string; outlet_id: string | null }>(c.env.DB, 'SELECT name, outlet_id FROM cafe_tables WHERE id = ? AND org_id = ? AND active = 1', tableId, c.get('orgId'));
  if (!t) throw notFound('Table');
  if (!inOutlet(c, t.outlet_id)) throw new ApiError(403, 'other_outlet', 'You do not work in this outlet.');
  try {
    await c.env.DB.prepare("UPDATE orders SET table_id = ?, outlet_id = COALESCE(?, outlet_id) WHERE id = ? AND status = 'open'").bind(tableId, t.outlet_id, o.id).run();
  } catch (e) {
    if (/UNIQUE|constraint/i.test(String(e))) throw new ApiError(409, 'table_busy', `${t.name} already has an open bill.`);
    throw e;
  }
  return c.json({ order: await loadOrder(c, o.id) });
});

/** KOT: sends all new lines to the kitchen and returns the slip text. */
cafe.post('/orders/:id/kot', async (c) => {
  const db = c.env.DB;
  const o = await openOrder(c, c.req.param('id'));
  const fresh = o.lines.filter((l) => l.kot === 'new');
  if (!fresh.length) throw new ApiError(409, 'nothing_new', 'Nothing new to send to the kitchen.');
  // Only the lines on this slip, and only once: a dish added meanwhile waits for the next slip, and a second tap prints nothing.
  const r = await db.prepare(`UPDATE order_lines SET kot = 'sent' WHERE order_id = ? AND kot = 'new' AND id IN ${IN_LIST}`).bind(o.id, list(fresh.map((l) => l.id))).run();
  if (!r.meta.changes) throw new ApiError(409, 'nothing_new', 'This was just sent to the kitchen.');
  const slip = [`KOT · ${o.tableName ?? 'Takeaway'} · ${new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}`, ...fresh.map((l) => `${l.qty} × ${l.name}${l.note ? ` (${l.note})` : ''}`)].join('\n');
  return c.json({ slip, sent: fresh.length });
});

/**
 * Kitchen screen: everything sent and not yet served, oldest first. A takeaway is often paid before it is cooked,
 * so it stays for three hours after payment; a paid table has already eaten.
 */
cafe.get('/kitchen', async (c) => {
  const sc = scope(c, 'o.outlet_id');
  const rows = await all(
    c.env.DB,
    `SELECT l.id, l.order_id AS orderId, t.name AS tableName, m.name, l.qty, l.note, l.created_at AS createdAt
     FROM order_lines l JOIN orders o ON o.id = l.order_id JOIN menu_items m ON m.id = l.menu_item_id LEFT JOIN cafe_tables t ON t.id = o.table_id
     WHERE o.org_id = ? AND (o.status = 'open' OR (o.status = 'paid' AND o.table_id IS NULL AND o.closed_at >= ?)) AND l.kot = 'sent'${sc.sql} ORDER BY l.created_at`,
    c.get('orgId'), new Date(Date.now() - 3 * 3_600_000).toISOString(), ...sc.args,
  );
  return c.json({ lines: rows });
});

cafe.post('/kitchen/:lineId/served', async (c) => {
  await c.env.DB.prepare("UPDATE order_lines SET kot = 'served' WHERE id = ? AND kot = 'sent' AND order_id IN (SELECT id FROM orders WHERE org_id = ?)").bind(c.req.param('lineId'), c.get('orgId')).run();
  return c.json({ ok: true });
});

/** Bill preview with a UPI QR link for the exact amount. */
cafe.get('/orders/:id/bill', async (c) => {
  const o = await loadOrder(c, c.req.param('id'));
  const org = await first<{ name: string; upi_id: string | null }>(c.env.DB, 'SELECT name, upi_id FROM orgs WHERE id = ?', c.get('orgId'));
  return c.json({ order: await withDiscountAsk(c, o), upi: org?.upi_id && o.totalPaise > 0 ? upiLink({ upiId: org.upi_id, payeeName: org.name, amountPaise: o.totalPaise, note: `Bill ${o.tableName ?? ''}`.trim(), ref: o.id }) : undefined });
});

/**
 * Recipe usage for an order's dishes, as stock issues from the outlet's store. Each row is written only while the
 * order is still open, so two taps on "Pay" in the same second take stock once.
 */
async function recipeIssues(db: D1Database, orgId: string, o: OrderOut, uid: string, at: string) {
  const recipe = await all<{ menu_item_id: string; item_id: string; qty: number }>(db, `SELECT menu_item_id, item_id, qty FROM menu_item_lines WHERE menu_item_id IN ${IN_LIST}`, list(o.lines.map((l) => l.menuItemId)));
  const use = new Map<string, number>();
  for (const l of o.lines) for (const r of recipe.filter((x) => x.menu_item_id === l.menuItemId)) use.set(r.item_id, (use.get(r.item_id) ?? 0) + r.qty * l.qty);
  const loc = await issueLocation(db, orgId, o.outletId);
  return [...use].map(([itemId, q]) => db.prepare("INSERT INTO stock_moves (id, org_id, item_id, type, qty, note, by_uid, created_at, location_id) SELECT ?, ?, ?, 'issue', ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM orders WHERE id = ? AND status = 'open')").bind(newId('mv'), orgId, itemId, -Math.round(q * 1000) / 1000, `Order ${o.id}`, uid, at, loc, o.id));
}

/** A discount above the property's limit needs an approved request (unless an approver is billing). */
async function checkDiscount(c: Context<AppEnv>, orderId: string, subtotal: number, discountPaise: number) {
  if (!discountPaise || has(c, 'approvals.manage')) return;
  const org = await first<{ discount_limit_pct: number }>(c.env.DB, 'SELECT discount_limit_pct FROM orgs WHERE id = ?', c.get('orgId'));
  if (!subtotal || (discountPaise / subtotal) * 100 <= (org?.discount_limit_pct ?? 0)) return;
  const ok = await first(c.env.DB, "SELECT 1 AS x FROM approvals WHERE org_id = ? AND kind = 'discount' AND ref_id = ? AND status = 'approved' AND amount_paise >= ?", c.get('orgId'), orderId, discountPaise);
  if (!ok) throw new ApiError(403, 'needs_approval', `Discounts above ${org?.discount_limit_pct}% need the manager's OK. Ask for approval first.`, { limitPct: org?.discount_limit_pct });
}

cafe.post('/orders/:id/discount-request', async (c) => {
  const { discountPaise, reason } = parse(z.object({ discountPaise: z.number().int().min(1), reason: z.string().trim().min(2).max(200) }), await c.req.json());
  const o = await loadOrder(c, c.req.param('id'));
  const ap = createApproval(c.env.DB, { orgId: c.get('orgId'), kind: 'discount', title: `Discount on ${o.tableName ?? 'order'} (bill ₹${Math.round(o.subtotalPaise / 100)}): ${reason}`, amountPaise: discountPaise, refId: o.id, by: c.get('caller').uid });
  if (await first(c.env.DB, "SELECT 1 AS x FROM approvals WHERE org_id = ? AND kind = 'discount' AND ref_id = ? AND status = 'pending'", c.get('orgId'), o.id)) throw new ApiError(409, 'already_asked', 'You already asked. Waiting for the manager.');
  await c.env.DB.batch([ap.stmt]);
  return c.json({ approvalId: ap.id }, 201);
});

/** A table pays after eating. Takeaway and room service often pay first, so what the kitchen still has to cook stays on its screen. */
const servedOnPay = (db: D1Database, o: OrderOut) => db.prepare(`UPDATE order_lines SET kot = 'served' WHERE order_id = ?${o.tableId ? '' : " AND kot != 'sent'"}`).bind(o.id);

/**
 * Settle: closes the order and takes each dish's recipe out of the outlet's store (as kitchen issues). A sale is
 * never blocked by stock: if the books say there is not enough, the item simply shows as short on the reorder list.
 */
cafe.post('/orders/:id/pay', async (c) => {
  const p = parse(PayOrderInput, await c.req.json());
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const o = await openOrder(c, c.req.param('id'));
  if (!o.lines.length) throw new ApiError(409, 'empty', 'Add a dish before billing.');
  sameBill(o, p.expectedSubtotalPaise);
  const discount = Math.min(p.discountPaise, o.subtotalPaise);
  await checkDiscount(c, o.id, o.subtotalPaise, discount);
  const due = o.subtotalPaise - discount + gstBreakup(o.subtotalPaise - discount, o.gstPercent).total;
  const parts = p.split?.filter((x) => x.amountPaise > 0);
  const sum = parts?.reduce((s, x) => s + x.amountPaise, 0) ?? due;
  if (sum !== due) throw new ApiError(400, 'split_total', `The parts add up to ₹${sum / 100}, but the bill is ₹${due / 100}.`, { fields: { split: 'Does not add up' } });
  const method = parts && new Set(parts.map((x) => x.method)).size > 1 ? 'split' : (parts?.[0]?.method ?? p.method);
  const at = nowIso();
  const r = await db.batch([
    ...(await recipeIssues(db, orgId, o, c.get('caller').uid, at)),
    servedOnPay(db, o),
    db.prepare("UPDATE orders SET status = 'paid', pay_method = ?, pays_json = ?, discount_paise = ?, guest_phone = COALESCE(?, guest_phone), closed_at = ? WHERE id = ? AND status = 'open'").bind(method, method === 'split' ? JSON.stringify(parts) : null, discount, p.guestPhone || null, at, o.id),
  ]);
  if (!r[r.length - 1]!.meta.changes) throw new ApiError(409, 'closed', 'This bill was just settled.');
  await db.batch([
    audit(db, { orgId, uid: c.get('caller').uid, action: 'paid', entity: 'order', entityId: o.id, summary: `Bill of ₹${Math.round((await loadOrder(c, o.id)).totalPaise / 100)} settled${o.tableName ? ` on ${o.tableName}` : ''} by ${method === 'split' ? parts!.map((x) => `${x.method} ₹${x.amountPaise / 100}`).join(' + ') : method}` }),
  ]);
  return c.json({ order: await loadOrder(c, o.id) });
});

/** The bill grew on another phone after this one showed the total: show the new total before taking money. */
function sameBill(o: OrderOut, expected?: number) {
  if (expected !== undefined && expected !== o.subtotalPaise) throw new ApiError(409, 'bill_changed', 'Someone just changed this bill. Check the new total, then settle.', { subtotalPaise: o.subtotalPaise });
}

/** Who can have a bill put on their room. Only the room and a name, so a waiter never sees phone numbers or IDs. */
cafe.get('/in-house', async (c) => {
  const rows = await all(c.env.DB, "SELECT s.id, r.number AS room, s.guest_name AS guest FROM stays s JOIN rooms r ON r.id = s.room_id WHERE s.org_id = ? AND s.status = 'in' ORDER BY CAST(r.number AS INTEGER), r.number", c.get('orgId'));
  return c.json({ stays: rows });
});

/** Put the bill on a checked-in guest's room; it is paid at checkout with the room bill. */
cafe.post('/orders/:id/to-room', async (c) => {
  const { stayId, discountPaise, expectedSubtotalPaise } = parse(z.object({ stayId: z.string().min(3), discountPaise: z.number().int().min(0).default(0), expectedSubtotalPaise: z.number().int().optional() }), await c.req.json());
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const o = await openOrder(c, c.req.param('id'));
  if (!o.lines.length) throw new ApiError(409, 'empty', 'Add a dish before billing.');
  sameBill(o, expectedSubtotalPaise);
  const stay = await first<{ id: string; room_id: string }>(db, "SELECT id, room_id FROM stays WHERE id = ? AND org_id = ? AND status = 'in'", stayId, orgId);
  if (!stay) throw new ApiError(400, 'not_in_house', 'That guest is not checked in.');
  await checkDiscount(c, o.id, o.subtotalPaise, discountPaise);
  const outlet = o.outletId ? await first<{ type: string; name: string }>(db, 'SELECT type, name FROM outlets WHERE id = ?', o.outletId) : null;
  const kind = outlet?.type === 'room_service' ? 'room_service' : outlet?.type === 'cafe' ? 'cafe' : 'restaurant';
  const at = nowIso();
  const net = o.subtotalPaise - Math.min(discountPaise, o.subtotalPaise);
  const r = await db.batch([
    ...(await recipeIssues(db, orgId, o, c.get('caller').uid, at)),
    db.prepare("INSERT INTO folio_charges (id, org_id, stay_id, kind, description, amount_paise, gst_percent, order_id, created_by, created_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM orders WHERE id = ? AND status = 'open')")
      .bind(newId('fc'), orgId, stay.id, kind, `${outlet?.name ?? 'Restaurant'}${o.tableName ? ` · ${o.tableName}` : ''}`, net, o.gstPercent, o.id, c.get('caller').uid, at, o.id),
    servedOnPay(db, o),
    db.prepare("UPDATE orders SET status = 'paid', pay_method = 'room', discount_paise = ?, stay_id = ?, closed_at = ? WHERE id = ? AND status = 'open'").bind(Math.min(discountPaise, o.subtotalPaise), stay.id, at, o.id),
  ]);
  if (!r[r.length - 1]!.meta.changes) throw new ApiError(409, 'closed', 'This bill was just settled.');
  await db.batch([
    audit(db, { orgId, uid: c.get('caller').uid, action: 'to_room', entity: 'order', entityId: o.id, summary: `Bill of ₹${Math.round(net / 100)} put on a room` }),
  ]);
  return c.json({ order: await loadOrder(c, o.id) });
});

/** Cancel an order. If the kitchen has already started, only a manager can, with a reason (the classic way cash goes missing). */
cafe.post('/orders/:id/cancel', async (c) => {
  const { reason } = parse(z.object({ reason: z.string().trim().max(200).default('') }), await c.req.json().catch(() => ({})));
  const o = await openOrder(c, c.req.param('id'));
  if (o.lines.some((l) => l.kot !== 'new')) {
    if (!has(c, 'approvals.manage')) throw new ApiError(403, 'needs_approval', 'The kitchen already has this order. Ask a manager to cancel it.');
    if (reason.length < 3) throw new ApiError(400, 'invalid', 'Say why the order is being cancelled.', { fields: { reason: 'Needed' } });
  }
  const r = await c.env.DB.prepare("UPDATE orders SET status = 'cancelled', cancel_reason = ?, closed_at = ? WHERE id = ? AND status = 'open'").bind(reason || null, nowIso(), o.id).run();
  if (!r.meta.changes) throw new ApiError(409, 'closed', 'This bill was just settled.');
  await audit(c.env.DB, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'cancelled', entity: 'order', entityId: o.id, summary: `Cancelled ${o.tableName ?? 'a takeaway'} order of ₹${Math.round(o.subtotalPaise / 100)}${reason ? `: ${reason}` : ''}` }).run();
  return c.json({ ok: true });
});
