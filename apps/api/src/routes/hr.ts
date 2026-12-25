import { Hono } from 'hono';
import {
  CheckInInput, MarkInput, PAID_LEAVE, ScanInput, ShiftInput, StaffInput, StaffUpdate, TaskInput, addDays, hoursWorked, lateMinutes, monthRange, payFor, shiftHours, toCsv, todayIST,
  type AttendanceDay, type PayType,
} from '@atithi/shared';
import type { AppEnv } from '../env';
import { IN_LIST, all, audit, first, list, newId, nowIso, randomToken } from '../lib/db';
import { ApiError, notFound, parse, parsePatch } from '../lib/errors';
import { has, requireAny, requireOrg, requirePerm } from '../middleware/auth';

export const hr = new Hono<AppEnv>();
hr.use('*', requireOrg);
const manage = requirePerm('hrms.manage');

/** The kiosk code changes every 2 minutes; the previous code is also accepted so nobody races the clock. */
const WINDOW_MS = 120_000;

async function codeFor(secret: string, window: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(String(window))));
  const n = ((sig[0]! << 24) | (sig[1]! << 16) | (sig[2]! << 8) | sig[3]!) >>> 0;
  return String(n % 1_000_000).padStart(6, '0');
}

async function kioskSecret(db: D1Database, orgId: string): Promise<string> {
  const o = await first<{ kiosk_secret: string | null }>(db, 'SELECT kiosk_secret FROM orgs WHERE id = ?', orgId);
  if (o?.kiosk_secret) return o.kiosk_secret;
  const s = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
  await db.prepare('UPDATE orgs SET kiosk_secret = ? WHERE id = ? AND kiosk_secret IS NULL').bind(s, orgId).run();
  return (await first<{ kiosk_secret: string }>(db, 'SELECT kiosk_secret FROM orgs WHERE id = ?', orgId))!.kiosk_secret;
}

/** The app login must belong to this property's team and to nobody else on the staff list. */
async function checkLogin(db: D1Database, orgId: string, uid: string, exceptStaffId = '') {
  if (!(await first(db, 'SELECT 1 AS x FROM members WHERE org_id = ? AND uid = ?', orgId, uid))) throw new ApiError(400, 'invalid', 'That app user is not in your team.', { fields: { uid: 'Not a team member' } });
  const other = await first<{ name: string }>(db, 'SELECT name FROM staff WHERE org_id = ? AND uid = ? AND id != ?', orgId, uid, exceptStaffId);
  if (other) throw new ApiError(409, 'login_taken', `This login already belongs to ${other.name}.`, { fields: { uid: `Already linked to ${other.name}` } });
}

/** IST date and time → UTC timestamp. */
const istAt = (date: string, time: string) => new Date(Date.parse(`${date}T${time}:00+05:30`)).toISOString();
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const dayParam = (v: string | undefined, fallback: string) => {
  if (v === undefined) return fallback;
  if (!DAY_RE.test(v) || Number.isNaN(Date.parse(v))) throw new ApiError(400, 'invalid', 'Dates must be YYYY-MM-DD.');
  return v;
};

const staffRow = (s: Record<string, unknown>, money: boolean) => ({
  id: s.id, uid: s.uid ?? undefined, name: s.name, phone: s.phone ?? '', title: s.title, payType: s.pay_type,
  ...(money ? { ratePaise: s.rate_paise } : {}), joinedOn: s.joined_on ?? undefined, active: s.active === 1,
});

// ── Staff ─────────────────────────────────────────────────────────────────
hr.get('/staff', manage, async (c) => {
  const rows = await all<Record<string, unknown>>(c.env.DB, 'SELECT * FROM staff WHERE org_id = ? ORDER BY active DESC, name', c.get('orgId'));
  return c.json({ staff: rows.map((s) => staffRow(s, has(c, 'money.view') || has(c, 'hrms.manage'))) });
});

