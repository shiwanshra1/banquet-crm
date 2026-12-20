import { Hono } from 'hono';
import { RoomInput, StayExtra, StayInput, addDays, daysBetween, gstBreakup, invoiceNumber, quoteStay, roomGstPercent, todayIST, type MealPlan, type Season } from '@atithi/shared';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { all, audit, first, newId, nowIso, setClause } from '../lib/db';
import { ApiError, notFound, parse } from '../lib/errors';
import { requireOrg, requirePerm, has } from '../middleware/auth';

export const rooms = new Hono<AppEnv>();
rooms.use('*', requireOrg);
// Housekeeping and the owner's views read rooms too; everything that books or bills needs rooms.manage.
rooms.use('/stays/*', requirePerm('rooms.manage'));
rooms.use('/stays', requirePerm('rooms.manage'));
rooms.use('/grid', requirePerm('rooms.manage'));

const nights = (checkIn: string, checkOut: string) => Array.from({ length: daysBetween(checkIn, checkOut) }, (_, i) => addDays(checkIn, i));

function stayOut(s: Record<string, unknown>) {
  const n = daysBetween(String(s.check_in), String(s.check_out));
  const taxable = n * Number(s.rate_paise);
  const gst = gstBreakup(taxable, Number(s.gst_percent));
  return {
    id: s.id, roomId: s.room_id, roomNumber: s.room_number, bookingId: s.booking_id ?? undefined, bookingTitle: s.booking_title ?? undefined,
    guestName: s.guest_name, guestPhone: s.guest_phone ?? '', checkIn: s.check_in, checkOut: s.check_out, nights: n,
    ratePaise: s.rate_paise, gstPercent: s.gst_percent, status: s.status, totalPaise: taxable + gst.total, gst,
    mealPlan: s.meal_plan ?? 'EP', adults: s.adults ?? 1, children: s.children ?? 0, extraBeds: s.extra_beds ?? 0, source: s.source ?? 'walk_in',
    nationality: s.nationality ?? 'Indian', idType: s.id_type ?? undefined, idNumber: s.id_number ?? undefined, address: s.address ?? undefined,
    formCDone: s.form_c_done === 1, accountId: s.account_id ?? undefined, accountName: s.account_name ?? undefined, roomType: s.room_type_name ?? s.room_type ?? undefined,
    cancelReason: s.cancel_reason ?? undefined, invoiceNo: s.invoice_no ?? undefined, checkedInAt: s.checked_in_at ?? undefined, checkedOutAt: s.checked_out_at ?? undefined,
  };
}

export const STAY_SELECT = `SELECT s.*, r.number AS room_number, r.type AS room_type, t.name AS room_type_name, a.name AS account_name, b.title AS booking_title FROM stays s JOIN rooms r ON r.id = s.room_id LEFT JOIN room_types t ON t.id = r.room_type_id LEFT JOIN accounts a ON a.id = s.account_id LEFT JOIN bookings b ON b.id = s.booking_id`;
export { stayOut };

// ── Rooms ─────────────────────────────────────────────────────────────────
rooms.get('/', async (c) => {
  if (!['rooms.manage', 'housekeeping.use', 'org.manage', 'reports.view', 'maintenance.use'].some((p) => has(c, p as never))) throw new ApiError(403, 'forbidden', 'Your role cannot do this.');
  const rows = await all<Record<string, unknown>>(c.env.DB, 'SELECT r.*, t.name AS type_name FROM rooms r LEFT JOIN room_types t ON t.id = r.room_type_id WHERE r.org_id = ? AND r.active = 1 ORDER BY CAST(r.floor AS INTEGER), r.floor, r.number', c.get('orgId'));
  return c.json({ rooms: rows.map((r) => ({ id: r.id, number: r.number, type: r.type_name ?? r.type, roomTypeId: r.room_type_id ?? undefined, ...(has(c, 'money.view') || has(c, 'rooms.manage') ? { ratePaise: r.rate_paise } : {}), floor: r.floor, hkStatus: r.hk_status, hkNote: r.hk_note })) });
});

