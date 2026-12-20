import { Hono } from 'hono';
import {
  BookingInput, BookingUpdate, GuestInput, MilestoneInput, PaymentInput, balance, can, computeQuote, defaultMilestones,
  holdExpiry, slotParts, todayIST, upiLink, type Addon,
} from '@atithi/shared';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { all, audit, first, jsonArr, newId, nowIso, releaseExpiredHolds } from '../lib/db';
import { ApiError, notFound, parse, parsePatch } from '../lib/errors';
import { requireOrg, requirePerm } from '../middleware/auth';

export const bookings = new Hono<AppEnv>();
bookings.use('*', requireOrg, requirePerm('events.view'));

const MONEY_FIELDS = ['platePaise', 'rentPaise', 'addons', 'quote', 'paidPaise', 'duePaise'] as const;

function bookingRow(r: Record<string, unknown>) {
  const addons = jsonArr<Addon>(r.addons_json);
  const quote = computeQuote({ guests: Number(r.guests), platePaise: Number(r.plate_paise), rentPaise: Number(r.rent_paise ?? 0), addons, gstPercent: Number(r.gst_percent) });
  return {
    id: String(r.id), leadId: (r.lead_id as string) ?? undefined, spaceId: String(r.space_id), spaceName: (r.space_name as string) ?? undefined,
    date: String(r.date), slot: String(r.slot), status: String(r.status), holdExpiresAt: (r.hold_expires_at as string) ?? undefined,
    title: String(r.title), clientName: String(r.client_name), clientPhone: String(r.client_phone), eventType: String(r.event_type),
    guests: Number(r.guests), actualGuests: (r.actual_guests as number) ?? undefined, platePaise: Number(r.plate_paise), rentPaise: Number(r.rent_paise ?? 0),
    packageId: (r.package_id as string) ?? undefined, addons, gstPercent: Number(r.gst_percent), startTime: (r.start_time as string) ?? undefined,
    endTime: (r.end_time as string) ?? undefined, notes: String(r.notes ?? ''), beoNotes: String(r.beo_notes ?? ''), quote,
    paidPaise: Number(r.paid_paise ?? 0), duePaise: Math.max(0, quote.total - Number(r.paid_paise ?? 0)), createdAt: String(r.created_at),
  };
}
type BookingOut = ReturnType<typeof bookingRow>;

/** Kitchen/staff roles see events but never money. */
function redact(b: BookingOut, showMoney: boolean): Partial<BookingOut> {
  if (showMoney) return b;
  const copy: Partial<BookingOut> = { ...b };
  for (const k of MONEY_FIELDS) delete copy[k];
  return copy;
}

const SELECT = `SELECT b.*, s.name AS space_name, (SELECT COALESCE(SUM(amount_paise), 0) FROM payments p WHERE p.booking_id = b.id) AS paid_paise
  FROM bookings b LEFT JOIN spaces s ON s.id = b.space_id`;

async function load(db: D1Database, orgId: string, id: string) {
  const r = await first<Record<string, unknown>>(db, `${SELECT} WHERE b.id = ? AND b.org_id = ?`, id, orgId);
  if (!r) throw notFound('Booking');
  return bookingRow(r);
}

/** Calendar: bookings in [from, to], excluding cancelled unless asked. */
bookings.get('/', async (c) => {
  const from = c.req.query('from') ?? todayIST();
  const to = c.req.query('to') ?? from;
  const withCancelled = c.req.query('cancelled') === '1';
  await releaseExpiredHolds(c.env.DB);
  const rows = await all<Record<string, unknown>>(c.env.DB, `${SELECT} WHERE b.org_id = ? AND b.date BETWEEN ? AND ?${withCancelled ? '' : " AND b.status != 'cancelled'"} ORDER BY b.date, b.slot LIMIT 1000`, c.get('orgId'), from, to);
  const money = can(c.get('role'), 'money.view');
  return c.json({ bookings: rows.map((r) => redact(bookingRow(r), money)) });
});

