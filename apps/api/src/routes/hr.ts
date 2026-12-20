import { Hono } from 'hono';
import {
  CheckInInput, MarkInput, ShiftInput, StaffInput, StaffUpdate, TaskInput, addDays, monthRange, payFor, toCsv, todayIST,
  type AttendanceDay, type PayType,
} from '@atithi/shared';
import type { AppEnv } from '../env';
import { all, audit, first, newId, nowIso } from '../lib/db';
import { ApiError, notFound, parse, parsePatch } from '../lib/errors';
import { requireOrg, requirePerm, has } from '../middleware/auth';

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
  if (s.uid && !(await first(c.env.DB, 'SELECT 1 AS x FROM members WHERE org_id = ? AND uid = ?', c.get('orgId'), s.uid))) throw new ApiError(400, 'invalid', 'That app user is not in your team.', { fields: { uid: 'Not a team member' } });
  const id = newId('st');
  await c.env.DB.prepare('INSERT INTO staff (id, org_id, uid, name, phone, title, pay_type, rate_paise, joined_on, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, c.get('orgId'), s.uid ?? null, s.name, s.phone || null, s.title, s.payType, s.ratePaise, s.joinedOn ?? null, nowIso()).run();
  return c.json({ id }, 201);
});

hr.patch('/staff/:id', manage, async (c) => {
  const u = parsePatch(StaffUpdate, await c.req.json());
  const cols: Record<string, unknown> = { name: u.name, phone: u.phone, title: u.title, pay_type: u.payType, rate_paise: u.ratePaise, joined_on: u.joinedOn, uid: u.uid, active: u.active === undefined ? undefined : u.active ? 1 : 0 };
  const set = Object.entries(cols).filter(([, v]) => v !== undefined);
  if (!set.length) return c.json({ ok: true });
  const r = await c.env.DB.prepare(`UPDATE staff SET ${set.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ? AND org_id = ?`).bind(...set.map(([, v]) => v), c.req.param('id'), c.get('orgId')).run();
  if (!r.meta.changes) throw notFound('Staff member');
  return c.json({ ok: true });
});

// ── Shifts ────────────────────────────────────────────────────────────────
hr.get('/shifts', requirePerm('events.view'), async (c) => {
  const from = c.req.query('from') ?? todayIST();
  const to = c.req.query('to') ?? addDays(from, 6);
  const rows = await all(c.env.DB, `SELECT sh.id, sh.staff_id AS staffId, st.name AS staffName, sh.date, sh.start_time AS startTime, sh.end_time AS endTime, sh.booking_id AS bookingId, b.title AS bookingTitle, sh.role_note AS roleNote
    FROM shifts sh JOIN staff st ON st.id = sh.staff_id LEFT JOIN bookings b ON b.id = sh.booking_id WHERE sh.org_id = ? AND sh.date BETWEEN ? AND ? ORDER BY sh.date, sh.start_time, st.name`, c.get('orgId'), from, to);
  return c.json({ shifts: rows });
});

