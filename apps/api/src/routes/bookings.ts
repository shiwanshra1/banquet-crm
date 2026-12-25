import { Hono } from 'hono';
import {
  BookingInput, BookingMoveInput, BookingUpdate, GuestInput, MilestoneInput, PaymentInput, balance, computeQuote, defaultMilestones,
  holdExpiry, slotParts, todayIST, upiLink, type Addon,
} from '@atithi/shared';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { all, audit, first, jsonArr, newId, nowIso, releaseExpiredHolds } from '../lib/db';
import { ApiError, notFound, parse, parsePatch, warnUnless } from '../lib/errors';
import { requireOrg, requirePerm, has } from '../middleware/auth';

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
    paidPaise: Number(r.paid_paise ?? 0), duePaise: Math.max(0, quote.total - Number(r.paid_paise ?? 0)), createdAt: String(r.created_at), cancelReason: (r.cancel_reason as string) ?? undefined,
  };
}
type BookingOut = ReturnType<typeof bookingRow>;

/** Kitchen/staff roles see events but never money. */
function redact(b: BookingOut, showMoney: boolean, showPhone: boolean): Partial<BookingOut> {
  if (showMoney && showPhone) return b;
  if (showMoney) return { ...b, clientPhone: undefined };
  const copy: Partial<BookingOut> = { ...b };
  for (const k of MONEY_FIELDS) delete copy[k];
  // The kitchen needs the event, not the client's number.
  if (!showPhone) delete copy.clientPhone;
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
  if (![from, to].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))) throw new ApiError(400, 'invalid', 'Dates must be YYYY-MM-DD.');
  const withCancelled = c.req.query('cancelled') === '1';
  await releaseExpiredHolds(c.env.DB);
  const rows = await all<Record<string, unknown>>(c.env.DB, `${SELECT} WHERE b.org_id = ? AND b.date BETWEEN ? AND ?${withCancelled ? '' : " AND b.status != 'cancelled'"} ORDER BY b.date, b.slot LIMIT 1000`, c.get('orgId'), from, to);
  const money = has(c, 'money.view');
  const phone = has(c, 'crm.manage') || has(c, 'guests.manage');
  return c.json({ bookings: rows.map((r) => redact(bookingRow(r), money, phone)) });
});