hr.post('/staff', manage, async (c) => {
  const s = parse(StaffInput, await c.req.json());
  if (s.uid) await checkLogin(c.env.DB, c.get('orgId'), s.uid);
  const id = newId('st');
  await c.env.DB.prepare('INSERT INTO staff (id, org_id, uid, name, phone, title, pay_type, rate_paise, joined_on, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, c.get('orgId'), s.uid ?? null, s.name, s.phone || null, s.title, s.payType, s.ratePaise, s.joinedOn ?? null, nowIso()).run();
  return c.json({ id }, 201);
});

hr.patch('/staff/:id', manage, async (c) => {
  const u = parsePatch(StaffUpdate, await c.req.json());
  if (u.uid) await checkLogin(c.env.DB, c.get('orgId'), u.uid, c.req.param('id'));
  const cols: Record<string, unknown> = { name: u.name, phone: u.phone === '' ? null : u.phone, title: u.title, pay_type: u.payType, rate_paise: u.ratePaise, joined_on: u.joinedOn, uid: u.uid === '' ? null : u.uid, active: u.active === undefined ? undefined : u.active ? 1 : 0 };
  const set = Object.entries(cols).filter(([, v]) => v !== undefined);
  if (!set.length) return c.json({ ok: true });
  const r = await c.env.DB.prepare(`UPDATE staff SET ${set.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ? AND org_id = ?`).bind(...set.map(([, v]) => v), c.req.param('id'), c.get('orgId')).run();
  if (!r.meta.changes) throw notFound('Staff member');
  if (u.active !== false) return c.json({ ok: true });
  // They left the job: nobody should wait for them on a future shift or an open task.
  const id = c.req.param('id');
  const [gone, freed] = await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM shifts WHERE staff_id = ? AND org_id = ? AND date > ?').bind(id, c.get('orgId'), todayIST()),
    c.env.DB.prepare("UPDATE tasks SET staff_id = NULL WHERE staff_id = ? AND org_id = ? AND status = 'open'").bind(id, c.get('orgId')),
  ]);
  const login = await first(c.env.DB, 'SELECT 1 AS x FROM staff s JOIN members m ON m.uid = s.uid AND m.org_id = s.org_id WHERE s.id = ?', id);
  return c.json({ ok: true, shiftsRemoved: gone!.meta.changes, tasksFreed: freed!.meta.changes, stillHasLogin: !!login });
});

// ── Staff QR codes ────────────────────────────────────────────────────────
/** What the QR holds: nothing personal, only an id and a secret that can be replaced. */
async function badgeFor(db: D1Database, orgId: string, staffId: string, fresh = false) {
  await db.prepare(`UPDATE staff SET badge_key = ? WHERE id = ? AND org_id = ? ${fresh ? '' : 'AND badge_key IS NULL'}`).bind(randomToken(9), staffId, orgId).run();
  const s = await first<{ id: string; name: string; title: string; badge_key: string; active: number }>(db, 'SELECT id, name, title, badge_key, active FROM staff WHERE id = ? AND org_id = ?', staffId, orgId);
  if (!s) throw notFound('Staff member');
  if (s.active !== 1) throw new ApiError(409, 'inactive_staff', `${s.name} no longer works here.`);
  return { staffId: s.id, name: s.name, title: s.title, code: `AFS.${s.id}.${s.badge_key}` };
}
hr.get('/staff/:id/badge', manage, async (c) => c.json(await badgeFor(c.env.DB, c.get('orgId'), c.req.param('id'))));
/** Every working person's card, for printing them all on one go. */
hr.get('/badges', manage, async (c) => {
  const orgId = c.get('orgId');
  const none = await all<{ id: string }>(c.env.DB, 'SELECT id FROM staff WHERE org_id = ? AND active = 1 AND badge_key IS NULL', orgId);
  if (none.length) await c.env.DB.batch(none.map((s) => c.env.DB.prepare('UPDATE staff SET badge_key = ? WHERE id = ? AND badge_key IS NULL').bind(randomToken(9), s.id)));
  const rows = await all<{ id: string; name: string; title: string; badge_key: string }>(c.env.DB, 'SELECT id, name, title, badge_key FROM staff WHERE org_id = ? AND active = 1 ORDER BY name', orgId);
  return c.json({ badges: rows.map((s) => ({ staffId: s.id, name: s.name, title: s.title, code: `AFS.${s.id}.${s.badge_key}` })) });
});
/** A lost or copied card: the old QR stops working at once. */
hr.post('/staff/:id/badge/new', manage, async (c) => {
  const b = await badgeFor(c.env.DB, c.get('orgId'), c.req.param('id'), true);
  await audit(c.env.DB, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'badge_new', entity: 'staff', entityId: b.staffId, summary: `Made a new QR code for ${b.name}` }).run();
  return c.json(b);
});
/** My own QR code, to show at the entrance. */
hr.get('/badge', requirePerm('self.service'), async (c) => {
  const st = await first<{ id: string }>(c.env.DB, 'SELECT id FROM staff WHERE org_id = ? AND uid = ? AND active = 1', c.get('orgId'), c.get('caller').uid);
  if (!st) throw new ApiError(409, 'not_staff', 'Ask your manager to link your app login to your staff profile.');
  return c.json(await badgeFor(c.env.DB, c.get('orgId'), st.id));
});