hr.post('/shifts', manage, async (c) => {
  const body = (await c.req.json()) as { shifts?: unknown };
  const list = Array.isArray(body?.shifts) ? body.shifts.map((s) => parse(ShiftInput, s)) : [parse(ShiftInput, body)];
  const ids = [...new Set(list.map((s) => s.staffId))];
  const known = await all<{ id: string }>(c.env.DB, `SELECT id FROM staff WHERE org_id = ? AND id IN (${ids.map(() => '?').join(',')})`, c.get('orgId'), ...ids);
  if (known.length !== ids.length) throw notFound('Staff member');
  await c.env.DB.batch(list.map((s) => c.env.DB.prepare('INSERT INTO shifts (id, org_id, staff_id, date, start_time, end_time, booking_id, role_note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(newId('sh'), c.get('orgId'), s.staffId, s.date, s.startTime, s.endTime, s.bookingId ?? null, s.roleNote)));
  return c.json({ added: list.length }, 201);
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

/** Self check-in/out with the kiosk code. First tap of the day checks in, the next one checks out. */
hr.post('/checkin', requirePerm('self.service'), async (c) => {
  const { code } = parse(CheckInInput, await c.req.json());
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const st = await first<{ id: string; name: string }>(db, 'SELECT id, name FROM staff WHERE org_id = ? AND uid = ? AND active = 1', orgId, c.get('caller').uid);
  if (!st) throw new ApiError(409, 'not_staff', 'Ask your manager to link your app login to your staff profile.');
  const secret = await kioskSecret(db, orgId);
  const w = Math.floor(Date.now() / WINDOW_MS);
  if (code !== (await codeFor(secret, w)) && code !== (await codeFor(secret, w - 1))) throw new ApiError(400, 'invalid', 'Wrong or old code. Check the manager’s screen.', { fields: { code: 'Wrong or old code' } });
  const today = todayIST();
  const at = nowIso();
  const cur = await first<{ check_out_at: string | null }>(db, 'SELECT check_out_at FROM attendance WHERE staff_id = ? AND date = ?', st.id, today);
  if (!cur) {
    await db.prepare("INSERT INTO attendance (org_id, staff_id, date, check_in_at, method, status) VALUES (?, ?, ?, ?, 'kiosk', 'present')").bind(orgId, st.id, today, at).run();
    return c.json({ action: 'in', at, name: st.name });
  }
  if (cur.check_out_at) throw new ApiError(409, 'done_today', 'You already checked out today.');
  await db.prepare('UPDATE attendance SET check_out_at = ? WHERE staff_id = ? AND date = ?').bind(at, st.id, today).run();
  return c.json({ action: 'out', at, name: st.name });
});

/** One day's register: every active person with their status (missing = not marked yet). */
hr.get('/attendance', manage, async (c) => {
  const date = c.req.query('date') ?? todayIST();
  const rows = await all(c.env.DB, `SELECT st.id AS staffId, st.name, st.title, a.status, a.check_in_at AS checkInAt, a.check_out_at AS checkOutAt, a.method, a.note
    FROM staff st LEFT JOIN attendance a ON a.staff_id = st.id AND a.date = ? WHERE st.org_id = ? AND st.active = 1 ORDER BY st.name`, date, c.get('orgId'));
  return c.json({ date, register: rows });
});

/** Manual mark by HR (present / half day / leave / absent). Keeps kiosk times when they exist. */
hr.post('/attendance', manage, async (c) => {
  const m = parse(MarkInput, await c.req.json());
  if (!(await first(c.env.DB, 'SELECT 1 AS x FROM staff WHERE id = ? AND org_id = ?', m.staffId, c.get('orgId')))) throw notFound('Staff member');
  await c.env.DB.batch([
    c.env.DB.prepare(`INSERT INTO attendance (org_id, staff_id, date, check_in_at, method, status, note) VALUES (?, ?, ?, ?, 'manual', ?, ?)
      ON CONFLICT (staff_id, date) DO UPDATE SET status = excluded.status, note = excluded.note`).bind(c.get('orgId'), m.staffId, m.date, nowIso(), m.status, m.note),
    audit(c.env.DB, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: `attendance_${m.status}`, entity: 'staff', entityId: m.staffId }),
  ]);
  return c.json({ ok: true });
});

/** Payroll for a month: paid days, hours and pay per person; `?format=csv` for Excel. Needs money access or HR. */
hr.get('/payroll', manage, async (c) => {
  const month = c.req.query('month') ?? todayIST().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) throw new ApiError(400, 'invalid', 'Month must be YYYY-MM.');
  const { from, to } = monthRange(month);
  const org = await first<{ work_days: number }>(c.env.DB, 'SELECT work_days FROM orgs WHERE id = ?', c.get('orgId'));
  const staff = await all<{ id: string; name: string; title: string; pay_type: PayType; rate_paise: number }>(c.env.DB, 'SELECT id, name, title, pay_type, rate_paise FROM staff WHERE org_id = ? ORDER BY name', c.get('orgId'));
  const att = await all<{ staff_id: string; date: string; check_in_at: string; check_out_at: string | null; status: AttendanceDay['status'] }>(c.env.DB, 'SELECT staff_id, date, check_in_at, check_out_at, status FROM attendance WHERE org_id = ? AND date BETWEEN ? AND ?', c.get('orgId'), from, to);
  const adv = await all<{ staff_id: string; total: number }>(c.env.DB, "SELECT staff_id, SUM(amount_paise) AS total FROM salary_advances WHERE org_id = ? AND deduct_month = ? AND status = 'approved' GROUP BY staff_id", c.get('orgId'), month);
  const rows = staff
    .map((s) => {
      const days = att.filter((a) => a.staff_id === s.id).map((a) => ({ date: a.date, checkInAt: a.check_in_at, checkOutAt: a.check_out_at ?? undefined, status: a.status }));
      const pay = payFor({ payType: s.pay_type, ratePaise: s.rate_paise, days, workDays: org?.work_days ?? 26 });
      const advancePaise = adv.find((a) => a.staff_id === s.id)?.total ?? 0;
      // Gross pay stays in `payPaise`; the advance comes off what is handed over this month.
      return { staffId: s.id, name: s.name, title: s.title, payType: s.pay_type, ratePaise: s.rate_paise, ...pay, advancePaise, netPaise: Math.max(0, pay.payPaise - advancePaise) };
    })
    .filter((r) => r.present + r.halfDays + r.leave > 0 || r.payType === 'monthly');
  const totalPaise = rows.reduce((s, r) => s + r.payPaise, 0);
  const netTotalPaise = rows.reduce((s, r) => s + r.netPaise, 0);
  if (c.req.query('format') === 'csv') {
    const csv = toCsv([['Name', 'Role', 'Pay type', 'Rate (Rs)', 'Present', 'Half days', 'Leave', 'Paid days', 'Hours', 'Pay (Rs)', 'Advance (Rs)', 'To pay (Rs)'], ...rows.map((r) => [r.name, r.title, r.payType, r.ratePaise / 100, r.present, r.halfDays, r.leave, r.paidDays, r.hours, r.payPaise / 100, r.advancePaise / 100, r.netPaise / 100])]);
    return c.json({ month, csv });
  }
  return c.json({ month, workDays: org?.work_days ?? 26, rows, totalPaise, netTotalPaise });
});

// ── Tasks ─────────────────────────────────────────────────────────────────
hr.get('/tasks', requirePerm('self.service'), async (c) => {
  const mine = c.req.query('mine') === '1' || !has(c, 'hrms.manage');
  const status = c.req.query('status') === 'done' ? 'done' : 'open';
  const args: unknown[] = [c.get('orgId'), status];
  let sql = `SELECT t.id, t.title, t.booking_id AS bookingId, b.title AS bookingTitle, t.staff_id AS staffId, st.name AS staffName, t.due_date AS dueDate, t.status, t.done_at AS doneAt
    FROM tasks t LEFT JOIN staff st ON st.id = t.staff_id LEFT JOIN bookings b ON b.id = t.booking_id WHERE t.org_id = ? AND t.status = ?`;
  if (mine) {
    sql += ' AND st.uid = ?';
    args.push(c.get('caller').uid);
  }
  sql += ' ORDER BY t.due_date IS NULL, t.due_date, t.created_at LIMIT 300';
  return c.json({ tasks: await all(c.env.DB, sql, ...args) });
});

hr.post('/tasks', requirePerm('events.view'), async (c) => {
  if (!has(c, 'hrms.manage') && !has(c, 'crm.manage')) throw new ApiError(403, 'forbidden', 'Your role cannot do this.');
  const t = parse(TaskInput, await c.req.json());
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
  const [att, shifts, tasks] = await Promise.all([
    first(db, 'SELECT status, check_in_at AS checkInAt, check_out_at AS checkOutAt FROM attendance WHERE staff_id = ? AND date = ?', st.id, today),
    all(db, 'SELECT sh.id, sh.date, sh.start_time AS startTime, sh.end_time AS endTime, b.title AS bookingTitle, sh.role_note AS roleNote FROM shifts sh LEFT JOIN bookings b ON b.id = sh.booking_id WHERE sh.staff_id = ? AND sh.date BETWEEN ? AND ? ORDER BY sh.date, sh.start_time', st.id, today, addDays(today, 6)),
    all(db, "SELECT id, title, due_date AS dueDate FROM tasks WHERE staff_id = ? AND status = 'open' ORDER BY due_date IS NULL, due_date", st.id),
  ]);
  return c.json({ staff: st, today: att, shifts, tasks });
});