bookings.get('/:id', async (c) => {
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const b = await load(db, orgId, c.req.param('id'));
  const money = can(c.get('role'), 'money.view');
  const [milestones, payments, guests, org, pkg] = await Promise.all([
    money ? all(db, 'SELECT id, seq, label, due_paise AS duePaise, due_date AS dueDate FROM milestones WHERE booking_id = ? ORDER BY seq', b.id) : Promise.resolve([]),
    money ? all(db, 'SELECT id, milestone_id AS milestoneId, amount_paise AS amountPaise, method, reference, paid_on AS paidOn FROM payments WHERE booking_id = ? ORDER BY paid_on, created_at', b.id) : Promise.resolve([]),
    all<{ diet: string; party: number; checked: number; rsvp: string }>(db, 'SELECT diet, SUM(party_size) AS party, SUM(CASE WHEN checked_in_at IS NOT NULL THEN party_size ELSE 0 END) AS checked, rsvp FROM event_guests WHERE booking_id = ? GROUP BY diet, rsvp', b.id),
    first<{ name: string; upi_id: string | null }>(db, 'SELECT name, upi_id FROM orgs WHERE id = ?', orgId),
    b.packageId ? first<{ name: string; kind: string }>(db, 'SELECT name, kind FROM packages WHERE id = ? AND org_id = ?', b.packageId, orgId) : Promise.resolve(null),
  ]);
  // Paid per milestone (payments without a milestone fill the earliest unpaid ones).
  let pool = (payments as { milestoneId?: string; amountPaise: number }[]).filter((p) => !p.milestoneId).reduce((s, p) => s + p.amountPaise, 0);
  const ms = (milestones as { id: string; label: string; duePaise: number; dueDate?: string }[]).map((m) => {
    let paid = (payments as { milestoneId?: string; amountPaise: number }[]).filter((p) => p.milestoneId === m.id).reduce((s, p) => s + p.amountPaise, 0);
    const take = Math.min(pool, Math.max(0, m.duePaise - paid));
    pool -= take;
    paid += take;
    const left = Math.max(0, m.duePaise - paid);
    return {
      ...m,
      paidPaise: paid,
      upi: org?.upi_id && left > 0 ? upiLink({ upiId: org.upi_id, payeeName: org.name, amountPaise: left, note: `${m.label} - ${b.title}`, ref: b.id }) : undefined,
    };
  });
  const guestSummary = { byDiet: {} as Record<string, number>, confirmed: 0, checkedIn: 0, total: 0 };
  for (const g of guests) {
    guestSummary.total += Number(g.party);
    guestSummary.checkedIn += Number(g.checked);
    if (g.rsvp === 'yes') guestSummary.confirmed += Number(g.party);
    guestSummary.byDiet[g.diet] = (guestSummary.byDiet[g.diet] ?? 0) + Number(g.party);
  }
  return c.json({ booking: redact(b, money), milestones: ms, payments, guestSummary, package: pkg, balance: money ? balance(b.quote.total, payments as { amountPaise: number }[]) : undefined });
});

/**
 * Creates a hold or a confirmed booking. The booking row and its half-day slot rows go in ONE batch:
 * if any slot is already taken, the PRIMARY KEY on booking_slots fails the whole batch → 409.
 */
