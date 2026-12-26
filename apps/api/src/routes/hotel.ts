import { Hono, type Context } from 'hono';
import { z } from 'zod';
import {
  AccountInput, DayCloseInput, FloorPlanInput, FolioChargeInput, FolioPaymentInput, GateInput, HkInput, RateSeasonInput, RoomTypeInput, RoomTypeUpdate,
  RoomUpdate, TicketInput, TicketUpdate, addDays, daysBetween, quoteStay, todayIST, type MealPlan, type Season,
} from '@atithi/shared';
import type { AppEnv } from '../env';
import { all, audit, first, istDayRange, jsonArr, newId, nowIso, setClause } from '../lib/db';
import { ApiError, notFound, parse, parsePatch } from '../lib/errors';
import { has, requireAny, requireOrg, requirePerm } from '../middleware/auth';
import { STAY_SELECT, folio, stayOut } from '../lib/folio';
import { cafeSales } from '../lib/sales';

/** Phase 3 hotel operations. */
export const hotel = new Hono<AppEnv>();
hotel.use('*', requireOrg);
const setup = requirePerm('org.manage');
const desk = requirePerm('rooms.manage');
const hk = requireAny('housekeeping.use', 'rooms.manage');

const dayParam = (v: string | undefined) => {
  if (v === undefined) return todayIST();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw new ApiError(400, 'invalid', 'Dates must be YYYY-MM-DD.');
  return v;
};