bookings.get('/:id', async (c) => {
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const b = await load(db, orgId, c.req.param('id'));
  const money = has(c, 'money.view');
  const [milestones, payments, guests, org, pkg] = await Promise.all([
    money ? all(db, 'SELECT id, seq, label, due_paise AS duePaise, due_date AS dueDate FROM milestones WHERE booking_id = ? ORDER BY seq', b.id) : Promise.resolve([]),
    money ? all(db, 'SELECT id, milestone_id AS milestoneId, amount_paise AS amountPaise, method, reference, paid_on AS paidOn FROM payments WHERE booking_id = ? ORDER BY paid_on, created_at', b.id) : Promise.resolve([]),
    all<{ diet: string; party: number; checked: number; rsvp: string }>(db, 'SELECT diet, SUM(party_size) AS party, SUM(CASE WHEN checked_in_at IS NOT NULL THEN party_size ELSE 0 END) AS checked, rsvp FROM event_guests WHERE booking_id = ? GROUP BY diet, rsvp', b.id),
    first<{ name: string; upi_id: string | null }>(db, 'SELECT name, upi_id FROM orgs WHERE id = ?', orgId),
    b.packageId ? first<{ name: string; kind: string }>(db, 'SELECT name, kind FROM packages WHERE id = ? AND org_id = ?', b.packageId, orgId) : Promise.resolve(null),
  ]);
  // Paid per milestone (payments without a milestone fill the earliest unpaid ones).
  // Money given back is a minus amount, so it empties the pool first.
  let pool = (payments as { milestoneId?: string; amountPaise: number }[]).filter((p) => !p.milestoneId).reduce((s, p) => s + p.amountPaise, 0);
  const ms = (milestones as { id: string; label: string; duePaise: number; dueDate?: string }[]).map((m) => {
    let paid = (payments as { milestoneId?: string; amountPaise: number }[]).filter((p) => p.milestoneId === m.id).reduce((s, p) => s + p.amountPaise, 0);
    const take = pool < 0 ? Math.max(pool, -paid) : Math.min(pool, Math.max(0, m.duePaise - paid));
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
  return c.json({ booking: redact(b, money, has(c, 'crm.manage') || has(c, 'guests.manage')), milestones: ms, payments, guestSummary, package: pkg, balance: money ? balance(b.quote.total, payments as { amountPaise: number }[]) : undefined });
});

/**
 * Creates a hold or a confirmed booking. The booking row and its half-day slot rows go in ONE batch:
 * if any slot is already taken, the PRIMARY KEY on booking_slots fails the whole batch → 409.
 */
bookings.post('/', requirePerm('crm.manage'), async (c) => {
  const raw: unknown = await c.req.json();
  const b = parse(BookingInput.extend({ milestones: z.array(MilestoneInput).max(10).optional() }), raw);
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const space = await first<{ rent_paise: number; capacity_max: number }>(db, 'SELECT rent_paise, capacity_max FROM spaces WHERE id = ? AND org_id = ? AND active = 1', b.spaceId, orgId);
  if (!space) throw notFound('Space');
  // Old events may be typed in for the records, but nobody can hold a date that is gone.
  if (b.date < todayIST()) {
    if (b.status === 'hold') throw new ApiError(400, 'invalid', 'That date has already passed.', { fields: { date: 'In the past' } });
    warnUnless(raw, 'past_date', `${b.date} has already passed. Add it as an old event?`);
  }
  if (b.leadId && !(await first(db, 'SELECT 1 AS x FROM leads WHERE id = ? AND org_id = ?', b.leadId, orgId))) throw notFound('Lead');
  if (b.guests > space.capacity_max) warnUnless(raw, 'over_capacity', `This hall holds ${space.capacity_max} people. You entered ${b.guests}.`);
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
    audit(db, { orgId, uid: c.get('caller').uid, action: b.status, entity: 'booking', entityId: id, summary: `${b.status === 'hold' ? 'Held' : 'Booked'} ${b.date} for ${b.title}` }),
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
  const raw: unknown = await c.req.json();
  const u = parsePatch(BookingUpdate, raw);
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const cur = await load(db, orgId, c.req.param('id'));
  if (cur.status === 'cancelled' && u.status && u.status !== 'cancelled') throw new ApiError(409, 'cancelled', 'A cancelled booking cannot be reopened. Make a new booking.');
  if (u.status && u.status !== cur.status && cur.status !== 'cancelled') {
    const next: Record<string, string[]> = { hold: ['confirmed', 'cancelled'], confirmed: ['completed', 'cancelled'], completed: ['confirmed'] };
    if (!next[cur.status]?.includes(u.status)) throw new ApiError(409, 'bad_state', `A ${cur.status} booking cannot become ${u.status}.`);
    if (u.status === 'completed' && cur.date > todayIST()) throw new ApiError(409, 'not_yet', 'This event has not happened yet.');
    if (u.status === 'cancelled' && cur.paidPaise > 0) warnUnless(raw, 'has_advance', `₹${cur.paidPaise / 100} was already paid. Record what you give back, or keep it and cancel.`, { paidPaise: cur.paidPaise });
  }
  if (u.packageId && !(await first(db, 'SELECT 1 AS x FROM packages WHERE id = ? AND org_id = ?', u.packageId, orgId))) throw notFound('Menu package');
  if (u.guests && u.guests > cur.guests) {
    const hall = await first<{ capacity_max: number }>(db, 'SELECT capacity_max FROM spaces WHERE id = ?', cur.spaceId);
    if (hall && u.guests > hall.capacity_max) warnUnless(raw, 'over_capacity', `This hall holds ${hall.capacity_max} people. You entered ${u.guests}.`);
  }
  if (cur.status === 'hold' && cur.holdExpiresAt && Date.parse(cur.holdExpiresAt) <= Date.now() && u.status === 'confirmed') throw new ApiError(409, 'hold_expired', 'This hold has expired. Make a new booking.');
  const cols: Record<string, unknown> = {
    status: u.status, guests: u.guests, actual_guests: u.actualGuests, plate_paise: u.platePaise, package_id: u.packageId,
    addons_json: u.addons ? JSON.stringify(u.addons) : undefined, start_time: u.startTime, end_time: u.endTime, notes: u.notes, beo_notes: u.beoNotes,
    cancel_reason: u.status === 'cancelled' ? u.cancelReason : undefined,
  };
  if (u.status === 'confirmed') cols.hold_expires_at = null;
  const set = Object.entries(cols).filter(([, v]) => v !== undefined);
  const stmts = [db.prepare(`UPDATE bookings SET ${set.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ? AND org_id = ?`).bind(...set.map(([, v]) => v), cur.id, orgId)];
  if (u.status === 'cancelled') {
    stmts.push(db.prepare('DELETE FROM booking_slots WHERE booking_id = ?').bind(cur.id));
    if (cur.leadId) stmts.push(db.prepare("UPDATE leads SET stage = 'lost', lost_reason = ?, updated_at = ? WHERE id = ? AND org_id = ? AND stage IN ('hold', 'won')").bind(u.cancelReason || 'Booking cancelled', nowIso(), cur.leadId, orgId));
  }
  // The price changed: the payment plan has to add up to the new total. The change goes on the last payments.
  const total = computeQuote({ guests: u.guests ?? cur.guests, platePaise: u.platePaise ?? cur.platePaise, rentPaise: cur.rentPaise, addons: u.addons ?? cur.addons, gstPercent: cur.gstPercent }).total;
  if (total !== cur.quote.total) stmts.push(...(await fitMilestones(db, cur.id, total)));
  if (u.status === 'confirmed' && cur.leadId) stmts.push(db.prepare("UPDATE leads SET stage = 'won', updated_at = ? WHERE id = ? AND org_id = ?").bind(nowIso(), cur.leadId, orgId));
  if (u.status && u.status !== cur.status) stmts.push(audit(db, { orgId, uid: c.get('caller').uid, action: u.status, entity: 'booking', entityId: cur.id, summary: `${cur.title} (${cur.date}) is now ${u.status}${u.cancelReason ? `: ${u.cancelReason}` : ''}` }));
  else if (total !== cur.quote.total) stmts.push(audit(db, { orgId, uid: c.get('caller').uid, action: 'price_change', entity: 'booking', entityId: cur.id, summary: `${cur.title}: total ₹${cur.quote.total / 100} → ₹${total / 100}` }));
  if (set.length) await db.batch(stmts);
  return c.json({ ok: true });
});

/** Makes the payment plan add up to `total` by changing the last payments first. */
async function fitMilestones(db: D1Database, bookingId: string, total: number) {
  const ms = await all<{ id: string; due_paise: number }>(db, 'SELECT id, due_paise FROM milestones WHERE booking_id = ? ORDER BY seq DESC', bookingId);
  let diff = total - ms.reduce((s, m) => s + m.due_paise, 0);
  const out: D1PreparedStatement[] = [];
  for (const m of ms) {
    if (!diff) break;
    const next = Math.max(0, m.due_paise + diff);
    diff -= next - m.due_paise;
    if (next !== m.due_paise) out.push(db.prepare('UPDATE milestones SET due_paise = ? WHERE id = ?').bind(next, m.id));
  }
  return out;
}

/** The family changed the date, or needs a bigger hall. Payments, guests and menu stay with the booking. */
bookings.post('/:id/move', requirePerm('crm.manage'), async (c) => {
  const raw: unknown = await c.req.json();
  const m = parse(BookingMoveInput, raw);
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const cur = await load(db, orgId, c.req.param('id'));
  if (cur.status !== 'hold' && cur.status !== 'confirmed') throw new ApiError(409, 'bad_state', `A ${cur.status} booking cannot be moved.`);
  const date = m.date ?? cur.date;
  const slot = m.slot ?? (cur.slot as NonNullable<typeof m.slot>);
  const spaceId = m.spaceId ?? cur.spaceId;
  if (date < todayIST()) throw new ApiError(400, 'invalid', 'That date has already passed.', { fields: { date: 'In the past' } });
  const space = await first<{ name: string; rent_paise: number; capacity_max: number }>(db, 'SELECT name, rent_paise, capacity_max FROM spaces WHERE id = ? AND org_id = ? AND active = 1', spaceId, orgId);
  if (!space) throw notFound('Hall');
  if (cur.guests > space.capacity_max) warnUnless(raw, 'over_capacity', `${space.name} holds ${space.capacity_max} people. This event has ${cur.guests}.`);
  await releaseExpiredHolds(db, { spaceId, date });
  // Another hall has its own rent; the same hall keeps the rent that was agreed.
  const rent = spaceId === cur.spaceId ? cur.rentPaise : space.rent_paise;
  const total = computeQuote({ guests: cur.guests, platePaise: cur.platePaise, rentPaise: rent, addons: cur.addons, gstPercent: cur.gstPercent }).total;
  try {
    await db.batch([
      db.prepare('DELETE FROM booking_slots WHERE booking_id = ?').bind(cur.id),
      ...slotParts(slot).map((part) => db.prepare('INSERT INTO booking_slots (space_id, date, part, org_id, booking_id) VALUES (?, ?, ?, ?, ?)').bind(spaceId, date, part, orgId, cur.id)),
      db.prepare('UPDATE bookings SET date = ?, slot = ?, space_id = ?, rent_paise = ? WHERE id = ?').bind(date, slot, spaceId, rent, cur.id),
      // Payments that were due by the old date move with it; ones after the event would never be asked for.
      db.prepare('UPDATE milestones SET due_date = ? WHERE booking_id = ? AND due_date IS NOT NULL AND (due_date = ? OR due_date > ?)').bind(date, cur.id, cur.date, date),
      db.prepare('UPDATE shifts SET date = ? WHERE booking_id = ? AND date = ?').bind(date, cur.id, cur.date),
      ...(total !== cur.quote.total ? await fitMilestones(db, cur.id, total) : []),
      audit(db, { orgId, uid: c.get('caller').uid, action: 'moved', entity: 'booking', entityId: cur.id, summary: `${cur.title} moved from ${cur.date} to ${date}${spaceId !== cur.spaceId ? ` in ${space.name}` : ''}` }),
    ]);
  } catch (e) {
    if (!/UNIQUE|PRIMARY KEY|constraint/i.test(String(e))) throw e;
    const clash = await first<{ id: string; title: string }>(db, 'SELECT b.id, b.title FROM booking_slots s JOIN bookings b ON b.id = s.booking_id WHERE s.space_id = ? AND s.date = ? AND s.booking_id != ? LIMIT 1', spaceId, date, cur.id);
    throw new ApiError(409, 'slot_taken', `${space.name} is already booked then${clash ? ` for ${clash.title}` : ''}.`, { conflict: clash });
  }
  return c.json({ ok: true, total });
});

/** Give the client more time to decide. */
bookings.post('/:id/hold', requirePerm('crm.manage'), async (c) => {
  const { hours } = parse(z.object({ hours: z.number().int().min(1).max(720) }), await c.req.json());
  const db = c.env.DB;
  await releaseExpiredHolds(db);
  const cur = await load(db, c.get('orgId'), c.req.param('id'));
  if (cur.status !== 'hold') throw new ApiError(409, 'bad_state', cur.status === 'cancelled' ? 'This hold has run out. Make a new booking.' : 'Only a hold can be extended.');
  const from = Math.max(Date.now(), cur.holdExpiresAt ? Date.parse(cur.holdExpiresAt) : 0);
  const until = new Date(Math.min(from + hours * 3_600_000, Date.parse(`${cur.date}T23:59:00+05:30`))).toISOString();
  await db.batch([
    db.prepare("UPDATE bookings SET hold_expires_at = ? WHERE id = ? AND status = 'hold'").bind(until, cur.id),
    audit(db, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'hold_extended', entity: 'booking', entityId: cur.id, summary: `Kept the hold for ${cur.title} longer` }),
  ]);
  return c.json({ holdExpiresAt: until });
});

// ── Payments ──────────────────────────────────────────────────────────────
bookings.post('/:id/payments', requirePerm('crm.manage'), requirePerm('money.view'), async (c) => {
  const raw: unknown = await c.req.json();
  const p = parse(PaymentInput, raw);
  const b = await load(c.env.DB, c.get('orgId'), c.req.param('id'));
  if (b.status === 'cancelled' && !p.refund) throw new ApiError(409, 'cancelled', 'This booking is cancelled.');
  if (p.paidOn > todayIST()) throw new ApiError(400, 'invalid', 'The payment date is in the future.', { fields: { paidOn: 'In the future' } });
  if (p.milestoneId && !(await first(c.env.DB, 'SELECT 1 AS x FROM milestones WHERE id = ? AND booking_id = ?', p.milestoneId, b.id))) throw notFound('Payment step');
  if (p.refund) {
    if (!has(c, 'approvals.manage')) throw new ApiError(403, 'needs_approval', 'Only a manager can give money back.');
    if (p.amountPaise > b.paidPaise) throw new ApiError(400, 'invalid', `Only ₹${b.paidPaise / 100} was paid, so no more than that can go back.`, { fields: { amountPaise: 'More than was paid' } });
  } else if (p.amountPaise > b.duePaise) warnUnless(raw, 'over_due', `Only ₹${b.duePaise / 100} is left to pay. You entered ₹${p.amountPaise / 100}.`);
  const id = newId('pay');
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO payments (id, org_id, booking_id, milestone_id, amount_paise, method, reference, paid_on, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, c.get('orgId'), b.id, p.refund ? null : (p.milestoneId ?? null), p.refund ? -p.amountPaise : p.amountPaise, p.method, p.reference, p.paidOn, c.get('caller').uid, nowIso()),
    audit(c.env.DB, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: p.refund ? 'refund' : 'payment', entity: 'booking', entityId: b.id, summary: `${p.refund ? 'Gave back' : 'Got'} ₹${p.amountPaise / 100} (${p.method}) for ${b.title}` }),
    // Once money is in, the hold no longer runs out by itself.
    ...(b.status === 'hold' && !p.refund ? [c.env.DB.prepare('UPDATE bookings SET hold_expires_at = NULL WHERE id = ?').bind(b.id)] : []),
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
    name: u.name, phone: u.phone === '' ? null : u.phone, side: u.side, diet: u.diet, party_size: u.partySize, table_no: u.table, rsvp: u.rsvp,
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
