import { Hono, type Context } from 'hono';
import { RoomInput, StayChangeInput, StayExtra, StayInput, addDays, daysBetween, invoiceNumber, quoteStay, roomGstPercent, todayIST, type Season } from '@atithi/shared';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { all, audit, first, newId, nowIso, setClause } from '../lib/db';
import { ApiError, notFound, parse, warnUnless } from '../lib/errors';
import { requireOrg, requirePerm, has } from '../middleware/auth';
import { STAY_SELECT, folio, stayOut } from '../lib/folio';

export const rooms = new Hono<AppEnv>();
rooms.use('*', requireOrg);
// Housekeeping and the owner's views read rooms too; everything that books or bills needs rooms.manage.
rooms.use('/stays/*', requirePerm('rooms.manage'));
rooms.use('/stays', requirePerm('rooms.manage'));
rooms.use('/grid', requirePerm('rooms.manage'));

const nights = (checkIn: string, checkOut: string) => Array.from({ length: daysBetween(checkIn, checkOut) }, (_, i) => addDays(checkIn, i));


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
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || Number.isNaN(Date.parse(from))) throw new ApiError(400, 'invalid', 'Dates must be YYYY-MM-DD.');
  const days = Math.min(31, Math.max(1, Number(c.req.query('days') ?? 14) || 14));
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
  // Default: everything current or upcoming (arrivals, in-house). Guests past their check-out date stay on the list.
  const rows = status
    ? await all<Record<string, unknown>>(c.env.DB, `${STAY_SELECT} WHERE s.org_id = ? AND s.status = ? ORDER BY s.check_in DESC LIMIT 200`, c.get('orgId'), status)
    : await all<Record<string, unknown>>(c.env.DB, `${STAY_SELECT} WHERE s.org_id = ? AND s.status IN ('reserved', 'in') AND (s.status = 'in' OR s.check_out >= ?) ORDER BY s.check_in, r.number`, c.get('orgId'), today);
  return c.json({ stays: rows.map(stayOut) });
});

/** Has this guest stayed before? By mobile number: name, how often, and money still owed from last time. */
rooms.get('/stays/guest', async (c) => {
  const phone = (c.req.query('phone') ?? '').replace(/\D/g, '').slice(-10);
  if (!/^[6-9]\d{9}$/.test(phone)) throw new ApiError(400, 'invalid', 'Give a 10-digit mobile number.');
  const rows = await all<{ guest_name: string; check_out: string; left_owing_paise: number; id_number: string | null; room: string }>(c.env.DB, "SELECT s.guest_name, s.check_out, s.left_owing_paise, s.id_number, r.number AS room FROM stays s JOIN rooms r ON r.id = s.room_id WHERE s.org_id = ? AND s.guest_phone = ? AND s.status = 'out' ORDER BY s.check_out DESC LIMIT 50", c.get('orgId'), phone);
  const last = rows[0];
  return c.json({ guest: last ? { name: last.guest_name, visits: rows.length, lastOn: last.check_out, lastRoom: last.room, owingPaise: rows.reduce((s, r) => s + r.left_owing_paise, 0), hasId: rows.some((r) => !!r.id_number && r.guest_name.toLowerCase() === last.guest_name.toLowerCase()) } : null });
});

