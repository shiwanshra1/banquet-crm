import { Hono } from 'hono';
import { RoomInput, StayInput, addDays, can, daysBetween, gstBreakup, todayIST } from '@atithi/shared';
import type { AppEnv } from '../env';
import { all, audit, first, newId, nowIso } from '../lib/db';
import { ApiError, notFound, parse } from '../lib/errors';
import { requireOrg, requirePerm } from '../middleware/auth';

export const rooms = new Hono<AppEnv>();
rooms.use('*', requireOrg, requirePerm('rooms.manage'));

const nights = (checkIn: string, checkOut: string) => Array.from({ length: daysBetween(checkIn, checkOut) }, (_, i) => addDays(checkIn, i));

function stayOut(s: Record<string, unknown>) {
  const n = daysBetween(String(s.check_in), String(s.check_out));
  const taxable = n * Number(s.rate_paise);
  const gst = gstBreakup(taxable, Number(s.gst_percent));
  return {
    id: s.id, roomId: s.room_id, roomNumber: s.room_number, bookingId: s.booking_id ?? undefined, bookingTitle: s.booking_title ?? undefined,
    guestName: s.guest_name, guestPhone: s.guest_phone ?? '', checkIn: s.check_in, checkOut: s.check_out, nights: n,
    ratePaise: s.rate_paise, gstPercent: s.gst_percent, status: s.status, totalPaise: taxable + gst.total, gst,
  };
}

const STAY_SELECT = `SELECT s.*, r.number AS room_number, b.title AS booking_title FROM stays s JOIN rooms r ON r.id = s.room_id LEFT JOIN bookings b ON b.id = s.booking_id`;

// ── Rooms ─────────────────────────────────────────────────────────────────
rooms.get('/', async (c) => {
  const rows = await all<Record<string, unknown>>(c.env.DB, 'SELECT * FROM rooms WHERE org_id = ? AND active = 1 ORDER BY floor, number', c.get('orgId'));
  return c.json({ rooms: rows.map((r) => ({ id: r.id, number: r.number, type: r.type, ratePaise: r.rate_paise, floor: r.floor })) });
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
  const s = parse(StayInput, await c.req.json());
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const room = await first<{ rate_paise: number }>(db, 'SELECT rate_paise FROM rooms WHERE id = ? AND org_id = ? AND active = 1', s.roomId, orgId);
  if (!room) throw notFound('Room');
  if (daysBetween(s.checkIn, s.checkOut) > 60) throw new ApiError(400, 'invalid', 'A stay can be at most 60 nights.', { fields: { checkOut: 'At most 60 nights' } });
  if (s.bookingId && !(await first(db, 'SELECT 1 AS x FROM bookings WHERE id = ? AND org_id = ?', s.bookingId, orgId))) throw notFound('Booking');
  const id = newId('sy');
  try {
    await db.batch([
      db.prepare('INSERT INTO stays (id, org_id, room_id, booking_id, guest_name, guest_phone, check_in, check_out, rate_paise, gst_percent, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, orgId, s.roomId, s.bookingId ?? null, s.guestName, s.guestPhone || null, s.checkIn, s.checkOut, s.ratePaise ?? room.rate_paise, s.gstPercent, c.get('caller').uid, nowIso()),
      ...nights(s.checkIn, s.checkOut).map((n) => db.prepare('INSERT INTO room_nights (room_id, night, org_id, stay_id) VALUES (?, ?, ?, ?)').bind(s.roomId, n, orgId, id)),
      audit(db, { orgId, uid: c.get('caller').uid, action: 'reserved', entity: 'stay', entityId: id }),
    ]);
  } catch (e) {
    if (/UNIQUE|PRIMARY KEY|constraint/i.test(String(e))) {
      const clash = await first<{ guest_name: string; check_in: string; check_out: string }>(db, `SELECT s.guest_name, s.check_in, s.check_out FROM room_nights n JOIN stays s ON s.id = n.stay_id WHERE n.room_id = ? AND n.night >= ? AND n.night < ? LIMIT 1`, s.roomId, s.checkIn, s.checkOut);
      throw new ApiError(409, 'room_taken', 'This room is already booked for some of these nights.', { conflict: clash });
    }
    throw e;
  }
  return c.json({ id }, 201);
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
  const stmts = [db.prepare('UPDATE stays SET status = ? WHERE id = ?').bind(action, s.id)];
  if (action === 'cancelled') stmts.push(db.prepare('DELETE FROM room_nights WHERE stay_id = ?').bind(s.id));
  if (action === 'out' && today < s.check_out) {
    stmts.push(db.prepare('DELETE FROM room_nights WHERE stay_id = ? AND night >= ?').bind(s.id, today));
    stmts.push(db.prepare('UPDATE stays SET check_out = ? WHERE id = ?').bind(today > s.check_in ? today : addDays(s.check_in, 1), s.id));
  }
  stmts.push(audit(db, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: `stay_${action}`, entity: 'stay', entityId: s.id }));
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
  const money = can(c.get('role'), 'money.view');
  return c.json({
    phone, name, leads, bookings,
    cafe: { visits: orders.length, lastVisit: orders[0]?.closed_at, ...(money ? { spentPaise: orders.reduce((s, o) => s + o.total, 0) } : {}) },
    stays: (stays as Record<string, unknown>[]).map(stayOut),
  });
});