bookings.post('/', requirePerm('crm.manage'), async (c) => {
  const b = parse(BookingInput.extend({ milestones: z.array(MilestoneInput).max(10).optional() }), await c.req.json());
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const space = await first<{ rent_paise: number; capacity_max: number }>(db, 'SELECT rent_paise, capacity_max FROM spaces WHERE id = ? AND org_id = ? AND active = 1', b.spaceId, orgId);
  if (!space) throw notFound('Space');
  if (b.packageId && !(await first(db, 'SELECT 1 AS x FROM packages WHERE id = ? AND org_id = ?', b.packageId, orgId))) throw notFound('Menu package');
  const org = await first<{ hold_hours: number }>(db, 'SELECT hold_hours FROM orgs WHERE id = ?', orgId);
  await releaseExpiredHolds(db, { spaceId: b.spaceId, date: b.date });

  const id = newId('bk');
  const at = nowIso();
  const holdUntil = b.status === 'hold' ? holdExpiry(org?.hold_hours ?? 72) : null;
  const quote = computeQuote({ guests: b.guests, platePaise: b.platePaise, rentPaise: space.rent_paise, addons: b.addons, gstPercent: b.gstPercent });
  const ms = b.milestones ?? defaultMilestones(quote.total, b.date, todayIST());
  const stmts = [
    db.prepare(
      'INSERT INTO bookings (id, org_id, lead_id, space_id, date, slot, status, hold_expires_at, title, client_name, client_phone, event_type, guests, plate_paise, rent_paise, package_id, addons_json, gst_percent, start_time, end_time, notes, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(id, orgId, b.leadId ?? null, b.spaceId, b.date, b.slot, b.status, holdUntil, b.title, b.clientName, b.clientPhone, b.eventType, b.guests, b.platePaise, space.rent_paise, b.packageId ?? null, JSON.stringify(b.addons), b.gstPercent, b.startTime ?? null, b.endTime ?? null, b.notes, c.get('caller').uid, at),
    ...slotParts(b.slot).map((part) => db.prepare('INSERT INTO booking_slots (space_id, date, part, org_id, booking_id) VALUES (?, ?, ?, ?, ?)').bind(b.spaceId, b.date, part, orgId, id)),
    ...ms.map((m, i) => db.prepare('INSERT INTO milestones (id, org_id, booking_id, seq, label, due_paise, due_date) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(newId('ms'), orgId, id, i, m.label, m.duePaise, m.dueDate ?? null)),
    audit(db, { orgId, uid: c.get('caller').uid, action: b.status, entity: 'booking', entityId: id }),
  ];
  if (b.leadId) stmts.push(db.prepare("UPDATE leads SET stage = ?, updated_at = ? WHERE id = ? AND org_id = ? AND stage NOT IN ('won', 'lost')").bind(b.status === 'confirmed' ? 'won' : 'hold', at, b.leadId, orgId));
  try {
    await db.batch(stmts);
  } catch (e) {
    if (/UNIQUE|PRIMARY KEY|constraint/i.test(String(e))) {
      const clash = await first<{ id: string; title: string; status: string }>(db, `SELECT b.id, b.title, b.status FROM booking_slots s JOIN bookings b ON b.id = s.booking_id WHERE s.space_id = ? AND s.date = ? AND s.part IN (${slotParts(b.slot).map(() => '?').join(',')}) LIMIT 1`, b.spaceId, b.date, ...slotParts(b.slot));
      throw new ApiError(409, 'slot_taken', 'This slot is already booked.', { conflict: clash });
    }
    throw e;
  }
  return c.json({ id, holdExpiresAt: holdUntil ?? undefined, total: quote.total }, 201);
});

bookings.patch('/:id', requirePerm('crm.manage'), async (c) => {
  const u = parsePatch(BookingUpdate, await c.req.json());
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const cur = await load(db, orgId, c.req.param('id'));
  if (cur.status === 'cancelled' && u.status && u.status !== 'cancelled') throw new ApiError(409, 'cancelled', 'A cancelled booking cannot be reopened. Make a new booking.');
  if (cur.status === 'hold' && cur.holdExpiresAt && Date.parse(cur.holdExpiresAt) <= Date.now() && u.status === 'confirmed') throw new ApiError(409, 'hold_expired', 'This hold has expired. Make a new booking.');
  const cols: Record<string, unknown> = {
    status: u.status, guests: u.guests, actual_guests: u.actualGuests, plate_paise: u.platePaise, package_id: u.packageId,
    addons_json: u.addons ? JSON.stringify(u.addons) : undefined, start_time: u.startTime, end_time: u.endTime, notes: u.notes, beo_notes: u.beoNotes,
  };
  if (u.status === 'confirmed') cols.hold_expires_at = null;
  const set = Object.entries(cols).filter(([, v]) => v !== undefined);
  const stmts = [db.prepare(`UPDATE bookings SET ${set.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ? AND org_id = ?`).bind(...set.map(([, v]) => v), cur.id, orgId)];
  if (u.status === 'cancelled') stmts.push(db.prepare('DELETE FROM booking_slots WHERE booking_id = ?').bind(cur.id));
  if (u.status === 'confirmed' && cur.leadId) stmts.push(db.prepare("UPDATE leads SET stage = 'won', updated_at = ? WHERE id = ? AND org_id = ?").bind(nowIso(), cur.leadId, orgId));
  if (u.status) stmts.push(audit(db, { orgId, uid: c.get('caller').uid, action: u.status, entity: 'booking', entityId: cur.id }));
  if (set.length) await db.batch(stmts);
  return c.json({ ok: true });
});

// ── Payments ──────────────────────────────────────────────────────────────
bookings.post('/:id/payments', requirePerm('crm.manage'), requirePerm('money.view'), async (c) => {
  const p = parse(PaymentInput, await c.req.json());
  const b = await load(c.env.DB, c.get('orgId'), c.req.param('id'));
  if (b.status === 'cancelled') throw new ApiError(409, 'cancelled', 'This booking is cancelled.');
  const id = newId('pay');
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO payments (id, org_id, booking_id, milestone_id, amount_paise, method, reference, paid_on, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, c.get('orgId'), b.id, p.milestoneId ?? null, p.amountPaise, p.method, p.reference, p.paidOn, c.get('caller').uid, nowIso()),
    audit(c.env.DB, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'payment', entity: 'booking', entityId: b.id }),
  ]);
  return c.json({ id }, 201);
});