/** Reserve a room. Every night is a row keyed (room, night), so overlapping stays fail as a whole → 409. */
rooms.post('/stays', async (c) => {
  const raw = await c.req.json();
  const s = parse(StayInput, raw);
  const x = parse(StayExtra, raw);
  const enquiryId = typeof (raw as { enquiryId?: unknown }).enquiryId === 'string' ? (raw as { enquiryId: string }).enquiryId : undefined;
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const room = await first<{ rate_paise: number; room_type_id: string | null; hk_status: string; max_adults: number | null }>(db, 'SELECT rate_paise, room_type_id, hk_status, (SELECT max_adults FROM room_types t WHERE t.id = rooms.room_type_id) AS max_adults FROM rooms WHERE id = ? AND org_id = ? AND active = 1', s.roomId, orgId);
  if (!room) throw notFound('Room');
  if (daysBetween(s.checkIn, s.checkOut) > 60) throw new ApiError(400, 'invalid', 'A stay can be at most 60 nights.', { fields: { checkOut: 'At most 60 nights' } });
  // A guest who walks in after midnight may still be put on last night.
  if (s.checkIn < addDays(todayIST(), -1)) throw new ApiError(400, 'invalid', 'That date has already passed.', { fields: { checkIn: 'In the past' } });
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
  // A returning guest: the ID and address from last time are filled in, only for the same name on the same number.
  if (!x.idNumber && s.guestPhone) {
    const old = await first<{ id_type: string | null; id_number: string; address: string | null; nationality: string }>(db, 'SELECT id_type, id_number, address, nationality FROM stays WHERE org_id = ? AND guest_phone = ? AND lower(guest_name) = lower(?) AND id_number IS NOT NULL ORDER BY check_in DESC LIMIT 1', orgId, s.guestPhone, s.guestName);
    if (old) Object.assign(x, { idNumber: old.id_number, idType: x.idType ?? old.id_type ?? undefined, address: x.address ?? old.address ?? undefined, nationality: 'nationality' in (raw as object) ? x.nationality : old.nationality });
  }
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
  const warnings = room.max_adults && x.adults > room.max_adults + x.extraBeds ? [`This room is meant for ${room.max_adults} adults. Add an extra bed?`] : [];
  return c.json({ id, ratePaise: rate, gstPercent, warnings }, 201);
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
  if (u.accountId && !(await first(c.env.DB, 'SELECT 1 AS x FROM accounts WHERE id = ? AND org_id = ?', u.accountId, c.get('orgId')))) throw notFound('Company / agent');
  // An issued invoice cannot change; only the police register details can still be completed.
  if (['mealPlan', 'adults', 'extraBeds'].some((k) => k in raw)) {
    const st = await first<{ status: string }>(c.env.DB, 'SELECT status FROM stays WHERE id = ? AND org_id = ?', c.req.param('id'), c.get('orgId'));
    if (st?.status === 'out') throw new ApiError(409, 'closed', 'The bill is closed. The meal plan and beds cannot change now.');
  }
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

/**
 * Extend, shorten, or move a stay to another room. Nights already slept stay on the old room; only the nights
 * from today on move. The agreed rate stays unless a new one is given.
 */
rooms.post('/stays/:id/change', async (c) => {
  const b = parse(StayChangeInput, await c.req.json());
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const s = await first<{ id: string; room_id: string; status: string; check_in: string; check_out: string; rate_paise: number; guest_name: string; number: string }>(db, 'SELECT s.id, s.room_id, s.status, s.check_in, s.check_out, s.rate_paise, s.guest_name, r.number FROM stays s JOIN rooms r ON r.id = s.room_id WHERE s.id = ? AND s.org_id = ?', c.req.param('id'), orgId);
  if (!s) throw notFound('Stay');
  if (s.status !== 'reserved' && s.status !== 'in') throw new ApiError(409, 'closed', 'This stay is over. It cannot be changed.');
  const today = todayIST();
  const inHouse = s.status === 'in';
  const checkIn = b.checkIn ?? s.check_in;
  const checkOut = b.checkOut ?? s.check_out;
  if (inHouse && checkIn !== s.check_in) throw new ApiError(400, 'invalid', 'The guest has already checked in, so the arrival date cannot change.', { fields: { checkIn: 'Already checked in' } });
  if (daysBetween(checkIn, checkOut) < 1) throw new ApiError(400, 'invalid', 'Check-out must be after check-in.', { fields: { checkOut: 'Must be after check-in' } });
  if (daysBetween(checkIn, checkOut) > 60) throw new ApiError(400, 'invalid', 'A stay can be at most 60 nights.', { fields: { checkOut: 'At most 60 nights' } });
  if (checkOut < today) throw new ApiError(400, 'invalid', 'That date has already passed.', { fields: { checkOut: 'In the past' } });
  if (b.checkIn && b.checkIn < today && b.checkIn !== s.check_in) throw new ApiError(400, 'invalid', 'That date has already passed.', { fields: { checkIn: 'In the past' } });
  const roomId = b.roomId ?? s.room_id;
  const moving = roomId !== s.room_id;
  const room = await first<{ number: string; hk_status: string }>(db, 'SELECT number, hk_status FROM rooms WHERE id = ? AND org_id = ? AND active = 1', roomId, orgId);
  if (!room) throw notFound('Room');
  if (moving && room.hk_status === 'out_of_order' && (inHouse || checkIn <= today)) throw new ApiError(409, 'out_of_order', `Room ${room.number} is out of order. Pick another room.`);
  if (moving && inHouse) await mustBeEmpty(db, roomId, room.number);
  const from = inHouse ? (today > checkIn ? today : checkIn) : checkIn;
  const org = b.ratePaise === undefined ? null : await first<{ room_gst_low_pct: number; room_gst_high_pct: number; room_gst_threshold_paise: number }>(db, 'SELECT room_gst_low_pct, room_gst_high_pct, room_gst_threshold_paise FROM orgs WHERE id = ?', orgId);
  const gst = org ? roomGstPercent(b.ratePaise!, { lowPct: org.room_gst_low_pct, highPct: org.room_gst_high_pct, thresholdPaise: org.room_gst_threshold_paise }) : undefined;
  const sc = setClause({ room_id: roomId, check_in: checkIn, check_out: checkOut, rate_paise: b.ratePaise, gst_percent: gst })!;
  const did = [moving ? `moved from room ${s.number} to ${room.number}` : '', checkIn !== s.check_in ? `arrival ${checkIn}` : '', checkOut !== s.check_out ? `check-out ${checkOut}` : '', b.ratePaise !== undefined && b.ratePaise !== s.rate_paise ? `rate ₹${b.ratePaise / 100}` : ''].filter(Boolean).join(', ');
  try {
    await db.batch([
      db.prepare(inHouse ? 'DELETE FROM room_nights WHERE stay_id = ? AND night >= ?' : 'DELETE FROM room_nights WHERE stay_id = ? AND ? IS NOT NULL').bind(s.id, from),
      // An overstay's missed nights are filled in on the room the guest was in.
      ...(inHouse ? nights(s.check_in, from).map((n) => db.prepare('INSERT OR IGNORE INTO room_nights (room_id, night, org_id, stay_id) VALUES (?, ?, ?, ?)').bind(s.room_id, n, orgId, s.id)) : []),
      ...nights(from, checkOut).map((n) => db.prepare('INSERT INTO room_nights (room_id, night, org_id, stay_id) VALUES (?, ?, ?, ?)').bind(roomId, n, orgId, s.id)),
      db.prepare(`UPDATE stays SET ${sc.sql} WHERE id = ?`).bind(...sc.args, s.id),
      ...(moving && inHouse ? [db.prepare("UPDATE rooms SET hk_status = 'dirty', hk_updated_at = ? WHERE id = ? AND hk_status != 'out_of_order'").bind(nowIso(), s.room_id)] : []),
      audit(db, { orgId, uid: c.get('caller').uid, action: 'stay_change', entity: 'stay', entityId: s.id, summary: `${s.guest_name}: ${did || 'no change'}` }),
    ]);
  } catch (e) {
    if (!/UNIQUE|PRIMARY KEY|constraint/i.test(String(e))) throw e;
    const clash = await first<{ guest_name: string; check_in: string; check_out: string }>(db, 'SELECT s.guest_name, s.check_in, s.check_out FROM room_nights n JOIN stays s ON s.id = n.stay_id WHERE n.room_id = ? AND n.night >= ? AND n.night < ? AND n.stay_id != ? LIMIT 1', roomId, from, checkOut, s.id);
    throw new ApiError(409, 'room_taken', `Room ${room.number} is booked for ${clash?.guest_name ?? 'another guest'} from ${clash?.check_in ?? 'one of these nights'}. Pick another room or date.`, { conflict: clash });
  }
  const row = await first<Record<string, unknown>>(db, `${STAY_SELECT} WHERE s.id = ?`, s.id);
  return c.json({ stay: stayOut(row!) });
});

/** Nobody can be given a room while another guest is still inside it. */
async function mustBeEmpty(db: D1Database, roomId: string, number: string) {
  const here = await first<{ guest_name: string }>(db, "SELECT guest_name FROM stays WHERE room_id = ? AND status = 'in' LIMIT 1", roomId);
  if (here) throw new ApiError(409, 'room_occupied', `${here.guest_name} is still in room ${number}. Check them out or move them first.`);
}

/** Check in, check out (frees future nights when leaving early) or cancel (frees all nights). */
/** `home` is for Airbnb homes only: their own check-out time, and whether a booking site already took the money for the whole stay. */
export const stayAction = async (c: Context<AppEnv>, id: string, action: 'in' | 'out' | 'cancelled', home?: { outTime: string; sitePaid: boolean }) => {
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const body: unknown = await c.req.json().catch(() => ({}));
  const s = await first<{ id: string; status: string; check_in: string; check_out: string; room_id: string; guest_name: string; id_number: string | null; number: string; hk_status: string; rate_paise: number }>(db, 'SELECT s.id, s.status, s.check_in, s.check_out, s.room_id, s.guest_name, s.id_number, r.number, r.hk_status, s.rate_paise FROM stays s JOIN rooms r ON r.id = s.room_id WHERE s.id = ? AND s.org_id = ?', id, orgId);
  if (!s) throw notFound('Stay');
  const allowed: Record<string, string[]> = { in: ['reserved'], out: ['in'], cancelled: ['reserved'] };
  if (!allowed[action]!.includes(s.status)) throw new ApiError(409, 'bad_state', `Cannot ${action === 'cancelled' ? 'cancel' : `check ${action}`} a stay that is ${s.status === 'in' ? 'checked in' : s.status === 'out' ? 'checked out' : s.status}.`);
  const today = todayIST();
  const at = nowIso();
  const uid = c.get('caller').uid;
  const stop = (code: string, message: string, more?: object) => warnUnless(body, code, message, more);
  const paid = (await first<{ v: number }>(db, 'SELECT COALESCE(SUM(amount_paise), 0) AS v FROM folio_payments WHERE stay_id = ?', s.id))?.v ?? 0;

  if (action === 'in') {
    if (today < s.check_in) throw new ApiError(409, 'early', `This booking starts on ${s.check_in}. Change the arrival date to today first.`);
    if (today >= s.check_out) throw new ApiError(409, 'dates_passed', `This booking ended on ${s.check_out}. Change its dates first.`);
    if (s.hk_status === 'out_of_order') throw new ApiError(409, 'out_of_order', `Room ${s.number} is out of order. Move the guest to another room.`);
    await mustBeEmpty(db, s.room_id, s.number);
    if (s.hk_status === 'dirty' || s.hk_status === 'cleaning') stop('room_dirty', `Room ${s.number} is ${s.hk_status === 'dirty' ? 'not cleaned yet' : 'being cleaned'}.`);
    if (!s.id_number) stop('id_missing', `No ID is written down for ${s.guest_name}. The police register needs one for every guest.`);
    const r = await db.prepare("UPDATE stays SET status = 'in', checked_in_at = ? WHERE id = ? AND status = 'reserved'").bind(at, s.id).run();
    if (!r.meta.changes) throw new ApiError(409, 'bad_state', 'This guest was just checked in.');
  } else if (action === 'cancelled') {
    if (paid > 0) stop('has_advance', `₹${paid / 100} was taken in advance. Give it back on the bill first, or keep it and cancel.`, { paidPaise: paid });
    await db.batch([
      db.prepare("UPDATE stays SET status = 'cancelled' WHERE id = ? AND status = 'reserved'").bind(s.id),
      db.prepare('DELETE FROM room_nights WHERE stay_id = ?').bind(s.id),
    ]);
  } else {
    if (today > s.check_out) stop('overstay', `${s.guest_name} was due out on ${s.check_out}. Extend the stay to today to charge the extra nights, or check out without them.`, { nights: daysBetween(s.check_out, today) });
    // Leaving well after check-out time: the desk may want to add a late charge first.
    const late = today === s.check_out ? await first<{ t: string; charged: number }>(db, "SELECT check_out_time AS t, (SELECT COUNT(*) FROM folio_charges WHERE stay_id = ? AND voided_reason IS NULL AND lower(description) LIKE '%late%') AS charged FROM orgs WHERE id = ?", s.id, orgId) : null;
    if (late && home) late.t = home.outTime;
    const clock = new Date(Date.now() + 330 * 60_000).toISOString().slice(11, 16);
    if (late && !late.charged && late.t < '22:00' && clock > `${String(Number(late.t.slice(0, 2)) + 1).padStart(2, '0')}${late.t.slice(2)}`) stop('late_checkout', `It is ${clock}, and check-out was at ${late.t}. To charge for it, go back and add a late check-out charge.`);
    // At least one night is always billed, and that night stays taken.
    const until = today < s.check_out ? (today > s.check_in ? today : addDays(s.check_in, 1)) : s.check_out;
    // A booking site does not pay less because the guest left early, so the same money is spread over fewer nights.
    const nights = daysBetween(s.check_in, until);
    const rate = home?.sitePaid ? Math.round((s.rate_paise * daysBetween(s.check_in, s.check_out)) / nights) : s.rate_paise;
    const bill = await folio(db, orgId, s.id, until, rate);
    const due = home?.sitePaid && Math.abs(bill.totals.balancePaise) <= nights ? 0 : bill.totals.balancePaise;
    if (due > 0) stop('balance_due', `₹${due / 100} is still to be paid.`, { balancePaise: due });
    if (due < 0) stop('refund_due', `The guest paid ₹${-due / 100} too much. Give it back first.`, { balancePaise: due });
    // One GST invoice number per stay, in sequence. Both steps check the guest is still in, so two taps use one number.
    const prefix = invoiceNumber(0, today).slice(0, -4);
    const r = await db.batch([
      db.prepare("UPDATE orgs SET invoice_seq = invoice_seq + 1 WHERE id = ? AND EXISTS (SELECT 1 FROM stays WHERE id = ? AND status = 'in' AND invoice_no IS NULL)").bind(orgId, s.id),
      db.prepare("UPDATE stays SET status = 'out', checked_out_at = ?, check_out = ?, rate_paise = ?, left_owing_paise = ?, bill_json = ?, invoice_no = COALESCE(invoice_no, ? || (SELECT printf('%04d', invoice_seq) FROM orgs WHERE id = ?)) WHERE id = ? AND status = 'in'").bind(at, until, rate, Math.max(0, due), JSON.stringify(bill.lines), prefix, orgId, s.id),
      db.prepare('DELETE FROM room_nights WHERE stay_id = ? AND night >= ?').bind(s.id, until),
      db.prepare("UPDATE rooms SET hk_status = 'dirty', hk_updated_at = ? WHERE id = ? AND hk_status != 'out_of_order'").bind(at, s.room_id),
    ]);
    if (!r[1]!.meta.changes) throw new ApiError(409, 'bad_state', 'This guest was just checked out.');
    await audit(db, { orgId, uid, action: 'stay_out', entity: 'stay', entityId: s.id, summary: `${s.guest_name} checked out of room ${s.number}${due > 0 ? ` with ₹${due / 100} unpaid` : ''}` }).run();
  }
  if (action !== 'out') await audit(db, { orgId, uid, action: `stay_${action}`, entity: 'stay', entityId: s.id, summary: action === 'in' ? `${s.guest_name} checked in to room ${s.number}` : `Cancelled the room for ${s.guest_name} (${s.check_in})` }).run();
  const row = await first<Record<string, unknown>>(db, `${STAY_SELECT} WHERE s.id = ?`, s.id);
  return c.json({ stay: stayOut(row!) });
};
rooms.post('/stays/:id/:action{in|out|cancelled}', (c) => stayAction(c, c.req.param('id'), c.req.param('action') as 'in' | 'out' | 'cancelled'));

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
