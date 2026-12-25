import { Hono } from 'hono';
import {
  EVENT_PURPOSES, EnquiryInput, EnquiryUpdate, SALES_PURPOSES, VoidInput, addDays, todayIST, weekdayMon0,
  type EnquiryPurpose,
} from '@atithi/shared';
import type { AppEnv } from '../env';
import { all, audit, first, newId, nowIso, setClause } from '../lib/db';
import { ApiError, notFound, parse, parsePatch } from '../lib/errors';
import { actingStaff, has, requireAny, requireOrg, requirePerm } from '../middleware/auth';

/**
 * The enquiry and call log: every call, walk-in and message, logged in about ten seconds by whoever
 * took it. Nothing is deleted; only the owner can void an entry, and must give a reason.
 */
export const enquiries = new Hono<AppEnv>();
enquiries.use('*', requireOrg);
const log = requireAny('enquiry.log', 'enquiry.manage');
const manage = requirePerm('enquiry.manage');

const CHANNEL_TO_SOURCE: Record<string, string> = {
  call_in: 'phone', call_out: 'phone', walk_in: 'walk_in', whatsapp: 'whatsapp', instagram: 'instagram', website: 'website',
  google: 'website', justdial: 'justdial', ota: 'website', email: 'website', referral: 'referral',
};
const PURPOSE_TO_EVENT: Partial<Record<EnquiryPurpose, string>> = { wedding: 'wedding', party: 'birthday', corporate_event: 'corporate' };
const LABEL: Record<string, string> = { room: 'room', wedding: 'wedding', party: 'party', corporate_event: 'corporate event', restaurant: 'restaurant table', cafe: 'cafe', room_service: 'room service', complaint: 'complaint', job: 'job', vendor: 'vendor', other: 'other' };

/** Has this number been in touch before? Looks at past enquiries, banquet leads, room stays and cafe bills. */
async function returning(db: D1Database, orgId: string, phone: string, exceptId?: string) {
  const [enq, leads, stays, orders] = await Promise.all([
    first<{ n: number; last: string | null; name: string | null }>(db, "SELECT COUNT(*) AS n, MAX(created_at) AS last, (SELECT name FROM enquiries WHERE org_id = ? AND phone = ? AND name != '' ORDER BY created_at DESC LIMIT 1) AS name FROM enquiries WHERE org_id = ? AND phone = ? AND id != ? AND voided_reason IS NULL", orgId, phone, orgId, phone, exceptId ?? ''),
    first<{ n: number; name: string | null }>(db, 'SELECT COUNT(*) AS n, MAX(name) AS name FROM leads WHERE org_id = ? AND phone = ?', orgId, phone),
    first<{ n: number; name: string | null }>(db, "SELECT COUNT(*) AS n, MAX(guest_name) AS name FROM stays WHERE org_id = ? AND guest_phone = ? AND status != 'cancelled'", orgId, phone),
    first<{ n: number }>(db, "SELECT COUNT(*) AS n FROM orders WHERE org_id = ? AND guest_phone = ? AND status = 'paid'", orgId, phone),
  ]);
  const total = (enq?.n ?? 0) + (leads?.n ?? 0) + (stays?.n ?? 0) + (orders?.n ?? 0);
  if (!total) return null;
  return { enquiries: enq?.n ?? 0, leads: leads?.n ?? 0, stays: stays?.n ?? 0, orders: orders?.n ?? 0, lastEnquiryAt: enq?.last ?? undefined, name: enq?.name ?? leads?.name ?? stays?.name ?? undefined };
}

enquiries.get('/lookup', log, async (c) => {
  const phone = c.req.query('phone') ?? '';
  if (!/^[6-9]\d{9}$/.test(phone)) return c.json({ returning: null });
  return c.json({ returning: await returning(c.env.DB, c.get('orgId'), phone) });
});