rooms.post('/', requirePerm('org.manage'), async (c) => {
  const body = (await c.req.json()) as { rooms?: unknown };
  const list = Array.isArray(body?.rooms) ? body.rooms.map((r) => parse(RoomInput, r)) : [parse(RoomInput, body)];
  try {
    await c.env.DB.batch(list.map((r) => c.env.DB.prepare('INSERT INTO rooms (id, org_id, number, type, rate_paise, floor) VALUES (?, ?, ?, ?, ?, ?)').bind(newId('rm'), c.get('orgId'), r.number, r.type, r.ratePaise, r.floor)));
  } catch (e) {
    if (/UNIQUE|constraint/i.test(String(e))) throw new ApiError(409, 'duplicate', 'A room with that number already exists.');
    throw e;
  }
  return c.json({ added: list.length }, 201);
});

/** Availability grid: for each room, which nights in [from, to) are taken and by whom. */
rooms.get('/grid', async (c) => {
  const from = c.req.query('from') ?? todayIST();
  const days = Math.min(31, Math.max(1, Number(c.req.query('days') ?? 14)));
  const to = addDays(from, days);
  const taken = await all<{ room_id: string; night: string; stay_id: string; guest_name: string; status: string }>(
    c.env.DB,
    'SELECT n.room_id, n.night, n.stay_id, s.guest_name, s.status FROM room_nights n JOIN stays s ON s.id = n.stay_id WHERE n.org_id = ? AND n.night >= ? AND n.night < ?',
    c.get('orgId'), from, to,
  );
  const roomCount = (await first<{ n: number }>(c.env.DB, 'SELECT COUNT(*) AS n FROM rooms WHERE org_id = ? AND active = 1', c.get('orgId')))?.n ?? 0;
  const dates = Array.from({ length: days }, (_, i) => addDays(from, i));
  return c.json({
    from, dates,
    nights: taken.map((t) => ({ roomId: t.room_id, night: t.night, stayId: t.stay_id, guestName: t.guest_name, status: t.status })),
    occupancy: dates.map((d) => ({ date: d, taken: taken.filter((t) => t.night === d).length, rooms: roomCount })),
  });
});

// ── Stays ─────────────────────────────────────────────────────────────────
rooms.get('/stays', async (c) => {
  const status = c.req.query('status');
  const today = todayIST();
  // Default: everything current or upcoming (arrivals, in-house).
  const rows = status
    ? await all<Record<string, unknown>>(c.env.DB, `${STAY_SELECT} WHERE s.org_id = ? AND s.status = ? ORDER BY s.check_in DESC LIMIT 200`, c.get('orgId'), status)
    : await all<Record<string, unknown>>(c.env.DB, `${STAY_SELECT} WHERE s.org_id = ? AND s.status IN ('reserved', 'in') AND s.check_out >= ? ORDER BY s.check_in, r.number`, c.get('orgId'), today);
  return c.json({ stays: rows.map(stayOut) });
});