// ── Room types ────────────────────────────────────────────────────────────
const typeRow = (t: Record<string, unknown>) => ({
  id: t.id, name: t.name, beds: t.beds, maxAdults: t.max_adults, maxChildren: t.max_children, baseRatePaise: t.base_rate_paise,
  weekendRatePaise: t.weekend_rate_paise ?? undefined, extraBedPaise: t.extra_bed_paise, amenities: jsonArr<string>(t.amenities_json), active: t.active === 1, rooms: t.rooms ?? 0,
});
hotel.get('/room-types', async (c) => {
  const rows = await all<Record<string, unknown>>(c.env.DB, 'SELECT t.*, (SELECT COUNT(*) FROM rooms r WHERE r.room_type_id = t.id AND r.active = 1) AS rooms FROM room_types t WHERE t.org_id = ? ORDER BY t.active DESC, t.sort, t.base_rate_paise', c.get('orgId'));
  return c.json({ roomTypes: rows.map(typeRow) });
});
hotel.post('/room-types', setup, async (c) => {
  const body = (await c.req.json()) as { roomTypes?: unknown };
  const list = Array.isArray(body?.roomTypes) ? body.roomTypes.map((t) => parse(RoomTypeInput, t)) : [parse(RoomTypeInput, body)];
  const ids = list.map(() => newId('rt'));
  await c.env.DB.batch(list.map((t, i) => c.env.DB.prepare('INSERT INTO room_types (id, org_id, name, beds, max_adults, max_children, base_rate_paise, weekend_rate_paise, extra_bed_paise, amenities_json, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(ids[i], c.get('orgId'), t.name, t.beds, t.maxAdults, t.maxChildren, t.baseRatePaise, t.weekendRatePaise ?? null, t.extraBedPaise, JSON.stringify(t.amenities), i)));
  return c.json({ ids }, 201);
});
hotel.patch('/room-types/:id', setup, async (c) => {
  const u = parsePatch(RoomTypeUpdate, await c.req.json());
  const sc = setClause({ name: u.name, beds: u.beds, max_adults: u.maxAdults, max_children: u.maxChildren, base_rate_paise: u.baseRatePaise, weekend_rate_paise: u.weekendRatePaise, extra_bed_paise: u.extraBedPaise, amenities_json: u.amenities && JSON.stringify(u.amenities), active: u.active === undefined ? undefined : u.active ? 1 : 0 });
  if (!sc) return c.json({ ok: true });
  const db = c.env.DB;
  const stmts = [db.prepare(`UPDATE room_types SET ${sc.sql} WHERE id = ? AND org_id = ?`).bind(...sc.args, c.req.param('id'), c.get('orgId'))];
  if (u.baseRatePaise !== undefined) stmts.push(db.prepare('UPDATE rooms SET rate_paise = ? WHERE room_type_id = ? AND org_id = ?').bind(u.baseRatePaise, c.req.param('id'), c.get('orgId')));
  if (u.name !== undefined) stmts.push(db.prepare('UPDATE rooms SET type = ? WHERE room_type_id = ? AND org_id = ?').bind(u.name, c.req.param('id'), c.get('orgId')));
  await db.batch(stmts);
  return c.json({ ok: true });
});

/** Floors → rooms in one go ("Floor 1: 101–110 Deluxe, 111–112 Suite"). Existing numbers are skipped, not duplicated. */
hotel.post('/floors', setup, async (c) => {
  const { floors } = parse(FloorPlanInput, await c.req.json());
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const types = await all<{ id: string; name: string; base_rate_paise: number }>(db, 'SELECT id, name, base_rate_paise FROM room_types WHERE org_id = ?', orgId);
  const byId = new Map(types.map((t) => [t.id, t]));
  const existing = new Set((await all<{ number: string }>(db, 'SELECT number FROM rooms WHERE org_id = ?', orgId)).map((r) => r.number));
  const seen = new Set<string>();
  const stmts: D1PreparedStatement[] = [];
  let skipped = 0;
  for (const f of floors)
    for (const r of f.rooms) {
      const t = byId.get(r.roomTypeId);
      if (!t) throw notFound('Room type');
      if (existing.has(r.number) || seen.has(r.number)) {
        skipped++;
        continue;
      }
      seen.add(r.number);
      stmts.push(db.prepare('INSERT INTO rooms (id, org_id, number, type, rate_paise, floor, room_type_id) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(newId('rm'), orgId, r.number, t.name, t.base_rate_paise, f.floor, t.id));
    }
  for (let i = 0; i < stmts.length; i += 90) await db.batch(stmts.slice(i, i + 90));
  return c.json({ added: stmts.length, skipped }, 201);
});

hotel.patch('/rooms/:id', setup, async (c) => {
  const u = parsePatch(RoomUpdate, await c.req.json());
  const db = c.env.DB;
  const t = u.roomTypeId ? await first<{ name: string; base_rate_paise: number }>(db, 'SELECT name, base_rate_paise FROM room_types WHERE id = ? AND org_id = ?', u.roomTypeId, c.get('orgId')) : null;
  if (u.roomTypeId && !t) throw notFound('Room type');
  if (u.active === false) {
    const next = await first<{ guest_name: string; check_in: string }>(db, "SELECT guest_name, check_in FROM stays WHERE org_id = ? AND room_id = ? AND status IN ('reserved', 'in') ORDER BY check_in LIMIT 1", c.get('orgId'), c.req.param('id'));
    if (next) throw new ApiError(409, 'has_guests', `${next.guest_name} has this room from ${next.check_in}. Move or cancel that stay first.`);
  }
  const sc = setClause({ number: u.number, floor: u.floor, room_type_id: u.roomTypeId, type: t?.name, rate_paise: t?.base_rate_paise, active: u.active === undefined ? undefined : u.active ? 1 : 0 });
  if (!sc) return c.json({ ok: true });
  try {
    const r = await db.prepare(`UPDATE rooms SET ${sc.sql} WHERE id = ? AND org_id = ?`).bind(...sc.args, c.req.param('id'), c.get('orgId')).run();
    if (!r.meta.changes) throw notFound('Room');
  } catch (e) {
    if (/UNIQUE|constraint/i.test(String(e))) throw new ApiError(409, 'duplicate', 'A room with that number already exists.');
    throw e;
  }
  return c.json({ ok: true });
});

// ── Housekeeping board ────────────────────────────────────────────────────
/** Every room with its cleaning status and who is in it today, grouped by floor. */
hotel.get('/housekeeping', hk, async (c) => {
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const today = todayIST();
  const [roomsList, stays, staff] = await Promise.all([
    all<{ id: string; number: string; floor: string; type: string; hk_status: string; hk_note: string; hk_updated_at: string | null; hk_by_name: string | null }>(db, 'SELECT r.id, r.number, r.floor, COALESCE(t.name, r.type) AS type, r.hk_status, r.hk_note, r.hk_updated_at, u.name AS hk_by_name FROM rooms r LEFT JOIN room_types t ON t.id = r.room_type_id LEFT JOIN users u ON u.uid = r.hk_by WHERE r.org_id = ? AND r.active = 1 ORDER BY CAST(r.floor AS INTEGER), r.floor, r.number', orgId),
    all<{ room_id: string; status: string; check_in: string; check_out: string; guest_name: string; adults: number }>(db, "SELECT room_id, status, check_in, check_out, guest_name, adults FROM stays WHERE org_id = ? AND (status = 'in' OR (status = 'reserved' AND check_in <= ? AND check_out >= ?))", orgId, today, today),
    all<{ name: string; assignment: string }>(db, "SELECT name, assignment FROM staff WHERE org_id = ? AND active = 1 AND department = 'housekeeping'", orgId),
  ]);
  const out = roomsList.map((r) => {
    const here = stays.filter((s) => s.room_id === r.id);
    const inHouse = here.find((s) => s.status === 'in');
    const occupancy = inHouse ? (inHouse.check_out <= today ? 'departing' : 'occupied') : here.find((s) => s.status === 'reserved' && s.check_in === today) ? 'arriving' : 'vacant';
    return { id: r.id, number: r.number, floor: r.floor || '—', type: r.type, hkStatus: r.hk_status, hkNote: r.hk_note, updatedAt: r.hk_updated_at ?? undefined, updatedBy: r.hk_by_name ?? undefined, overdue: !!inHouse && inHouse.check_out < today, occupancy, guests: inHouse?.adults };
  });
  const count = (k: string) => out.filter((r) => r.hkStatus === k).length;
  return c.json({ date: today, rooms: out, counts: { clean: count('clean'), dirty: count('dirty'), cleaning: count('cleaning'), inspected: count('inspected'), outOfOrder: count('out_of_order') }, team: staff });
});

hotel.patch('/rooms/:id/hk', hk, async (c) => {
  const b = parse(HkInput, await c.req.json());
  const db = c.env.DB;
  const r = await first<{ number: string; hk_status: string }>(db, 'SELECT number, hk_status FROM rooms WHERE id = ? AND org_id = ?', c.req.param('id'), c.get('orgId'));
  if (!r) throw notFound('Room');
  if (r.hk_status === 'out_of_order' && b.status !== 'out_of_order' && !has(c, 'maintenance.use')) throw new ApiError(403, 'forbidden', 'Maintenance has to close the ticket first.');
  await db.batch([
    db.prepare('UPDATE rooms SET hk_status = ?, hk_note = ?, hk_updated_at = ?, hk_by = ? WHERE id = ?').bind(b.status, b.note, nowIso(), c.get('caller').uid, c.req.param('id')),
    audit(db, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'hk', entity: 'room', entityId: c.req.param('id'), summary: `Room ${r.number} is now ${b.status.replace(/_/g, ' ')}` }),
  ]);
  return c.json({ ok: true });
});

// ── Rate plans: seasons, companies & agents, quotes ───────────────────────
hotel.get('/seasons', desk, async (c) => {
  const rows = await all(c.env.DB, 'SELECT id, name, from_date AS fromDate, to_date AS toDate, room_type_id AS roomTypeId, adjust_pct AS adjustPct, fixed_rate_paise AS fixedRatePaise FROM rate_seasons WHERE org_id = ? ORDER BY from_date', c.get('orgId'));
  return c.json({ seasons: rows });
});
hotel.post('/seasons', setup, async (c) => {
  const s = parse(RateSeasonInput, await c.req.json());
  const id = newId('rs');
  await c.env.DB.prepare('INSERT INTO rate_seasons (id, org_id, name, from_date, to_date, room_type_id, adjust_pct, fixed_rate_paise, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, c.get('orgId'), s.name, s.fromDate, s.toDate, s.roomTypeId ?? null, s.adjustPct, s.fixedRatePaise ?? null, nowIso()).run();
  return c.json({ id }, 201);
});
hotel.delete('/seasons/:id', setup, async (c) => {
  await c.env.DB.prepare('DELETE FROM rate_seasons WHERE id = ? AND org_id = ?').bind(c.req.param('id'), c.get('orgId')).run();
  return c.json({ ok: true });
});

hotel.get('/accounts', desk, async (c) => {
  const rows = await all(c.env.DB, 'SELECT id, kind, name, contact, phone, gstin, discount_pct AS discountPct, commission_pct AS commissionPct, credit_limit_paise AS creditLimitPaise, active FROM accounts WHERE org_id = ? ORDER BY active DESC, name', c.get('orgId'));
  return c.json({ accounts: rows });
});
hotel.post('/accounts', setup, async (c) => {
  const a = parse(AccountInput, await c.req.json());
  const id = newId('ac');
  await c.env.DB.prepare('INSERT INTO accounts (id, org_id, kind, name, contact, phone, gstin, discount_pct, commission_pct, credit_limit_paise, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, c.get('orgId'), a.kind, a.name, a.contact, a.phone || null, a.gstin || null, a.discountPct, a.commissionPct, a.creditLimitPaise, nowIso()).run();
  return c.json({ id }, 201);
});

/** Price a stay before booking: night by night, with weekend/season rates, meal plan, extra beds and account discount. */
hotel.get('/quote', desk, async (c) => {
  const q = parse(z.object({ roomTypeId: z.string(), checkIn: z.string(), checkOut: z.string(), mealPlan: z.enum(['EP', 'CP', 'MAP', 'AP']).default('EP'), adults: z.coerce.number().int().min(1).default(2), extraBeds: z.coerce.number().int().min(0).default(0), accountId: z.string().optional() }), c.req.query());
  if (![q.checkIn, q.checkOut].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)) || Number.isNaN(daysBetween(q.checkIn, q.checkOut)) || daysBetween(q.checkIn, q.checkOut) < 1 || daysBetween(q.checkIn, q.checkOut) > 60) throw new ApiError(400, 'invalid', 'Check the dates.');
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const t = await first<{ id: string; base_rate_paise: number; weekend_rate_paise: number | null; extra_bed_paise: number }>(db, 'SELECT id, base_rate_paise, weekend_rate_paise, extra_bed_paise FROM room_types WHERE id = ? AND org_id = ?', q.roomTypeId, orgId);
  if (!t) throw notFound('Room type');
  const [org, seasons, account] = await Promise.all([
    first<{ meal_cp_paise: number; meal_map_paise: number; meal_ap_paise: number }>(db, 'SELECT meal_cp_paise, meal_map_paise, meal_ap_paise FROM orgs WHERE id = ?', orgId),
    all<{ name: string; from_date: string; to_date: string; room_type_id: string | null; adjust_pct: number; fixed_rate_paise: number | null }>(db, 'SELECT name, from_date, to_date, room_type_id, adjust_pct, fixed_rate_paise FROM rate_seasons WHERE org_id = ? AND to_date >= ? AND from_date < ?', orgId, q.checkIn, q.checkOut),
    q.accountId ? first<{ discount_pct: number }>(db, 'SELECT discount_pct FROM accounts WHERE id = ? AND org_id = ?', q.accountId, orgId) : null,
  ]);
  const free = await first<{ n: number }>(db, `SELECT COUNT(*) AS n FROM rooms r WHERE r.org_id = ? AND r.room_type_id = ? AND r.active = 1 AND r.hk_status != 'out_of_order' AND NOT EXISTS (SELECT 1 FROM room_nights n WHERE n.room_id = r.id AND n.night >= ? AND n.night < ?)`, orgId, t.id, q.checkIn, q.checkOut);
  const quote = quoteStay({
    type: { id: t.id, baseRatePaise: t.base_rate_paise, weekendRatePaise: t.weekend_rate_paise, extraBedPaise: t.extra_bed_paise }, checkIn: q.checkIn, checkOut: q.checkOut,
    seasons: seasons.map((z): Season => ({ name: z.name, fromDate: z.from_date, toDate: z.to_date, roomTypeId: z.room_type_id, adjustPct: z.adjust_pct, fixedRatePaise: z.fixed_rate_paise })),
    mealPlan: q.mealPlan as MealPlan, adults: q.adults, extraBeds: q.extraBeds, mealPaise: { CP: org?.meal_cp_paise ?? 0, MAP: org?.meal_map_paise ?? 0, AP: org?.meal_ap_paise ?? 0 }, accountDiscountPct: account?.discount_pct,
  });
  return c.json({ ...quote, roomsFree: free?.n ?? 0 });
});

// ── Guest bill (folio) ────────────────────────────────────────────────────
hotel.get('/stays/:id/folio', desk, async (c) => c.json(await folio(c.env.DB, c.get('orgId'), c.req.param('id'))));

/** The guest's story: everything that happened to this stay, oldest first, and who did it. */
hotel.get('/stays/:id/story', desk, async (c) => {
  const id = c.req.param('id');
  const orgId = c.get('orgId');
  const s = await first<{ booking_id: string | null }>(c.env.DB, 'SELECT booking_id FROM stays WHERE id = ? AND org_id = ?', id, orgId);
  if (!s) throw notFound('Stay');
  const rows = await all(c.env.DB, `SELECT a.at, a.action, a.summary, u.name AS by FROM audit_log a LEFT JOIN users u ON u.uid = a.uid
    WHERE a.org_id = ? AND a.summary IS NOT NULL AND ((a.entity = 'stay' AND a.entity_id = ?)
      OR (a.entity = 'order' AND a.entity_id IN (SELECT id FROM orders WHERE stay_id = ?))
      OR (a.entity = 'folio_charge' AND a.entity_id IN (SELECT id FROM folio_charges WHERE stay_id = ?))) ORDER BY a.at LIMIT 200`, orgId, id, id, id);
  return c.json({ events: rows });
});

hotel.post('/stays/:id/charges', desk, async (c) => {
  const b = parse(FolioChargeInput, await c.req.json());
  const db = c.env.DB;
  const s = await first<{ status: string }>(db, 'SELECT status FROM stays WHERE id = ? AND org_id = ?', c.req.param('id'), c.get('orgId'));
  if (!s) throw notFound('Stay');
  if (s.status === 'out' || s.status === 'cancelled') throw new ApiError(409, 'closed', 'This bill is closed.');
  if ((b.kind === 'discount' || b.amountPaise < 0) && !has(c, 'approvals.manage')) throw new ApiError(403, 'needs_approval', 'Only a manager can give a discount on the room bill.');
  const id = newId('fc');
  await db.batch([
    db.prepare('INSERT INTO folio_charges (id, org_id, stay_id, kind, description, amount_paise, gst_percent, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, c.get('orgId'), c.req.param('id'), b.kind, b.description, b.kind === 'discount' ? -Math.abs(b.amountPaise) : b.amountPaise, b.gstPercent, c.get('caller').uid, nowIso()),
    audit(db, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'charge', entity: 'stay', entityId: c.req.param('id'), summary: `Added ${b.description} (₹${Math.abs(b.amountPaise) / 100}) to a room bill` }),
  ]);
  return c.json({ id }, 201);
});

/** Voiding a charge needs approval rights and a reason; the line stays on record. */
hotel.post('/charges/:id/void', requirePerm('approvals.manage'), async (c) => {
  const { reason } = parse(z.object({ reason: z.string().trim().min(3).max(200) }), await c.req.json());
  const r = await c.env.DB.batch([
    c.env.DB.prepare('UPDATE folio_charges SET voided_reason = ? WHERE id = ? AND org_id = ? AND voided_reason IS NULL').bind(reason, c.req.param('id'), c.get('orgId')),
    audit(c.env.DB, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'void', entity: 'folio_charge', entityId: c.req.param('id'), summary: `Removed a room bill charge: ${reason}` }),
  ]);
  if (!r[0]!.meta.changes) throw notFound('Charge');
  return c.json({ ok: true });
});

export const takePayment = async (c: Context<AppEnv>, id: string) => {
  const b = parse(FolioPaymentInput, await c.req.json());
  const db = c.env.DB;
  const s = await first<{ status: string; guest_name: string; paid: number }>(db, 'SELECT status, guest_name, (SELECT COALESCE(SUM(amount_paise), 0) FROM folio_payments p WHERE p.stay_id = stays.id) AS paid FROM stays WHERE id = ? AND org_id = ?', id, c.get('orgId'));
  if (!s || (s.status === 'cancelled' && !b.refund)) throw notFound('Stay');
  if (b.refund) {
    if (!has(c, 'approvals.manage')) throw new ApiError(403, 'needs_approval', 'Only a manager can give money back.');
    if (b.amountPaise > s.paid) throw new ApiError(400, 'invalid', `Only ₹${s.paid / 100} was paid, so no more than that can go back.`, { fields: { amountPaise: 'More than was paid' } });
  }
  const amount = b.refund ? -b.amountPaise : b.amountPaise;
  const payId = newId('fp');
  await db.batch([
    db.prepare('INSERT INTO folio_payments (id, org_id, stay_id, amount_paise, method, reference, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(payId, c.get('orgId'), id, amount, b.method, b.reference, c.get('caller').uid, nowIso()),
    audit(db, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'payment', entity: 'stay', entityId: id, summary: `${b.refund ? 'Gave back' : 'Took'} ₹${b.amountPaise / 100} (${b.method}) ${b.refund ? 'to' : 'from'} ${s.guest_name}` }),
  ]);
  return c.json({ id: payId }, 201);
};
hotel.post('/stays/:id/payments', desk, (c) => takePayment(c, c.req.param('id')));

/** Foreign guests in house whose Form C is not marked done (must be filed within 24 hours of arrival). */
hotel.get('/form-c', desk, async (c) => {
  const rows = await all<Record<string, unknown>>(c.env.DB, `${STAY_SELECT} WHERE s.org_id = ? AND s.status = 'in' AND lower(s.nationality) NOT IN ('indian', 'india') AND s.form_c_done = 0 ORDER BY s.checked_in_at`, c.get('orgId'));
  return c.json({ pending: rows.map(stayOut) });
});

// ── Tickets: maintenance, complaints, incidents, lost & found ─────────────
const ticketRow = (t: Record<string, unknown>) => ({
  id: t.id, kind: t.kind, title: t.title, detail: t.detail, roomId: t.room_id ?? undefined, roomNumber: t.room_number ?? undefined, outletId: t.outlet_id ?? undefined, location: t.location,
  priority: t.priority, status: t.status, assignedStaffId: t.assigned_staff_id ?? undefined, assignedName: t.assigned_name ?? undefined, roomBlocked: t.room_blocked === 1,
  createdAt: t.created_at, byName: t.by_name ?? '', doneAt: t.done_at ?? undefined, resolution: t.resolution,
});
hotel.get('/tickets', requireAny('maintenance.use', 'rooms.manage', 'approvals.manage'), async (c) => {
  const open = c.req.query('status') !== 'closed';
  const rows = await all<Record<string, unknown>>(c.env.DB, `SELECT t.*, r.number AS room_number, s.name AS assigned_name, u.name AS by_name FROM tickets t LEFT JOIN rooms r ON r.id = t.room_id LEFT JOIN staff s ON s.id = t.assigned_staff_id LEFT JOIN users u ON u.uid = t.created_by
    WHERE t.org_id = ? AND t.status ${open ? "IN ('open', 'in_progress')" : "IN ('done', 'cancelled')"} ${c.req.query('kind') ? 'AND t.kind = ?' : ''} ORDER BY CASE t.priority WHEN 'urgent' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, t.created_at DESC LIMIT 200`,
    ...(c.req.query('kind') ? [c.get('orgId'), c.req.query('kind')] : [c.get('orgId')]));
  return c.json({ tickets: rows.map(ticketRow) });
});
hotel.post('/tickets', requireAny('maintenance.use', 'rooms.manage', 'housekeeping.use'), async (c) => {
  const t = parse(TicketInput, await c.req.json());
  const db = c.env.DB;
  const room = t.roomId ? await first<{ number: string }>(db, 'SELECT number FROM rooms WHERE id = ? AND org_id = ?', t.roomId, c.get('orgId')) : null;
  if (t.roomId && !room) throw notFound('Room');
  if (t.assignedStaffId && !(await first(db, 'SELECT 1 AS x FROM staff WHERE id = ? AND org_id = ?', t.assignedStaffId, c.get('orgId')))) throw notFound('Staff member');
  if (t.outletId && !(await first(db, 'SELECT 1 AS x FROM outlets WHERE id = ? AND org_id = ?', t.outletId, c.get('orgId')))) throw notFound('Outlet');
  const id = newId('tk');
  const block = t.blockRoom && !!room;
  await db.batch([
    db.prepare('INSERT INTO tickets (id, org_id, kind, title, detail, room_id, outlet_id, location, priority, assigned_staff_id, room_blocked, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, c.get('orgId'), t.kind, t.title, t.detail, t.roomId ?? null, t.outletId ?? null, t.location, t.priority, t.assignedStaffId ?? null, block ? 1 : 0, c.get('caller').uid, nowIso()),
    ...(block ? [db.prepare("UPDATE rooms SET hk_status = 'out_of_order', hk_note = ?, hk_updated_at = ?, hk_by = ? WHERE id = ?").bind(t.title, nowIso(), c.get('caller').uid, t.roomId)] : []),
    audit(db, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'create', entity: 'ticket', entityId: id, summary: `${t.kind === 'maintenance' ? 'Repair' : t.kind === 'lost_found' ? 'Lost & found' : t.kind[0]!.toUpperCase() + t.kind.slice(1)}: ${t.title}${room ? ` (room ${room.number}${block ? ', blocked' : ''})` : ''}` }),
  ]);
  return c.json({ id }, 201);
});
hotel.patch('/tickets/:id', requireAny('maintenance.use', 'rooms.manage'), async (c) => {
  const u = parsePatch(TicketUpdate, await c.req.json());
  const db = c.env.DB;
  const t = await first<{ title: string; room_id: string | null; room_blocked: number; status: string }>(db, 'SELECT title, room_id, room_blocked, status FROM tickets WHERE id = ? AND org_id = ?', c.req.param('id'), c.get('orgId'));
  if (!t) throw notFound('Ticket');
  const closing = (u.status === 'done' || u.status === 'cancelled') && t.status !== 'done' && t.status !== 'cancelled';
  if (u.assignedStaffId && !(await first(db, 'SELECT 1 AS x FROM staff WHERE id = ? AND org_id = ?', u.assignedStaffId, c.get('orgId')))) throw notFound('Staff member');
  const reopening = (u.status === 'open' || u.status === 'in_progress') && (t.status === 'done' || t.status === 'cancelled');
  const sc = setClause({ status: u.status, assigned_staff_id: u.assignedStaffId, resolution: u.resolution, priority: u.priority, done_at: closing ? nowIso() : reopening ? null : undefined, done_by: closing ? c.get('caller').uid : reopening ? null : undefined });
  if (!sc) return c.json({ ok: true });
  const stmts = [db.prepare(`UPDATE tickets SET ${sc.sql} WHERE id = ?`).bind(...sc.args, c.req.param('id'))];
  // A fixed room goes back to housekeeping to be cleaned before it is sold.
  if (closing && t.room_blocked && t.room_id) stmts.push(db.prepare("UPDATE rooms SET hk_status = 'dirty', hk_note = 'Back from maintenance', hk_updated_at = ? WHERE id = ? AND hk_status = 'out_of_order'").bind(nowIso(), t.room_id));
  if (closing) stmts.push(audit(db, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'ticket_done', entity: 'ticket', entityId: c.req.param('id'), summary: `Closed: ${t.title}` }));
  await db.batch(stmts);
  return c.json({ ok: true });
});

// ── Gate register (visitors, vendors, deliveries) ─────────────────────────
hotel.get('/gate', async (c) => {
  const day = dayParam(c.req.query('date'));
  const { start, end } = istDayRange(day);
  const rows = await all(c.env.DB, 'SELECT id, kind, name, phone, purpose, meeting, in_at AS inAt, out_at AS outAt FROM gate_log WHERE org_id = ? AND ((in_at >= ? AND in_at < ?) OR out_at IS NULL) ORDER BY in_at DESC', c.get('orgId'), start, end);
  return c.json({ entries: rows });
});
hotel.post('/gate', async (c) => {
  const g = parse(GateInput, await c.req.json());
  const id = newId('gt');
  await c.env.DB.prepare('INSERT INTO gate_log (id, org_id, kind, name, phone, purpose, meeting, in_at, by_uid) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, c.get('orgId'), g.kind, g.name, g.phone || null, g.purpose, g.meeting, nowIso(), c.get('caller').uid).run();
  return c.json({ id }, 201);
});
hotel.post('/gate/:id/out', async (c) => {
  await c.env.DB.prepare('UPDATE gate_log SET out_at = ? WHERE id = ? AND org_id = ? AND out_at IS NULL').bind(nowIso(), c.req.param('id'), c.get('orgId')).run();
  return c.json({ ok: true });
});

// ── Guest feedback (collected by the public QR page) ──────────────────────
hotel.get('/feedback', requireAny('reports.view', 'approvals.manage'), async (c) => {
  const rows = await all<{ id: string; rating: number; comment: string; phone: string | null; about: string; created_at: string }>(c.env.DB, 'SELECT id, rating, comment, phone, about, created_at FROM feedback WHERE org_id = ? ORDER BY created_at DESC LIMIT 200', c.get('orgId'));
  const avg = rows.length ? Math.round((rows.reduce((s, r) => s + r.rating, 0) / rows.length) * 10) / 10 : null;
  return c.json({ feedback: rows.map((r) => ({ id: r.id, rating: r.rating, comment: r.comment, phone: r.phone ?? undefined, about: r.about, createdAt: r.created_at })), average: avg, unhappy: rows.filter((r) => r.rating <= 3).length });
});

// ── Night audit / day close ───────────────────────────────────────────────
export async function daySummary(db: D1Database, orgId: string, date: string) {
  const { start, end } = istDayRange(date);
  const [roomCount, sold, stayRev, arrivalsLeft, departuresLeft, outlets, orders, folioPay, bookingPay, expenses, cashOut, cashFolio, cashBooking, cashPo] = await Promise.all([
    first<{ n: number }>(db, "SELECT COUNT(*) AS n FROM rooms WHERE org_id = ? AND active = 1 AND hk_status != 'out_of_order'", orgId),
    first<{ n: number }>(db, "SELECT COUNT(*) AS n FROM room_nights n JOIN stays s ON s.id = n.stay_id WHERE n.org_id = ? AND n.night = ? AND s.status IN ('in', 'out')", orgId, date),
    first<{ v: number }>(db, "SELECT COALESCE(SUM(s.rate_paise), 0) AS v FROM room_nights n JOIN stays s ON s.id = n.stay_id WHERE n.org_id = ? AND n.night = ? AND s.status IN ('in', 'out')", orgId, date),
    all<{ id: string; guest_name: string; room_number: string }>(db, "SELECT s.id, s.guest_name, r.number AS room_number FROM stays s JOIN rooms r ON r.id = s.room_id WHERE s.org_id = ? AND s.status = 'reserved' AND s.check_in <= ?", orgId, date),
    all<{ id: string; guest_name: string; room_number: string }>(db, "SELECT s.id, s.guest_name, r.number AS room_number FROM stays s JOIN rooms r ON r.id = s.room_id WHERE s.org_id = ? AND s.status = 'in' AND s.check_out <= ?", orgId, date),
    all<{ id: string; name: string }>(db, 'SELECT id, name FROM outlets WHERE org_id = ?', orgId),
    cafeSales(db, orgId, start, end),
    first<{ v: number }>(db, 'SELECT COALESCE(SUM(amount_paise), 0) AS v FROM folio_payments WHERE org_id = ? AND created_at >= ? AND created_at < ?', orgId, start, end),
    first<{ v: number }>(db, 'SELECT COALESCE(SUM(amount_paise), 0) AS v FROM payments WHERE org_id = ? AND paid_on = ?', orgId, date),
    first<{ v: number }>(db, "SELECT COALESCE(SUM(amount_paise), 0) AS v FROM expenses WHERE org_id = ? AND spent_on = ? AND status = 'approved'", orgId, date),
    // Only cash leaves the drawer; petty cash paid by UPI does not.
    first<{ v: number }>(db, "SELECT COALESCE(SUM(amount_paise), 0) AS v FROM expenses WHERE org_id = ? AND spent_on = ? AND status = 'approved' AND method = 'cash'", orgId, date),
    first<{ v: number }>(db, "SELECT COALESCE(SUM(amount_paise), 0) AS v FROM folio_payments WHERE org_id = ? AND method = 'cash' AND created_at >= ? AND created_at < ?", orgId, start, end),
    first<{ v: number }>(db, "SELECT COALESCE(SUM(amount_paise), 0) AS v FROM payments WHERE org_id = ? AND method = 'cash' AND paid_on = ?", orgId, date),
    // Suppliers paid from the drawer.
    first<{ v: number }>(db, "SELECT COALESCE(SUM(paid_paise), 0) AS v FROM purchase_orders WHERE org_id = ? AND paid_method = 'cash' AND paid_at >= ? AND paid_at < ?", orgId, start, end),
  ]);
  const rooms = roomCount?.n ?? 0;
  const roomsSold = sold?.n ?? 0;
  const roomRevenue = stayRev?.v ?? 0;
  const pettyCash = expenses?.v ?? 0;
  return {
    date,
    rooms: { available: rooms, sold: roomsSold, occupancyPct: rooms ? Math.round((roomsSold / rooms) * 100) : 0, revenuePaise: roomRevenue, adrPaise: roomsSold ? Math.round(roomRevenue / roomsSold) : 0, revparPaise: rooms ? Math.round(roomRevenue / rooms) : 0 },
    outlets: [...new Set(orders.map((o) => o.outletId))].map((id) => {
      const mine = orders.filter((o) => o.outletId === id);
      return { outletId: id, name: outlets.find((x) => x.id === id)?.name ?? 'Cafe / restaurant', bills: mine.length, salesPaise: mine.reduce((s, o) => s + o.netPaise, 0) };
    }),
    collected: { roomBillsPaise: folioPay?.v ?? 0, banquetPaise: bookingPay?.v ?? 0, // What guests paid at the table, GST included. Bills put on a room are collected with the room bill.
      fnbPaise: orders.filter((o) => o.method !== 'room').reduce((s, o) => s + o.totalPaise, 0) },
    pettyCashPaise: pettyCash,
    supplierCashPaise: cashPo?.v ?? 0,
    cashExpectedPaise: orders.reduce((s, o) => s + o.cashPaise, 0) + (cashFolio?.v ?? 0) + (cashBooking?.v ?? 0) - (cashOut?.v ?? 0) - (cashPo?.v ?? 0),
    pending: { notArrived: arrivalsLeft.map((s) => ({ id: s.id, guestName: s.guest_name, room: s.room_number })), notCheckedOut: departuresLeft.map((s) => ({ id: s.id, guestName: s.guest_name, room: s.room_number })) },
  };
}

hotel.get('/day-close', requireAny('money.view', 'approvals.manage'), async (c) => {
  const date = dayParam(c.req.query('date'));
  const done = await first<Record<string, unknown>>(c.env.DB, 'SELECT d.*, u.name AS by_name FROM day_closes d LEFT JOIN users u ON u.uid = d.closed_by WHERE d.org_id = ? AND d.date = ?', c.get('orgId'), date);
  const recent = await all(c.env.DB, 'SELECT date, cash_expected_paise AS cashExpectedPaise, cash_counted_paise AS cashCountedPaise, closed_at AS closedAt FROM day_closes WHERE org_id = ? ORDER BY date DESC LIMIT 14', c.get('orgId'));
  return c.json({
    summary: done ? JSON.parse(String(done.summary_json)) : await daySummary(c.env.DB, c.get('orgId'), date),
    closed: done ? { by: done.by_name ?? '', at: done.closed_at, cashCountedPaise: done.cash_counted_paise ?? undefined, note: done.note } : null,
    recent,
  });
});

hotel.post('/day-close', requireAny('money.view', 'approvals.manage'), async (c) => {
  const b = parse(DayCloseInput, await c.req.json());
  const date = dayParam(c.req.query('date'));
  const db = c.env.DB;
  const orgId = c.get('orgId');
  if (date > todayIST()) throw new ApiError(400, 'invalid', 'You cannot close a day that has not come yet.');
  if (await first(db, 'SELECT 1 AS x FROM day_closes WHERE org_id = ? AND date = ?', orgId, date)) throw new ApiError(409, 'closed', 'This day is already closed.');
  let summary = await daySummary(db, orgId, date);
  const stmts: D1PreparedStatement[] = [];
  if (b.markNoShows) {
    // Only guests due before today; today's arrivals may still come late at night.
    const due = summary.pending.notArrived.length ? await all<{ id: string }>(db, "SELECT id FROM stays WHERE org_id = ? AND status = 'reserved' AND check_in < ?", orgId, date) : [];
    for (const s of due) stmts.push(db.prepare("UPDATE stays SET status = 'cancelled', cancel_reason = 'no_show' WHERE id = ?").bind(s.id), db.prepare('DELETE FROM room_nights WHERE stay_id = ?').bind(s.id));
  }
  if (stmts.length) {
    await db.batch(stmts);
    summary = await daySummary(db, orgId, date);
  }
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO day_closes (org_id, date, summary_json, cash_expected_paise, cash_counted_paise, note, closed_by, closed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(orgId, date, JSON.stringify(summary), summary.cashExpectedPaise, b.cashCountedPaise ?? null, b.note, c.get('caller').uid, nowIso()),
    audit(db, { orgId, uid: c.get('caller').uid, action: 'day_close', entity: 'day', entityId: date, summary: `Closed the day ${date}: ${summary.rooms.occupancyPct}% rooms, cash ${b.cashCountedPaise !== undefined && b.cashCountedPaise !== summary.cashExpectedPaise ? `short/over by ₹${Math.abs((b.cashCountedPaise - summary.cashExpectedPaise) / 100)}` : 'matches'}` }),
  ]);
  return c.json({ summary }, 201);
});

/** Nights since this date for the day-close reminder (shown on the command centre if yesterday is not closed). */
export const yesterday = () => addDays(todayIST(), -1);