enquiries.post('/', log, async (c) => {
  const b = parse(EnquiryInput, await c.req.json());
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const uid = c.get('caller').uid;
  const staffId = await actingStaff(c);
  const id = newId('enq');
  const at = nowIso();
  const phone = b.phone || null;
  const back = phone ? await returning(db, orgId, phone) : null;
  const closed = !b.followUpOn && b.outcome !== 'follow_up';
  const stmts = [
    db.prepare(`INSERT INTO enquiries (id, org_id, channel, purpose, outcome, name, phone, for_date, for_date_end, party_size, rooms_wanted, budget_paise, competitor_note, note, follow_up_on, assigned_uid, status, by_uid, by_staff_id, created_at, closed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, orgId, b.channel, b.purpose, b.outcome, b.name, phone, b.forDate ?? null, b.forDateEnd ?? null, b.partySize ?? null, b.roomsWanted ?? null, b.budgetPaise ?? null, b.competitorNote, b.note, b.followUpOn ?? null, b.assignedUid ?? (b.followUpOn ? uid : null), closed ? 'closed' : 'open', uid, staffId ?? null, at, closed ? at : null),
    audit(db, { orgId, uid, action: 'create', entity: 'enquiry', entityId: id, summary: `Logged a ${LABEL[b.purpose]} enquiry${b.name ? ` from ${b.name}` : ''} (${b.outcome.replace('_', ' ')})` }),
  ];
  let leadId: string | undefined;
  if (b.makeLead && EVENT_PURPOSES.includes(b.purpose)) {
    if (!phone || b.name.length < 2) throw new ApiError(400, 'invalid', 'A banquet lead needs a name and phone number.', { fields: { name: 'Needed for a lead', phone: 'Needed for a lead' } });
    leadId = newId('ld');
    stmts.push(
      db.prepare('INSERT INTO leads (id, org_id, name, phone, source, event_type, event_date, guests, budget_paise, date_flexible, notes, stage, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)')
        .bind(leadId, orgId, b.name, phone, CHANNEL_TO_SOURCE[b.channel] ?? 'phone', PURPOSE_TO_EVENT[b.purpose] ?? 'other', b.forDate ?? null, b.partySize ?? null, b.budgetPaise ?? null, b.note, 'new', uid, at, at),
      db.prepare('UPDATE enquiries SET lead_id = ? WHERE id = ?').bind(leadId, id),
    );
  }
  await db.batch(stmts);
  return c.json({ id, leadId, returning: back }, 201);
});

const row = (r: Record<string, unknown>) => ({
  id: r.id, channel: r.channel, purpose: r.purpose, outcome: r.outcome, name: r.name, phone: r.phone ?? undefined,
  forDate: r.for_date ?? undefined, forDateEnd: r.for_date_end ?? undefined, partySize: r.party_size ?? undefined, roomsWanted: r.rooms_wanted ?? undefined,
  budgetPaise: r.budget_paise ?? undefined, competitorNote: r.competitor_note, note: r.note, followUpOn: r.follow_up_on ?? undefined,
  assignedUid: r.assigned_uid ?? undefined, assignedName: r.assigned_name ?? undefined, status: r.status, leadId: r.lead_id ?? undefined, stayId: r.stay_id ?? undefined,
  byName: r.staff_name ?? r.by_name ?? '', createdAt: r.created_at, closedAt: r.closed_at ?? undefined, voided: !!r.voided_reason, voidedReason: r.voided_reason ?? undefined,
});
const SELECT = `SELECT e.*, s.name AS staff_name, u.name AS by_name, a.name AS assigned_name FROM enquiries e
  LEFT JOIN staff s ON s.id = e.by_staff_id LEFT JOIN users u ON u.uid = e.by_uid LEFT JOIN users a ON a.uid = e.assigned_uid`;

/** The log. Staff without `enquiry.manage` see only what they logged or were given. */
enquiries.get('/', log, async (c) => {
  const q = c.req.query();
  const where = ['e.org_id = ?'];
  const args: unknown[] = [c.get('orgId')];
  if (!has(c, 'enquiry.manage')) { where.push('(e.by_uid = ? OR e.assigned_uid = ?)'); args.push(c.get('caller').uid, c.get('caller').uid); }
  if (q.from && /^\d{4}-\d{2}-\d{2}$/.test(q.from)) {
    where.push('e.created_at >= ?');
    args.push(new Date(Date.parse(`${q.from}T00:00:00+05:30`)).toISOString());
  }
  if (q.purpose) { where.push('e.purpose = ?'); args.push(q.purpose); }
  if (q.outcome) { where.push('e.outcome = ?'); args.push(q.outcome); }
  if (q.status) { where.push('e.status = ?'); args.push(q.status); }
  if (q.phone) { where.push('e.phone = ?'); args.push(q.phone); }
  if (q.showVoided !== '1') where.push('e.voided_reason IS NULL');
  const rows = await all<Record<string, unknown>>(c.env.DB, `${SELECT} WHERE ${where.join(' AND ')} ORDER BY e.created_at DESC LIMIT 200`, ...args);
  return c.json({ enquiries: rows.map(row) });
});

/** Follow-ups due today or overdue (mine, or everyone's for managers). */
enquiries.get('/follow-ups', log, async (c) => {
  const mine = !has(c, 'enquiry.manage') || c.req.query('mine') === '1';
  const rows = await all<Record<string, unknown>>(c.env.DB, `${SELECT} WHERE e.org_id = ? AND e.status = 'open' AND e.voided_reason IS NULL AND e.follow_up_on <= ? ${mine ? 'AND e.assigned_uid = ?' : ''} ORDER BY e.follow_up_on, e.created_at`, ...(mine ? [c.get('orgId'), addDays(todayIST(), 1), c.get('caller').uid] : [c.get('orgId'), addDays(todayIST(), 1)]));
  return c.json({ followUps: rows.map(row) });
});

enquiries.patch('/:id', log, async (c) => {
  const u = parsePatch(EnquiryUpdate, await c.req.json());
  const db = c.env.DB;
  const e = await first<{ by_uid: string; assigned_uid: string | null; status: string }>(db, 'SELECT by_uid, assigned_uid, status FROM enquiries WHERE id = ? AND org_id = ? AND voided_reason IS NULL', c.req.param('id'), c.get('orgId'));
  if (!e) throw notFound('Enquiry');
  const uid = c.get('caller').uid;
  if (!has(c, 'enquiry.manage') && e.by_uid !== uid && e.assigned_uid !== uid) throw new ApiError(403, 'forbidden', 'Only the person who logged it, the person following up, or a manager can change this.');
  const closing = u.status === 'closed' || (u.outcome && u.outcome !== 'follow_up' && u.followUpOn === undefined);
  const sc = setClause({
    outcome: u.outcome, note: u.note, follow_up_on: u.followUpOn, assigned_uid: u.assignedUid,
    status: closing ? 'closed' : u.status, closed_at: closing && e.status !== 'closed' ? nowIso() : u.status === 'open' ? null : undefined,
  });
  if (!sc) return c.json({ ok: true });
  await db.prepare(`UPDATE enquiries SET ${sc.sql} WHERE id = ?`).bind(...sc.args, c.req.param('id')).run();
  return c.json({ ok: true });
});

/** Turn an event enquiry into a banquet lead (rooms and tables are booked from the app, which links back). */
enquiries.post('/:id/to-lead', requirePerm('crm.manage'), async (c) => {
  const db = c.env.DB;
  const e = await first<Record<string, unknown>>(db, 'SELECT * FROM enquiries WHERE id = ? AND org_id = ? AND voided_reason IS NULL', c.req.param('id'), c.get('orgId'));
  if (!e) throw notFound('Enquiry');
  if (e.lead_id) return c.json({ leadId: e.lead_id });
  if (!e.phone || String(e.name).length < 2) throw new ApiError(400, 'invalid', 'Add the guest name and phone number first.');
  const leadId = newId('ld');
  const at = nowIso();
  await db.batch([
    db.prepare('INSERT INTO leads (id, org_id, name, phone, source, event_type, event_date, guests, budget_paise, date_flexible, notes, stage, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)')
      .bind(leadId, c.get('orgId'), e.name, e.phone, CHANNEL_TO_SOURCE[String(e.channel)] ?? 'phone', PURPOSE_TO_EVENT[e.purpose as EnquiryPurpose] ?? 'other', e.for_date ?? null, e.party_size ?? null, e.budget_paise ?? null, e.note, 'new', c.get('caller').uid, at, at),
    db.prepare("UPDATE enquiries SET lead_id = ?, outcome = 'follow_up' WHERE id = ?").bind(leadId, e.id),
  ]);
  return c.json({ leadId }, 201);
});

enquiries.post('/:id/link', log, async (c) => {
  const { stayId, outcome } = (await c.req.json()) as { stayId?: string; outcome?: string };
  const e = await first<{ by_uid: string; assigned_uid: string | null }>(c.env.DB, 'SELECT by_uid, assigned_uid FROM enquiries WHERE id = ? AND org_id = ? AND voided_reason IS NULL', c.req.param('id'), c.get('orgId'));
  if (!e) throw notFound('Enquiry');
  const uid = c.get('caller').uid;
  if (!has(c, 'enquiry.manage') && !has(c, 'rooms.manage') && e.by_uid !== uid && e.assigned_uid !== uid) throw new ApiError(403, 'forbidden', 'This enquiry belongs to someone else.');
  if (stayId && !(await first(c.env.DB, 'SELECT 1 AS x FROM stays WHERE id = ? AND org_id = ?', stayId, c.get('orgId')))) throw notFound('Stay');
  await c.env.DB.prepare("UPDATE enquiries SET stay_id = COALESCE(?, stay_id), outcome = COALESCE(?, outcome), status = 'closed', closed_at = COALESCE(closed_at, ?) WHERE id = ? AND org_id = ?")
    .bind(stayId ?? null, outcome === 'booked' ? 'booked' : null, nowIso(), c.req.param('id'), c.get('orgId')).run();
  return c.json({ ok: true });
});

/** Only the owner can void an entry, with a reason. The entry stays, marked void. */
enquiries.post('/:id/void', async (c) => {
  if (c.get('role') !== 'owner') throw new ApiError(403, 'forbidden', 'Only the owner can remove an entry.');
  const { reason } = parse(VoidInput, await c.req.json());
  const r = await c.env.DB.batch([
    c.env.DB.prepare('UPDATE enquiries SET voided_reason = ?, voided_by = ? WHERE id = ? AND org_id = ? AND voided_reason IS NULL').bind(reason, c.get('caller').uid, c.req.param('id'), c.get('orgId')),
    audit(c.env.DB, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'void', entity: 'enquiry', entityId: c.req.param('id'), summary: `Removed an enquiry: ${reason}` }),
  ]);
  if (!r[0]!.meta.changes) throw notFound('Enquiry');
  return c.json({ ok: true });
});

/**
 * The owner's numbers: what people asked for, where they came from, who answered, how many booked,
 * demand we had to turn away, why people said no, the busiest hours, and follow-ups kept on time.
 */
enquiries.get('/stats', manage, async (c) => {
  const to = c.req.query('to') ?? todayIST();
  const from = c.req.query('from') ?? addDays(to, -29);
  if (![from, to].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)))) throw new ApiError(400, 'invalid', 'Dates must be YYYY-MM-DD.');
  const start = new Date(Date.parse(`${from}T00:00:00+05:30`)).toISOString();
  const end = new Date(Date.parse(`${to}T00:00:00+05:30`) + 86_400_000).toISOString();
  const rows = await all<{ channel: string; purpose: string; outcome: string; created_at: string; by_uid: string; by_name: string | null; staff_name: string | null; for_date: string | null; rooms_wanted: number | null; party_size: number | null; competitor_note: string; follow_up_on: string | null; closed_at: string | null; status: string }>(
    c.env.DB,
    `SELECT e.channel, e.purpose, e.outcome, e.created_at, e.by_uid, u.name AS by_name, s.name AS staff_name, e.for_date, e.rooms_wanted, e.party_size, e.competitor_note, e.follow_up_on, e.closed_at, e.status
     FROM enquiries e LEFT JOIN users u ON u.uid = e.by_uid LEFT JOIN staff s ON s.id = e.by_staff_id
     WHERE e.org_id = ? AND e.created_at >= ? AND e.created_at < ? AND e.voided_reason IS NULL`,
    c.get('orgId'), start, end,
  );
  const count = (key: (r: (typeof rows)[number]) => string) => {
    const m: Record<string, number> = {};
    for (const r of rows) m[key(r)] = (m[key(r)] ?? 0) + 1;
    return Object.entries(m).map(([k, n]) => ({ key: k, n })).sort((a, b) => b.n - a.n);
  };
  const sales = rows.filter((r) => SALES_PURPOSES.includes(r.purpose as EnquiryPurpose));
  const booked = sales.filter((r) => r.outcome === 'booked').length;
  const byPurpose = Object.entries(
    sales.reduce<Record<string, { n: number; booked: number; lost: number }>>((m, r) => {
      const x = (m[r.purpose] ??= { n: 0, booked: 0, lost: 0 });
      x.n++;
      if (r.outcome === 'booked') x.booked++;
      if (['unavailable', 'too_expensive'].includes(r.outcome)) x.lost++;
      return m;
    }, {}),
  ).map(([purpose, v]) => ({ purpose, ...v, conversionPct: v.n ? Math.round((v.booked / v.n) * 100) : 0 })).sort((a, b) => b.n - a.n);
  const people = Object.values(
    rows.reduce<Record<string, { name: string; n: number; booked: number }>>((m, r) => {
      const name = r.staff_name ?? r.by_name ?? 'Unknown';
      const x = (m[name] ??= { name, n: 0, booked: 0 });
      x.n++;
      if (r.outcome === 'booked') x.booked++;
      return m;
    }, {}),
  ).sort((a, b) => b.n - a.n);
  // Busy hours: weekday (Mon=0) × hour in IST.
  const heat = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const r of rows) {
    const ist = new Date(Date.parse(r.created_at) + 5.5 * 3_600_000);
    heat[weekdayMon0(ist.toISOString().slice(0, 10))]![ist.getUTCHours()]!++;
  }
  const unavailable = rows.filter((r) => r.outcome === 'unavailable');
  const followUps = rows.filter((r) => r.follow_up_on);
  const onTime = followUps.filter((r) => r.closed_at && todayIST(new Date(r.closed_at)) <= r.follow_up_on!).length;
  const overdue = followUps.filter((r) => r.status === 'open' && r.follow_up_on! < todayIST()).length;
  return c.json({
    from, to, total: rows.length, salesEnquiries: sales.length, booked, conversionPct: sales.length ? Math.round((booked / sales.length) * 100) : 0,
    byPurpose, byChannel: count((r) => r.channel), byOutcome: count((r) => r.outcome), people,
    lostDemand: {
      count: unavailable.length,
      roomNights: unavailable.filter((r) => r.purpose === 'room').reduce((s, r) => s + (r.rooms_wanted ?? 1), 0),
      byPurpose: count((r) => (r.outcome === 'unavailable' ? r.purpose : '')).filter((x) => x.key),
      topDates: Object.entries(unavailable.reduce<Record<string, number>>((m, r) => (r.for_date ? ((m[r.for_date] = (m[r.for_date] ?? 0) + 1), m) : m), {})).map(([date, n]) => ({ date, n })).sort((a, b) => b.n - a.n).slice(0, 8),
    },
    lostReasons: { tooExpensive: rows.filter((r) => r.outcome === 'too_expensive').length, unavailable: unavailable.length, competitorNotes: rows.filter((r) => r.competitor_note).map((r) => r.competitor_note).slice(0, 20) },
    heatmap: heat,
    followUps: { total: followUps.length, onTime, overdue, onTimePct: followUps.length ? Math.round((onTime / followUps.length) * 100) : 0 },
  });
});