// ── Shifts ────────────────────────────────────────────────────────────────
/** The whole rota for managers and event teams; everyone else sees only their own shifts. */
hr.get('/shifts', requirePerm('self.service'), async (c) => {
  const from = dayParam(c.req.query('from'), todayIST());
  const to = dayParam(c.req.query('to'), addDays(from, 6));
  const everyone = has(c, 'hrms.manage') || has(c, 'events.view');
  const rows = await all(c.env.DB, `SELECT sh.id, sh.staff_id AS staffId, st.name AS staffName, sh.date, sh.start_time AS startTime, sh.end_time AS endTime, sh.booking_id AS bookingId, b.title AS bookingTitle, sh.role_note AS roleNote
    FROM shifts sh JOIN staff st ON st.id = sh.staff_id LEFT JOIN bookings b ON b.id = sh.booking_id WHERE sh.org_id = ? AND sh.date BETWEEN ? AND ? ${everyone ? '' : 'AND st.uid = ?'} ORDER BY sh.date, sh.start_time, st.name`, c.get('orgId'), from, to, ...(everyone ? [] : [c.get('caller').uid]));
  return c.json({ shifts: rows });
});

hr.post('/shifts', manage, async (c) => {
  const body = (await c.req.json()) as { shifts?: unknown };
  const adds = Array.isArray(body?.shifts) ? body.shifts.map((s) => parse(ShiftInput, s)) : [parse(ShiftInput, body)];
  const ids = [...new Set(adds.map((s) => s.staffId))];
  if (!adds.length || adds.length > 200) throw new ApiError(400, 'invalid', 'Add between 1 and 200 shifts at a time.');
  const orgId = c.get('orgId');
  const known = await all<{ id: string; name: string; active: number }>(c.env.DB, `SELECT id, name, active FROM staff WHERE org_id = ? AND id IN ${IN_LIST}`, orgId, list(ids));
  if (known.length !== ids.length) throw notFound('Staff member');
  const gone = known.find((k) => k.active !== 1);
  if (gone) throw new ApiError(409, 'inactive_staff', `${gone.name} no longer works here.`);
  const dates = adds.map((s) => s.date).sort();
  const [existing, leave] = await Promise.all([
    all<{ staff_id: string; date: string; start_time: string; end_time: string }>(c.env.DB, `SELECT staff_id, date, start_time, end_time FROM shifts WHERE org_id = ? AND date BETWEEN ? AND ? AND staff_id IN ${IN_LIST}`, orgId, dates[0], dates[dates.length - 1], list(ids)),
    all<{ staff_id: string; from_date: string; to_date: string }>(c.env.DB, `SELECT staff_id, from_date, to_date FROM leave_requests WHERE org_id = ? AND status = 'approved' AND from_date <= ? AND to_date >= ? AND staff_id IN ${IN_LIST}`, orgId, dates[dates.length - 1], dates[0], list(ids)),
  ]);
  // An end time at or before the start means the shift runs past midnight.
  const span = (s: { start: string; end: string }): [string, string] => [s.start, s.end <= s.start ? `${Number(s.end.slice(0, 2)) + 24}${s.end.slice(2)}` : s.end];
  const seen = existing.map((e) => ({ staffId: e.staff_id, date: e.date, start: e.start_time, end: e.end_time }));
  const warnings: string[] = [];
  for (const s of adds) {
    const name = known.find((k) => k.id === s.staffId)!.name;
    const [a, b] = span({ start: s.startTime, end: s.endTime });
    const clash = seen.find((x) => { const [p, q] = span(x); return x.staffId === s.staffId && x.date === s.date && a < q && p < b; });
    if (clash && clash.start === s.startTime && clash.end === s.endTime) throw new ApiError(409, 'duplicate_shift', `${name} already has this shift on ${s.date}.`);
    if (clash) warnings.push(`${name} also works ${clash.start}–${clash.end} on ${s.date}.`);
    if (leave.some((l) => l.staff_id === s.staffId && l.from_date <= s.date && l.to_date >= s.date)) warnings.push(`${name} is on leave on ${s.date}.`);
    seen.push({ staffId: s.staffId, date: s.date, start: s.startTime, end: s.endTime });
  }
  await c.env.DB.batch(adds.map((s) => c.env.DB.prepare('INSERT INTO shifts (id, org_id, staff_id, date, start_time, end_time, booking_id, role_note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(newId('sh'), c.get('orgId'), s.staffId, s.date, s.startTime, s.endTime, s.bookingId ?? null, s.roleNote)));
  return c.json({ added: adds.length, warnings }, 201);
});

hr.delete('/shifts/:id', manage, async (c) => {
  await c.env.DB.prepare('DELETE FROM shifts WHERE id = ? AND org_id = ?').bind(c.req.param('id'), c.get('orgId')).run();
  return c.json({ ok: true });
});

// ── Attendance ────────────────────────────────────────────────────────────
/** Manager's phone shows this code (refresh every ~30 s); staff type it on their own phone to check in or out. */
hr.get('/kiosk', manage, async (c) => {
  const secret = await kioskSecret(c.env.DB, c.get('orgId'));
  const w = Math.floor(Date.now() / WINDOW_MS);
  return c.json({ code: await codeFor(secret, w), expiresAt: new Date((w + 1) * WINDOW_MS).toISOString() });
});

/** Longest shift we expect: a check-in older than this was forgotten, not still running. */
const MAX_SHIFT_MS = 16 * 3_600_000;

/** Self check-in/out with the kiosk code. The app says which one it wants; night shifts end on the next date. */
hr.post('/checkin', requirePerm('self.service'), async (c) => {
  const { code, want } = parse(CheckInInput, await c.req.json());
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const st = await first<{ id: string; name: string }>(db, 'SELECT id, name FROM staff WHERE org_id = ? AND uid = ? AND active = 1', orgId, c.get('caller').uid);
  if (!st) throw new ApiError(409, 'not_staff', 'Ask your manager to link your app login to your staff profile.');
  const secret = await kioskSecret(db, orgId);
  const w = Math.floor(Date.now() / WINDOW_MS);
  if (code !== (await codeFor(secret, w)) && code !== (await codeFor(secret, w - 1))) throw new ApiError(400, 'invalid', 'Wrong or old code. Check the manager’s screen.', { fields: { code: 'Wrong or old code' } });
  return c.json(await punch(db, orgId, st, want));
});

/** The entrance phone reads a staff QR code: in, out, or back from a break. Works for people who have no phone. */
hr.post('/scan', manage, async (c) => {
  const { code } = parse(ScanInput, await c.req.json());
  const m = /^AFS\.([^.]+)\.([^.]+)$/.exec(code);
  if (!m) throw new ApiError(400, 'not_a_badge', 'This is not a staff QR code.');
  const st = await first<{ id: string; name: string; active: number; badge_key: string | null }>(c.env.DB, 'SELECT id, name, active, badge_key FROM staff WHERE id = ? AND org_id = ?', m[1], c.get('orgId'));
  if (!st || st.badge_key !== m[2]) throw new ApiError(400, 'old_badge', 'This QR code is old or from another property. Make a new one in Staff.');
  if (st.active !== 1) throw new ApiError(409, 'inactive_staff', `${st.name} no longer works here.`);
  return c.json(await punch(c.env.DB, c.get('orgId'), st, undefined, true));
});

/**
 * One tap or scan. `want` is what the person meant; a scan has no `want` and simply goes to the next step.
 * After a check-out the same day, coming back opens the day again and the gap is kept as a break.
 */
async function punch(db: D1Database, orgId: string, st: { id: string; name: string }, want?: 'in' | 'out', scan = false) {
  const today = todayIST();
  const at = nowIso();
  type Row = { date: string; check_in_at: string; check_out_at: string | null; status: string };
  const [cur, night] = await Promise.all([
    first<Row>(db, 'SELECT date, check_in_at, check_out_at, status FROM attendance WHERE staff_id = ? AND date = ?', st.id, today),
    first<Row>(db, "SELECT date, check_in_at, check_out_at, status FROM attendance WHERE staff_id = ? AND date = ? AND check_out_at IS NULL AND status IN ('present', 'half_day')", st.id, addDays(today, -1)),
  ]);
  const who = scan ? st.name : 'You';
  const checkOut = async (row: Row) => {
    if (want === 'in') throw new ApiError(409, 'already_in', 'You are already checked in.');
    // Two quick taps must not send someone home a second after they arrive.
    if (Date.now() - Date.parse(row.check_in_at) < 5 * 60_000) throw new ApiError(409, 'just_in', `${who} checked in a moment ago.`);
    await db.prepare('UPDATE attendance SET check_out_at = ? WHERE staff_id = ? AND date = ? AND check_out_at IS NULL').bind(at, st.id, row.date).run();
    return { action: 'out' as const, at, name: st.name };
  };
  if (!cur) {
    // Came on duty last evening and leaves after midnight: this tap closes that shift.
    if (night && want !== 'in' && Date.now() - Date.parse(night.check_in_at) < MAX_SHIFT_MS) return checkOut(night);
    if (want === 'out') throw new ApiError(409, 'not_in', 'You have not checked in today.');
    const r = await db.prepare("INSERT OR IGNORE INTO attendance (org_id, staff_id, date, check_in_at, method, status) VALUES (?, ?, ?, ?, 'kiosk', 'present')").bind(orgId, st.id, today, at).run();
    if (!r.meta.changes) throw new ApiError(409, 'just_in', `${who} checked in a moment ago.`);
    return { action: 'in' as const, at, name: st.name };
  }
  if (cur.status === 'leave' || cur.status === 'absent') {
    // HR marked them away, but here they are.
    await db.prepare("UPDATE attendance SET status = 'present', check_in_at = ?, check_out_at = NULL, method = 'kiosk', break_minutes = 0 WHERE staff_id = ? AND date = ?").bind(at, st.id, today).run();
    return { action: 'in' as const, at, name: st.name };
  }
  if (cur.check_out_at) {
    if (!scan && want !== 'in') throw new ApiError(409, 'done_today', 'You already checked out today. Ask HR if this is a mistake.');
    const gap = Math.round((Date.now() - Date.parse(cur.check_out_at)) / 60_000);
    if (scan && gap < 5) throw new ApiError(409, 'just_out', `${who} checked out a moment ago.`);
    const r = await db.prepare('UPDATE attendance SET check_out_at = NULL, break_minutes = break_minutes + ? WHERE staff_id = ? AND date = ? AND check_out_at = ?').bind(Math.max(0, gap), st.id, today, cur.check_out_at).run();
    if (!r.meta.changes) throw new ApiError(409, 'just_in', `${who} checked in a moment ago.`);
    return { action: 'in' as const, at, name: st.name, back: true };
  }
  return checkOut(cur);
}

/** One day's register: every active person with their status (missing = not marked yet). */
hr.get('/attendance', manage, async (c) => {
  const date = dayParam(c.req.query('date'), todayIST());
  // Someone who left the job still appears on the days they worked.
  const rows = await all<Record<string, unknown> & { checkInAt: string | null; shiftStart: string | null }>(c.env.DB, `SELECT st.id AS staffId, st.name, st.title, a.status, a.method, a.note, a.break_minutes AS breakMinutes,
      (SELECT MIN(sh.start_time) FROM shifts sh WHERE sh.staff_id = st.id AND sh.date = ?) AS shiftStart,
      CASE WHEN a.status IN ('present', 'half_day') THEN a.check_in_at END AS checkInAt, CASE WHEN a.status IN ('present', 'half_day') THEN a.check_out_at END AS checkOutAt,
      (SELECT l.kind FROM leave_requests l WHERE l.staff_id = st.id AND l.status = 'approved' AND ? BETWEEN l.from_date AND l.to_date LIMIT 1) AS onLeave
    FROM staff st LEFT JOIN attendance a ON a.staff_id = st.id AND a.date = ? WHERE st.org_id = ? AND (st.active = 1 OR a.status IS NOT NULL) ORDER BY st.name`, date, date, date, c.get('orgId'));
  return c.json({ date, register: rows.map((r) => ({ ...r, lateMinutes: r.checkInAt ? lateMinutes(r.checkInAt, r.shiftStart) : 0 })) });
});

/** Manual mark by HR (present / half day / leave / absent), with times when a check-in or check-out was missed. Keeps kiosk times otherwise. */
hr.post('/attendance', manage, async (c) => {
  const m = parse(MarkInput, await c.req.json());
  const s = await first<{ name: string }>(c.env.DB, 'SELECT name FROM staff WHERE id = ? AND org_id = ?', m.staffId, c.get('orgId'));
  if (!s) throw notFound('Staff member');
  const works = m.status === 'present' || m.status === 'half_day';
  const today = todayIST();
  if (works && m.date > today) throw new ApiError(400, 'invalid', 'You cannot mark someone present for a day that has not come yet.', { fields: { date: 'In the future' } });
  const was = await first<{ check_in_at: string; check_out_at: string | null; status: string }>(c.env.DB, 'SELECT check_in_at, check_out_at, status FROM attendance WHERE staff_id = ? AND date = ?', m.staffId, m.date);
  const hadTimes = was && (was.status === 'present' || was.status === 'half_day');
  // Without times given: keep the real ones, else now for today and 9 in the morning for a past day.
  const inAt = works && m.inTime ? istAt(m.date, m.inTime) : hadTimes ? was.check_in_at : m.date === today ? nowIso() : istAt(m.date, '09:00');
  let outAt = works && m.outTime ? istAt(m.date, m.outTime) : works && hadTimes ? was.check_out_at : null;
  if (works && m.outTime && outAt! <= inAt) outAt = istAt(addDays(m.date, 1), m.outTime);
  if (works && m.outTime && outAt! > nowIso()) throw new ApiError(400, 'invalid', 'The out time has not come yet.', { fields: { outTime: 'In the future' } });
  await c.env.DB.batch([
    c.env.DB.prepare(`INSERT INTO attendance (org_id, staff_id, date, check_in_at, check_out_at, method, status, note) VALUES (?, ?, ?, ?, ?, 'manual', ?, ?)
      ON CONFLICT (staff_id, date) DO UPDATE SET status = excluded.status, note = excluded.note, check_in_at = excluded.check_in_at, check_out_at = excluded.check_out_at`).bind(c.get('orgId'), m.staffId, m.date, inAt, outAt, m.status, m.note),
    audit(c.env.DB, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: `attendance_${m.status}`, entity: 'staff', entityId: m.staffId, summary: `Marked ${s.name} ${m.status.replace('_', ' ')} for ${m.date}` }),
  ]);
  return c.json({ ok: true });
});

/** Payroll for a month: paid days, hours and pay per person; `?format=csv` for Excel. Needs money access or HR. */
hr.get('/payroll', manage, async (c) => {
  const month = c.req.query('month') ?? todayIST().slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new ApiError(400, 'invalid', 'Month must be YYYY-MM.');
  const p = await payrollFor(c.env.DB, c.get('orgId'), month);
  if (c.req.query('format') === 'csv') return c.json({ month, csv: toCsv(payrollTable(p.rows)) });
  return c.json({ month, ...p });
});

export const payrollTable = (rows: Awaited<ReturnType<typeof payrollFor>>['rows']): (string | number)[][] => [
  ['Name', 'Role', 'Pay type', 'Rate (Rs)', 'Present', 'Half days', 'Leave', 'Paid days', 'Hours', 'Late days', 'Extra hours', 'No check-out', 'Pay (Rs)', 'Advance (Rs)', 'To pay (Rs)', 'Advance left over (Rs)'],
  ...rows.map((r) => [r.name, r.title, r.payType, r.ratePaise / 100, r.present, r.halfDays, r.leave, r.paidDays, r.hours, r.lateDays, r.extraHours, r.missingOut, r.payPaise / 100, r.advancePaise / 100, r.netPaise / 100, r.carryPaise / 100]),
];

/** The one place pay is worked out: the payroll page, its CSV and the Excel export all use it. */
export async function payrollFor(db: D1Database, orgId: string, month: string) {
  const { from, to } = monthRange(month);
  const org = await first<{ work_days: number }>(db, 'SELECT work_days FROM orgs WHERE id = ?', orgId);
  const staff = await all<{ id: string; name: string; title: string; pay_type: PayType; rate_paise: number; active: number }>(db, 'SELECT id, name, title, pay_type, rate_paise, active FROM staff WHERE org_id = ? ORDER BY name', orgId);
  const att = await all<{ staff_id: string; date: string; check_in_at: string; check_out_at: string | null; break_minutes: number; status: AttendanceDay['status'] }>(db, 'SELECT staff_id, date, check_in_at, check_out_at, break_minutes, status FROM attendance WHERE org_id = ? AND date BETWEEN ? AND ?', orgId, from, to);
  const leaves = await all<{ staff_id: string; from_date: string; to_date: string; kind: string }>(db, "SELECT staff_id, from_date, to_date, kind FROM leave_requests WHERE org_id = ? AND status = 'approved' AND from_date <= ? AND to_date >= ?", orgId, to, from);
  const plan = await all<{ staff_id: string; date: string; start_time: string; end_time: string }>(db, 'SELECT staff_id, date, start_time, end_time FROM shifts WHERE org_id = ? AND date BETWEEN ? AND ? ORDER BY start_time', orgId, from, to);
  const adv = await all<{ staff_id: string; total: number }>(db, "SELECT staff_id, SUM(amount_paise) AS total FROM salary_advances WHERE org_id = ? AND deduct_month = ? AND status = 'approved' GROUP BY staff_id", orgId, month);
  const rows = staff
    .map((s) => {
      const days: AttendanceDay[] = att.filter((a) => a.staff_id === s.id).map((a) => ({ date: a.date, checkInAt: a.check_in_at, checkOutAt: a.check_out_at ?? undefined, breakMinutes: a.break_minutes, status: a.status }));
      // Late days and hours beyond the planned shift are shown, never taken from or added to pay by themselves: that is the owner's call.
      let lateDays = 0;
      let extra = 0;
      for (const d of days) {
        const mine = plan.filter((x) => x.staff_id === s.id && x.date === d.date);
        if (!mine.length || (d.status !== 'present' && d.status !== 'half_day')) continue;
        if (lateMinutes(d.checkInAt, mine[0]!.start_time)) lateDays++;
        extra += Math.max(0, hoursWorked(d) - mine.reduce((h, x) => h + shiftHours(x.start_time, x.end_time), 0));
      }
      // Approved leave reaches payroll by itself. If the person worked that day after all, the work counts, not the leave.
      for (const l of leaves.filter((x) => x.staff_id === s.id)) {
        for (let d = l.from_date > from ? l.from_date : from; d <= l.to_date && d <= to; d = addDays(d, 1)) {
          const day = days.find((x) => x.date === d);
          const paidLeave = PAID_LEAVE.includes(l.kind);
          if (!day) days.push({ date: d, checkInAt: '', status: 'leave', paidLeave });
          else if (day.status === 'leave') day.paidLeave = paidLeave;
        }
      }
      const pay = payFor({ payType: s.pay_type, ratePaise: s.rate_paise, days, workDays: org?.work_days ?? 26 });
      const advancePaise = adv.find((a) => a.staff_id === s.id)?.total ?? 0;
      // Gross pay stays in `payPaise`; the advance comes off what is handed over this month.
      return { staffId: s.id, name: s.name, title: s.title, payType: s.pay_type, ratePaise: s.rate_paise, ...pay, lateDays, extraHours: Math.round(extra * 10) / 10, active: s.active === 1, advancePaise, netPaise: Math.max(0, pay.payPaise - advancePaise), carryPaise: Math.max(0, advancePaise - pay.payPaise) };
    })
    .filter((r) => r.present + r.halfDays + r.leave > 0 || r.advancePaise > 0 || (r.active && r.payType === 'monthly'));
  const totalPaise = rows.reduce((s, r) => s + r.payPaise, 0);
  const netTotalPaise = rows.reduce((s, r) => s + r.netPaise, 0);
  return { workDays: org?.work_days ?? 26, rows, totalPaise, netTotalPaise };
}

// ── Tasks ─────────────────────────────────────────────────────────────────
hr.get('/tasks', requirePerm('self.service'), async (c) => {
  const mine = c.req.query('mine') === '1' || !has(c, 'hrms.manage');
  const status = c.req.query('status') === 'done' ? 'done' : 'open';
  const args: unknown[] = [c.get('orgId'), status];
  let sql = `SELECT t.id, t.title, t.booking_id AS bookingId, b.title AS bookingTitle, t.staff_id AS staffId, st.name AS staffName, t.due_date AS dueDate, t.status, t.done_at AS doneAt
    FROM tasks t LEFT JOIN staff st ON st.id = t.staff_id LEFT JOIN bookings b ON b.id = t.booking_id WHERE t.org_id = ? AND t.status = ?`;
  if (mine) {
    // People who hand out work also see what they handed out.
    sql += ' AND (st.uid = ? OR t.created_by = ?)';
    args.push(c.get('caller').uid, c.get('caller').uid);
  }
  sql += ' ORDER BY t.due_date IS NULL, t.due_date, t.created_at LIMIT 300';
  return c.json({ tasks: await all(c.env.DB, sql, ...args) });
});

hr.post('/tasks', requireAny('hrms.manage', 'crm.manage'), async (c) => {
  const t = parse(TaskInput, await c.req.json());
  if (t.staffId && !(await first(c.env.DB, 'SELECT 1 AS x FROM staff WHERE id = ? AND org_id = ? AND active = 1', t.staffId, c.get('orgId')))) throw notFound('Staff member');
  if (t.bookingId && !(await first(c.env.DB, 'SELECT 1 AS x FROM bookings WHERE id = ? AND org_id = ?', t.bookingId, c.get('orgId')))) throw notFound('Booking');
  const id = newId('tk');
  await c.env.DB.prepare('INSERT INTO tasks (id, org_id, title, booking_id, staff_id, due_date, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, c.get('orgId'), t.title, t.bookingId ?? null, t.staffId ?? null, t.dueDate ?? null, c.get('caller').uid, nowIso()).run();
  return c.json({ id }, 201);
});

/** Done / reopen. Staff can only close their own tasks. */
hr.post('/tasks/:id/:action{done|open}', requirePerm('self.service'), async (c) => {
  const t = await first<{ id: string; uid: string | null }>(c.env.DB, 'SELECT t.id, st.uid FROM tasks t LEFT JOIN staff st ON st.id = t.staff_id WHERE t.id = ? AND t.org_id = ?', c.req.param('id'), c.get('orgId'));
  if (!t) throw notFound('Task');
  if (!has(c, 'hrms.manage') && !has(c, 'crm.manage') && t.uid !== c.get('caller').uid) throw new ApiError(403, 'forbidden', 'This task is not yours.');
  const done = c.req.param('action') === 'done';
  await c.env.DB.prepare('UPDATE tasks SET status = ?, done_at = ? WHERE id = ?').bind(done ? 'done' : 'open', done ? nowIso() : null, t.id).run();
  return c.json({ ok: true });
});

/** "My day" for any team member: my staff profile, today's attendance, this week's shifts and my open tasks. */
hr.get('/me', requirePerm('self.service'), async (c) => {
  const db = c.env.DB;
  const st = await first<{ id: string; name: string; title: string }>(db, 'SELECT id, name, title FROM staff WHERE org_id = ? AND uid = ? AND active = 1', c.get('orgId'), c.get('caller').uid);
  if (!st) return c.json({ staff: null, today: null, shifts: [], tasks: [] });
  const today = todayIST();
  const [att, night, leave, shifts, tasks] = await Promise.all([
    first<{ status: string; checkInAt: string; checkOutAt: string | null }>(db, 'SELECT status, check_in_at AS checkInAt, check_out_at AS checkOutAt FROM attendance WHERE staff_id = ? AND date = ?', st.id, today),
    first<{ status: string; checkInAt: string; checkOutAt: string | null }>(db, "SELECT status, check_in_at AS checkInAt, check_out_at AS checkOutAt FROM attendance WHERE staff_id = ? AND date = ? AND check_out_at IS NULL AND status IN ('present', 'half_day') AND check_in_at > ?", st.id, addDays(today, -1), new Date(Date.now() - MAX_SHIFT_MS).toISOString()),
    first<{ kind: string; toDate: string }>(db, "SELECT kind, to_date AS toDate FROM leave_requests WHERE staff_id = ? AND status = 'approved' AND ? BETWEEN from_date AND to_date", st.id, today),
    all(db, 'SELECT sh.id, sh.date, sh.start_time AS startTime, sh.end_time AS endTime, b.title AS bookingTitle, sh.role_note AS roleNote FROM shifts sh LEFT JOIN bookings b ON b.id = sh.booking_id WHERE sh.staff_id = ? AND sh.date BETWEEN ? AND ? ORDER BY sh.date, sh.start_time', st.id, today, addDays(today, 6)),
    all(db, "SELECT id, title, due_date AS dueDate FROM tasks WHERE staff_id = ? AND status = 'open' ORDER BY due_date IS NULL, due_date", st.id),
  ]);
  // `next` is what one tap on the check-in button should do.
  const cur = att ?? night;
  const working = cur && (cur.status === 'present' || cur.status === 'half_day');
  const next = !working ? 'in' : cur.checkOutAt ? 'done' : 'out';
  return c.json({ staff: st, today: cur, next, leave, shifts, tasks });
});