/** Reserve a room. Every night is a row keyed (room, night), so overlapping stays fail as a whole → 409. */
rooms.post('/stays', async (c) => {
  const raw = await c.req.json();
  const s = parse(StayInput, raw);
  const x = parse(StayExtra, raw);
  const enquiryId = typeof (raw as { enquiryId?: unknown }).enquiryId === 'string' ? (raw as { enquiryId: string }).enquiryId : undefined;
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const room = await first<{ rate_paise: number; room_type_id: string | null; hk_status: string }>(db, 'SELECT rate_paise, room_type_id, hk_status FROM rooms WHERE id = ? AND org_id = ? AND active = 1', s.roomId, orgId);
  if (!room) throw notFound('Room');
  if (daysBetween(s.checkIn, s.checkOut) > 60) throw new ApiError(400, 'invalid', 'A stay can be at most 60 nights.', { fields: { checkOut: 'At most 60 nights' } });
  if (s.bookingId && !(await first(db, 'SELECT 1 AS x FROM bookings WHERE id = ? AND org_id = ?', s.bookingId, orgId))) throw notFound('Booking');
  if (room.hk_status === 'out_of_order' && s.checkIn <= todayIST()) throw new ApiError(409, 'out_of_order', 'This room is out of order. Pick another room or close the maintenance ticket first.');
  const org = await first<{ room_gst_low_pct: number; room_gst_high_pct: number; room_gst_threshold_paise: number; meal_cp_paise: number; meal_map_paise: number; meal_ap_paise: number }>(db, 'SELECT room_gst_low_pct, room_gst_high_pct, room_gst_threshold_paise, meal_cp_paise, meal_map_paise, meal_ap_paise FROM orgs WHERE id = ?', orgId);
  const account = x.accountId ? await first<{ discount_pct: number }>(db, 'SELECT discount_pct FROM accounts WHERE id = ? AND org_id = ? AND active = 1', x.accountId, orgId) : null;
  if (x.accountId && !account) throw notFound('Company / agent');
  // Rate: what the desk typed, else the room type's rate plan (weekend, seasons, account discount), else the room's rate.
  let rate = s.ratePaise;
  if (rate === undefined && room.room_type_id) {
    const t = await first<{ id: string; base_rate_paise: number; weekend_rate_paise: number | null; extra_bed_paise: number }>(db, 'SELECT id, base_rate_paise, weekend_rate_paise, extra_bed_paise FROM room_types WHERE id = ?', room.room_type_id);
    if (t) {
      const seasons = await all<{ name: string; from_date: string; to_date: string; room_type_id: string | null; adjust_pct: number; fixed_rate_paise: number | null }>(db, 'SELECT name, from_date, to_date, room_type_id, adjust_pct, fixed_rate_paise FROM rate_seasons WHERE org_id = ? AND to_date >= ? AND from_date < ?', orgId, s.checkIn, s.checkOut);
      const q = quoteStay({
        type: { id: t.id, baseRatePaise: t.base_rate_paise, weekendRatePaise: t.weekend_rate_paise, extraBedPaise: t.extra_bed_paise }, checkIn: s.checkIn, checkOut: s.checkOut,
        seasons: seasons.map((z): Season => ({ name: z.name, fromDate: z.from_date, toDate: z.to_date, roomTypeId: z.room_type_id, adjustPct: z.adjust_pct, fixedRatePaise: z.fixed_rate_paise })),
        mealPlan: 'EP', adults: x.adults, extraBeds: 0, mealPaise: { CP: 0, MAP: 0, AP: 0 }, accountDiscountPct: account?.discount_pct,
      });
      rate = q.avgRatePaise;
    }
  }
  rate ??= Math.round(room.rate_paise * (1 - (account?.discount_pct ?? 0) / 100));
  const gstPercent = s.gstPercent ?? (org ? roomGstPercent(rate, { lowPct: org.room_gst_low_pct, highPct: org.room_gst_high_pct, thresholdPaise: org.room_gst_threshold_paise }) : 5);
  const id = newId('sy');
  try {
    await db.batch([
      db.prepare(`INSERT INTO stays (id, org_id, room_id, booking_id, guest_name, guest_phone, check_in, check_out, rate_paise, gst_percent, created_by, created_at,
          meal_plan, adults, children, extra_beds, account_id, source, nationality, id_type, id_number, address) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(id, orgId, s.roomId, s.bookingId ?? null, s.guestName, s.guestPhone || null, s.checkIn, s.checkOut, rate, gstPercent, c.get('caller').uid, nowIso(),
          x.mealPlan, x.adults, x.children, x.extraBeds, x.accountId ?? null, x.source, x.nationality, x.idType ?? null, x.idNumber ?? null, x.address ?? null),
      ...nights(s.checkIn, s.checkOut).map((n) => db.prepare('INSERT INTO room_nights (room_id, night, org_id, stay_id) VALUES (?, ?, ?, ?)').bind(s.roomId, n, orgId, id)),
      ...(enquiryId ? [db.prepare("UPDATE enquiries SET stay_id = ?, outcome = 'booked', status = 'closed', closed_at = COALESCE(closed_at, ?) WHERE id = ? AND org_id = ?").bind(id, nowIso(), enquiryId, orgId)] : []),
      audit(db, { orgId, uid: c.get('caller').uid, action: 'reserved', entity: 'stay', entityId: id, summary: `Reserved a room for ${s.guestName} (${s.checkIn}, ${daysBetween(s.checkIn, s.checkOut)} night${daysBetween(s.checkIn, s.checkOut) > 1 ? 's' : ''})` }),
    ]);
  } catch (e) {
    if (/UNIQUE|PRIMARY KEY|constraint/i.test(String(e))) {
      const clash = await first<{ guest_name: string; check_in: string; check_out: string }>(db, `SELECT s.guest_name, s.check_in, s.check_out FROM room_nights n JOIN stays s ON s.id = n.stay_id WHERE n.room_id = ? AND n.night >= ? AND n.night < ? LIMIT 1`, s.roomId, s.checkIn, s.checkOut);
      throw new ApiError(409, 'room_taken', 'This room is already booked for some of these nights.', { conflict: clash });
    }
    throw e;
  }
  return c.json({ id, ratePaise: rate, gstPercent }, 201);
});

/** Guest registration details (ID typed in, no photos), meal plan and Form C for foreign guests. */
rooms.patch('/stays/:id/guest', async (c) => {
  const raw = (await c.req.json()) as Record<string, unknown>;
  const u = parse(StayExtra.partial().extend({ formCDone: z.boolean().optional(), guestName: z.string().trim().min(2).max(120).optional() }), raw);
  const pick = <K extends keyof typeof u>(k: K) => (k in raw ? u[k] : undefined);
  const sc = setClause({
    guest_name: pick('guestName'), meal_plan: pick('mealPlan'), adults: pick('adults'), children: pick('children'), extra_beds: pick('extraBeds'), account_id: pick('accountId'),
    source: pick('source'), nationality: pick('nationality'), id_type: pick('idType'), id_number: pick('idNumber'), address: pick('address'),
    form_c_done: u.formCDone === undefined ? undefined : u.formCDone ? 1 : 0,
  });
  if (!sc) return c.json({ ok: true });
  const r = await c.env.DB.prepare(`UPDATE stays SET ${sc.sql} WHERE id = ? AND org_id = ?`).bind(...sc.args, c.req.param('id'), c.get('orgId')).run();
  if (!r.meta.changes) throw notFound('Stay');
  return c.json({ ok: true });
});

/** Guest did not come: frees the room and records it (feeds the no-show forecast). */
rooms.post('/stays/:id/no-show', async (c) => {
  const db = c.env.DB;
  const s = await first<{ id: string; status: string; guest_name: string }>(db, 'SELECT id, status, guest_name FROM stays WHERE id = ? AND org_id = ?', c.req.param('id'), c.get('orgId'));
  if (!s) throw notFound('Stay');
  if (s.status !== 'reserved') throw new ApiError(409, 'bad_state', 'Only a reservation can be marked as a no-show.');
  await db.batch([
    db.prepare("UPDATE stays SET status = 'cancelled', cancel_reason = 'no_show' WHERE id = ?").bind(s.id),
    db.prepare('DELETE FROM room_nights WHERE stay_id = ?').bind(s.id),
    audit(db, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'no_show', entity: 'stay', entityId: s.id, summary: `${s.guest_name} did not arrive (no-show)` }),
  ]);
  return c.json({ ok: true });
});

/** Check in, check out (frees future nights when leaving early) or cancel (frees all nights). */
rooms.post('/stays/:id/:action{in|out|cancelled}', async (c) => {
  const db = c.env.DB;
  const action = c.req.param('action') as 'in' | 'out' | 'cancelled';
  const s = await first<{ id: string; status: string; check_in: string; check_out: string }>(db, 'SELECT id, status, check_in, check_out FROM stays WHERE id = ? AND org_id = ?', c.req.param('id'), c.get('orgId'));
  if (!s) throw notFound('Stay');
  const allowed: Record<string, string[]> = { in: ['reserved'], out: ['in'], cancelled: ['reserved'] };
  if (!allowed[action]!.includes(s.status)) throw new ApiError(409, 'bad_state', `Cannot ${action === 'cancelled' ? 'cancel' : `check ${action}`} a stay that is ${s.status}.`);
  const today = todayIST();
  const at = nowIso();
  const stmts = [db.prepare('UPDATE stays SET status = ? WHERE id = ?').bind(action, s.id)];
  if (action === 'in') stmts.push(db.prepare('UPDATE stays SET checked_in_at = ? WHERE id = ?').bind(at, s.id));
  if (action === 'out') {
    // One GST invoice number per stay, in sequence for the financial year.
    const seq = await first<{ invoice_seq: number }>(db, 'UPDATE orgs SET invoice_seq = invoice_seq + 1 WHERE id = ? RETURNING invoice_seq', c.get('orgId'));
    stmts.push(db.prepare('UPDATE stays SET checked_out_at = ?, invoice_no = COALESCE(invoice_no, ?) WHERE id = ?').bind(at, invoiceNumber(seq?.invoice_seq ?? 1, today), s.id));
    stmts.push(db.prepare("UPDATE rooms SET hk_status = 'dirty', hk_updated_at = ? WHERE id = (SELECT room_id FROM stays WHERE id = ?) AND hk_status != 'out_of_order'").bind(at, s.id));
  }
  if (action === 'cancelled') stmts.push(db.prepare('DELETE FROM room_nights WHERE stay_id = ?').bind(s.id));
  if (action === 'out' && today < s.check_out) {
    stmts.push(db.prepare('DELETE FROM room_nights WHERE stay_id = ? AND night >= ?').bind(s.id, today));
    stmts.push(db.prepare('UPDATE stays SET check_out = ? WHERE id = ?').bind(today > s.check_in ? today : addDays(s.check_in, 1), s.id));
  }
  stmts.push(audit(db, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: `stay_${action}`, entity: 'stay', entityId: s.id, summary: action === 'in' ? 'Guest checked in' : action === 'out' ? 'Guest checked out' : 'Reservation cancelled' }));
  await db.batch(stmts);
  const row = await first<Record<string, unknown>>(db, `${STAY_SELECT} WHERE s.id = ?`, s.id);
  return c.json({ stay: stayOut(row!) });
});

// ── Customer 360° ─────────────────────────────────────────────────────────
/** Everything about one phone number across leads, events, cafe visits and room stays. */
export const customers = new Hono<AppEnv>();
customers.use('*', requireOrg, requirePerm('crm.manage'));
customers.get('/:phone', async (c) => {
  const phone = c.req.param('phone').replace(/\D/g, '').slice(-10);
  if (!/^[6-9]\d{9}$/.test(phone)) throw new ApiError(400, 'invalid', 'Give a 10-digit mobile number.');
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const [leads, bookings, orders, stays] = await Promise.all([
    all(db, 'SELECT id, name, event_type AS eventType, event_date AS eventDate, stage, created_at AS createdAt FROM leads WHERE org_id = ? AND phone = ? ORDER BY created_at DESC', orgId, phone),
    all(db, 'SELECT id, title, date, slot, status, guests FROM bookings WHERE org_id = ? AND client_phone = ? ORDER BY date DESC', orgId, phone),
    all<{ id: string; closed_at: string; total: number }>(db, `SELECT o.id, o.closed_at, (SELECT COALESCE(SUM(l.qty * l.price_paise), 0) FROM order_lines l WHERE l.order_id = o.id) - o.discount_paise AS total FROM orders o WHERE o.org_id = ? AND o.guest_phone = ? AND o.status = 'paid' ORDER BY o.closed_at DESC LIMIT 50`, orgId, phone),
    all(db, `${STAY_SELECT} WHERE s.org_id = ? AND s.guest_phone = ? ORDER BY s.check_in DESC LIMIT 50`, orgId, phone),
  ]);
  const name = (leads[0] as { name?: string } | undefined)?.name ?? (stays[0] as { guest_name?: string } | undefined)?.guest_name;
  const money = has(c, 'money.view');
  return c.json({
    phone, name, leads, bookings,
    cafe: { visits: orders.length, lastVisit: orders[0]?.closed_at, ...(money ? { spentPaise: orders.reduce((s, o) => s + o.total, 0) } : {}) },
    stays: (stays as Record<string, unknown>[]).map(stayOut),
  });
});