// ── Event guest list ──────────────────────────────────────────────────────
const guestRow = (g: Record<string, unknown>) => ({
  id: g.id, name: g.name, phone: g.phone ?? '', side: g.side, diet: g.diet, partySize: g.party_size, table: g.table_no,
  vip: g.vip === 1, rsvp: g.rsvp, checkedInAt: g.checked_in_at ?? undefined,
});

bookings.get('/:id/guests', requirePerm('guests.manage'), async (c) => {
  await load(c.env.DB, c.get('orgId'), c.req.param('id'));
  const rows = await all<Record<string, unknown>>(c.env.DB, 'SELECT * FROM event_guests WHERE booking_id = ? AND org_id = ? ORDER BY vip DESC, name', c.req.param('id'), c.get('orgId'));
  return c.json({ guests: rows.map(guestRow) });
});

bookings.post('/:id/guests', requirePerm('guests.manage'), async (c) => {
  const list = parse(z.object({ guests: z.array(GuestInput).min(1).max(500) }), await c.req.json());
  const b = await load(c.env.DB, c.get('orgId'), c.req.param('id'));
  const stmts = list.guests.map((g) =>
    c.env.DB.prepare('INSERT INTO event_guests (id, org_id, booking_id, name, phone, side, diet, party_size, table_no, vip, rsvp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(newId('gs'), c.get('orgId'), b.id, g.name, g.phone || null, g.side, g.diet, g.partySize, g.table, g.vip ? 1 : 0, g.rsvp),
  );
  await c.env.DB.batch(stmts);
  return c.json({ added: stmts.length }, 201);
});

bookings.patch('/:id/guests/:gid', requirePerm('guests.manage'), async (c) => {
  const u = parsePatch(GuestInput.partial().extend({ checkedIn: z.boolean().optional() }), await c.req.json());
  const cols: Record<string, unknown> = {
    name: u.name, phone: u.phone, side: u.side, diet: u.diet, party_size: u.partySize, table_no: u.table, rsvp: u.rsvp,
    vip: u.vip === undefined ? undefined : u.vip ? 1 : 0,
    checked_in_at: u.checkedIn === undefined ? undefined : u.checkedIn ? nowIso() : null,
  };
  const set = Object.entries(cols).filter(([, v]) => v !== undefined);
  if (!set.length) return c.json({ ok: true });
  const r = await c.env.DB.prepare(`UPDATE event_guests SET ${set.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ? AND booking_id = ? AND org_id = ?`).bind(...set.map(([, v]) => v), c.req.param('gid'), c.req.param('id'), c.get('orgId')).run();
  if (!r.meta.changes) throw notFound('Guest');
  return c.json({ ok: true });
});

bookings.delete('/:id/guests/:gid', requirePerm('guests.manage'), async (c) => {
  await c.env.DB.prepare('DELETE FROM event_guests WHERE id = ? AND booking_id = ? AND org_id = ?').bind(c.req.param('gid'), c.req.param('id'), c.get('orgId')).run();
  return c.json({ ok: true });
});
