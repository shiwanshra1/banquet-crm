import { Hono } from 'hono';
import {
  AdvanceInput, DecideInput, ExpenseInput, HandoverInput, LeaveInput, PinInput, StaffExtra, addDays, daysBetween, todayIST,
} from '@atithi/shared';
import type { AppEnv } from '../env';
import { all, audit, first, istDayRange, newId, nowIso, setClause } from '../lib/db';
import { ApiError, notFound, parse, parsePatch } from '../lib/errors';
import { actingStaff, has, pinHash, requireAny, requireOrg, requirePerm } from '../middleware/auth';

/**
 * Phase 3 team visibility: departments and assignments, the live staff board, leave, salary
 * advances, shift handover notes, petty cash, the approvals inbox and the activity feed.
 * No location tracking of any kind.
 */
export const team = new Hono<AppEnv>();
team.use('*', requireOrg);
const manage = requirePerm('hrms.manage');
const approver = requirePerm('approvals.manage');

// ── Departments, assignments, PIN ─────────────────────────────────────────
team.patch('/staff/:id', manage, async (c) => {
  const u = parsePatch(StaffExtra, await c.req.json());
  if (u.outletId && !(await first(c.env.DB, 'SELECT 1 AS x FROM outlets WHERE id = ? AND org_id = ?', u.outletId, c.get('orgId')))) throw notFound('Outlet');
  const sc = setClause({ department: u.department, outlet_id: u.outletId, assignment: u.assignment });
  if (!sc) return c.json({ ok: true });
  const r = await c.env.DB.prepare(`UPDATE staff SET ${sc.sql} WHERE id = ? AND org_id = ?`).bind(...sc.args, c.req.param('id'), c.get('orgId')).run();
  if (!r.meta.changes) throw notFound('Staff member');
  return c.json({ ok: true });
});

/** Set or change the 4-digit PIN used on the shared front-desk phone. HR sets anyone's; staff set their own. */
team.put('/staff/:id/pin', requireAny('hrms.manage', 'self.service'), async (c) => {
  const { pin } = parse(PinInput, await c.req.json());
  const id = c.req.param('id');
  const s = await first<{ uid: string | null }>(c.env.DB, 'SELECT uid FROM staff WHERE id = ? AND org_id = ?', id, c.get('orgId'));
  if (!s) throw notFound('Staff member');
  if (!has(c, 'hrms.manage') && s.uid !== c.get('caller').uid) throw new ApiError(403, 'forbidden', 'You can only set your own PIN.');
  await c.env.DB.prepare('UPDATE staff SET pin_hash = ?, pin_fails = 0, pin_locked_until = NULL WHERE id = ?').bind(await pinHash(c.get('orgId'), id, pin), id).run();
  return c.json({ ok: true });
});

/** Names for the "who are you?" picker on a shared phone (no money, no phone numbers). */
team.get('/pin-staff', async (c) => {
  const rows = await all(c.env.DB, "SELECT id, name, department FROM staff WHERE org_id = ? AND active = 1 AND pin_hash IS NOT NULL ORDER BY name", c.get('orgId'));
  return c.json({ staff: rows });
});
team.post('/pin-check', async (c) => {
  const staffId = await actingStaff(c);
  if (!staffId) throw new ApiError(400, 'invalid', 'Send the PIN.');
  const s = await first<{ name: string }>(c.env.DB, 'SELECT name FROM staff WHERE id = ?', staffId);
  return c.json({ ok: true, staffId, name: s?.name });
});

// ── Live staff board + performance ────────────────────────────────────────
team.get('/board', requireAny('hrms.manage', 'reports.view', 'approvals.manage'), async (c) => {
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const today = todayIST();
  const { start, end } = istDayRange(today);
  const since = addDays(today, -30);
  const [leave, staff, att, tasks, shifts, enq, done30, present30] = await Promise.all([
    all<{ staff_id: string }>(db, "SELECT staff_id FROM leave_requests WHERE org_id = ? AND status = 'approved' AND ? BETWEEN from_date AND to_date", orgId, today),
    all<{ id: string; uid: string | null; name: string; title: string; department: string; outlet_id: string | null; assignment: string }>(db, 'SELECT id, uid, name, title, department, outlet_id, assignment FROM staff WHERE org_id = ? AND active = 1 ORDER BY department, name', orgId),
    all<{ staff_id: string; check_in_at: string; check_out_at: string | null; status: string }>(db, 'SELECT staff_id, check_in_at, check_out_at, status FROM attendance WHERE org_id = ? AND (date = ? OR (date = ? AND check_out_at IS NULL AND check_in_at > ?)) ORDER BY date DESC', orgId, today, addDays(today, -1), new Date(Date.now() - 16 * 3_600_000).toISOString()),
    all<{ staff_id: string; open: number; done: number }>(db, "SELECT staff_id, SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open, SUM(CASE WHEN status = 'done' AND done_at >= ? AND done_at < ? THEN 1 ELSE 0 END) AS done FROM tasks WHERE org_id = ? AND staff_id IS NOT NULL GROUP BY staff_id", start, end, orgId),
    all<{ staff_id: string; start_time: string; end_time: string }>(db, 'SELECT staff_id, start_time, end_time FROM shifts WHERE org_id = ? AND date = ?', orgId, today),
    all<{ by_staff_id: string | null; by_uid: string; n: number }>(db, 'SELECT by_staff_id, by_uid, COUNT(*) AS n FROM enquiries WHERE org_id = ? AND created_at >= ? AND voided_reason IS NULL GROUP BY by_staff_id, by_uid', orgId, `${since}T00:00:00Z`),
    all<{ staff_id: string; n: number }>(db, "SELECT staff_id, COUNT(*) AS n FROM tasks WHERE org_id = ? AND status = 'done' AND done_at >= ? GROUP BY staff_id", orgId, `${since}T00:00:00Z`),
    all<{ staff_id: string; n: number }>(db, "SELECT staff_id, COUNT(*) AS n FROM attendance WHERE org_id = ? AND date >= ? AND status IN ('present', 'half_day') GROUP BY staff_id", orgId, since),
  ]);
  const board = staff.map((s) => {
    const a = att.find((x) => x.staff_id === s.id);
    const t = tasks.find((x) => x.staff_id === s.id);
    const sh = shifts.find((x) => x.staff_id === s.id);
    const away = a ? a.status === 'leave' || a.status === 'absent' : leave.some((l) => l.staff_id === s.id);
    const state = away ? (a?.status === 'absent' ? 'absent' : 'leave') : !a ? (sh ? 'not_in' : 'off') : a.check_out_at ? 'left' : 'in';
    const enquiries = enq.filter((e) => e.by_staff_id === s.id || (!e.by_staff_id && s.uid && e.by_uid === s.uid)).reduce((n, e) => n + e.n, 0);
    return {
      id: s.id, name: s.name, title: s.title, department: s.department || 'other', outletId: s.outlet_id, assignment: s.assignment,
      state, inAt: away ? undefined : a?.check_in_at, outAt: away ? undefined : (a?.check_out_at ?? undefined), shift: sh ? `${sh.start_time}–${sh.end_time}` : undefined,
      openTasks: t?.open ?? 0, doneToday: t?.done ?? 0,
      last30: { daysPresent: present30.find((x) => x.staff_id === s.id)?.n ?? 0, tasksDone: done30.find((x) => x.staff_id === s.id)?.n ?? 0, enquiries },
    };
  });
  const byDept: Record<string, { total: number; in: number }> = {};
  for (const b of board) {
    const d = (byDept[b.department] ??= { total: 0, in: 0 });
    d.total++;
    if (b.state === 'in') d.in++;
  }
  return c.json({ date: today, board, byDept, summary: { total: board.length, in: board.filter((b) => b.state === 'in').length, notIn: board.filter((b) => b.state === 'not_in').length } });
});

// ── Approvals inbox ───────────────────────────────────────────────────────
function createApproval(db: D1Database, p: { orgId: string; kind: string; title: string; amountPaise?: number | null; refId: string; by: string }) {
  const id = newId('ap');
  return { id, stmt: db.prepare('INSERT INTO approvals (id, org_id, kind, title, amount_paise, ref_id, requested_by, requested_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, p.orgId, p.kind, p.title, p.amountPaise ?? null, p.refId, p.by, nowIso()) };
}
export { createApproval };

team.get('/approvals', approver, async (c) => {
  const status = c.req.query('status') ?? 'pending';
  const rows = await all(c.env.DB, `SELECT a.id, a.kind, a.title, a.amount_paise AS amountPaise, a.ref_id AS refId, a.status, a.requested_at AS requestedAt, a.decided_at AS decidedAt, a.decision_note AS decisionNote, u.name AS requestedBy
    FROM approvals a LEFT JOIN users u ON u.uid = a.requested_by WHERE a.org_id = ? AND a.status = ? ORDER BY a.requested_at DESC LIMIT 200`, c.get('orgId'), status);
  const joins = status === 'pending' ? await first<{ n: number }>(c.env.DB, "SELECT COUNT(*) AS n FROM join_requests WHERE org_id = ? AND status = 'pending'", c.get('orgId')) : null;
  return c.json({ approvals: rows, pendingJoins: joins?.n ?? 0 });
});

const REF_TABLE: Record<string, string> = { leave: 'leave_requests', advance: 'salary_advances', petty_cash: 'expenses' };

team.post('/approvals/:id/decide', approver, async (c) => {
  const d = parse(DecideInput, await c.req.json());
  const db = c.env.DB;
  const a = await first<{ id: string; kind: string; title: string; ref_id: string | null; status: string; requested_by: string }>(db, 'SELECT id, kind, title, ref_id, status, requested_by FROM approvals WHERE id = ? AND org_id = ?', c.req.param('id'), c.get('orgId'));
  if (!a) throw notFound('Approval');
  if (a.status !== 'pending') throw new ApiError(409, 'decided', 'This was already answered.');
  const by = c.get('caller').uid;
  if (a.requested_by === by && c.get('role') !== 'owner') throw new ApiError(403, 'own_request', 'Someone else has to approve your own request.');
  const status = d.approve ? 'approved' : 'rejected';
  // Two managers may answer at the same moment: only the first answer counts, and only it changes anything else.
  const claim = await db.prepare("UPDATE approvals SET status = ?, decided_by = ?, decided_at = ?, decision_note = ? WHERE id = ? AND status = 'pending'").bind(status, by, nowIso(), d.note, a.id).run();
  if (!claim.meta.changes) throw new ApiError(409, 'decided', 'Someone else just answered this.');
  const stmts: D1PreparedStatement[] = [];
  const table = REF_TABLE[a.kind];
  if (table && a.ref_id) stmts.push(db.prepare(`UPDATE ${table} SET status = ? WHERE id = ? AND org_id = ?`).bind(status, a.ref_id, c.get('orgId')));
  if (a.kind === 'purchase_order' && a.ref_id) stmts.push(db.prepare(`UPDATE purchase_orders SET status = ? WHERE id = ? AND org_id = ? AND status = 'draft'`).bind(d.approve ? 'sent' : 'cancelled', a.ref_id, c.get('orgId')));
  stmts.push(audit(db, { orgId: c.get('orgId'), uid: by, action: `approval_${status}`, entity: 'approval', entityId: a.id, summary: `${d.approve ? 'Approved' : 'Turned down'}: ${a.title}` }));
  await db.batch(stmts);
  return c.json({ ok: true, status });
});

// ── Leave ─────────────────────────────────────────────────────────────────
team.get('/leave', requireAny('hrms.manage', 'self.service'), async (c) => {
  const mine = !has(c, 'hrms.manage');
  const rows = await all(c.env.DB, `SELECT l.id, l.staff_id AS staffId, s.name, l.from_date AS fromDate, l.to_date AS toDate, l.kind, l.reason, l.status, l.created_at AS createdAt
    FROM leave_requests l JOIN staff s ON s.id = l.staff_id WHERE l.org_id = ? ${mine ? 'AND s.uid = ?' : ''} ORDER BY l.from_date DESC LIMIT 200`, ...(mine ? [c.get('orgId'), c.get('caller').uid] : [c.get('orgId')]));
  return c.json({ leave: rows });
});

team.post('/leave', requireAny('hrms.manage', 'self.service'), async (c) => {
  const b = parse(LeaveInput, await c.req.json());
  const db = c.env.DB;
  const orgId = c.get('orgId');
  let staffId = b.staffId;
  if (!staffId || !has(c, 'hrms.manage')) {
    const s = await first<{ id: string }>(db, 'SELECT id FROM staff WHERE org_id = ? AND uid = ? AND active = 1', orgId, c.get('caller').uid);
    if (!s) throw new ApiError(400, 'no_staff', 'Your login is not linked to a staff record yet. Ask HR.');
    staffId = s.id;
  }
  const s = await first<{ name: string }>(db, 'SELECT name FROM staff WHERE id = ? AND org_id = ?', staffId, orgId);
  if (!s) throw notFound('Staff member');
  const clash = await first<{ from_date: string; to_date: string; status: string }>(db, "SELECT from_date, to_date, status FROM leave_requests WHERE org_id = ? AND staff_id = ? AND status != 'rejected' AND from_date <= ? AND to_date >= ? LIMIT 1", orgId, staffId, b.toDate, b.fromDate);
  if (clash) throw new ApiError(409, 'leave_overlap', `There is already ${clash.status === 'approved' ? 'approved' : 'a request for'} leave from ${clash.from_date} to ${clash.to_date}.`, { fields: { fromDate: 'Overlaps another leave' } });
  if (daysBetween(b.fromDate, b.toDate) > 180) throw new ApiError(400, 'invalid', 'Leave can be at most 180 days at a time.', { fields: { toDate: 'Too long' } });
  const id = newId('lv');
  const ap = createApproval(db, { orgId, kind: 'leave', title: `Leave for ${s.name}: ${b.fromDate}${b.toDate !== b.fromDate ? ` to ${b.toDate}` : ''} (${b.kind})`, refId: id, by: c.get('caller').uid });
  await db.batch([
    db.prepare('INSERT INTO leave_requests (id, org_id, staff_id, from_date, to_date, kind, reason, approval_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, orgId, staffId, b.fromDate, b.toDate, b.kind, b.reason, ap.id, c.get('caller').uid, nowIso()),
    ap.stmt,
  ]);
  return c.json({ id, approvalId: ap.id }, 201);
});

/** Take back a leave request nobody has answered yet. */
team.delete('/leave/:id', requireAny('hrms.manage', 'self.service'), async (c) => {
  const db = c.env.DB;
  const l = await first<{ id: string; status: string; approval_id: string | null; uid: string | null; created_by: string }>(db, 'SELECT l.id, l.status, l.approval_id, l.created_by, s.uid FROM leave_requests l JOIN staff s ON s.id = l.staff_id WHERE l.id = ? AND l.org_id = ?', c.req.param('id'), c.get('orgId'));
  const uid = c.get('caller').uid;
  if (!l || (!has(c, 'hrms.manage') && l.uid !== uid && l.created_by !== uid)) throw notFound('Leave request');
  if (l.status !== 'pending') throw new ApiError(409, 'decided', 'This leave was already answered. Ask HR to change it.');
  await db.batch([
    db.prepare("UPDATE leave_requests SET status = 'rejected' WHERE id = ? AND status = 'pending'").bind(l.id),
    db.prepare("UPDATE approvals SET status = 'rejected', decided_by = ?, decided_at = ?, decision_note = 'Taken back' WHERE id = ? AND status = 'pending'").bind(uid, nowIso(), l.approval_id),
  ]);
  return c.json({ ok: true });
});

// ── Salary advances (deducted in payroll for the chosen month) ────────────
team.get('/advances', manage, async (c) => {
  const rows = await all(c.env.DB, 'SELECT a.id, a.staff_id AS staffId, s.name, a.amount_paise AS amountPaise, a.deduct_month AS deductMonth, a.note, a.status, a.created_at AS createdAt FROM salary_advances a JOIN staff s ON s.id = a.staff_id WHERE a.org_id = ? ORDER BY a.created_at DESC LIMIT 200', c.get('orgId'));
  return c.json({ advances: rows });
});
team.post('/advances', manage, async (c) => {
  const b = parse(AdvanceInput, await c.req.json());
  const db = c.env.DB;
  const s = await first<{ name: string }>(db, 'SELECT name FROM staff WHERE id = ? AND org_id = ?', b.staffId, c.get('orgId'));
  if (!s) throw notFound('Staff member');
  const id = newId('adv');
  const ap = createApproval(db, { orgId: c.get('orgId'), kind: 'advance', title: `Salary advance for ${s.name} (cut in ${b.deductMonth})`, amountPaise: b.amountPaise, refId: id, by: c.get('caller').uid });
  await db.batch([
    db.prepare('INSERT INTO salary_advances (id, org_id, staff_id, amount_paise, deduct_month, note, approval_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, c.get('orgId'), b.staffId, b.amountPaise, b.deductMonth, b.note, ap.id, c.get('caller').uid, nowIso()),
    ap.stmt,
  ]);
  return c.json({ id, approvalId: ap.id }, 201);
});

// ── Petty cash ────────────────────────────────────────────────────────────
team.get('/expenses', requireAny('money.view', 'approvals.manage'), async (c) => {
  const from = c.req.query('from') ?? addDays(todayIST(), -30);
  const to = c.req.query('to') ?? todayIST();
  const rows = await all(c.env.DB, 'SELECT e.id, e.outlet_id AS outletId, e.category, e.amount_paise AS amountPaise, e.paid_to AS paidTo, e.note, e.method, e.status, e.spent_on AS spentOn, u.name AS byName FROM expenses e LEFT JOIN users u ON u.uid = e.by_uid WHERE e.org_id = ? AND e.spent_on BETWEEN ? AND ? ORDER BY e.spent_on DESC, e.created_at DESC', c.get('orgId'), from, to);
  return c.json({ expenses: rows });
});
team.post('/expenses', requireAny('money.view', 'inventory.manage', 'hrms.manage', 'rooms.manage'), async (c) => {
  const b = parse(ExpenseInput, await c.req.json());
  const db = c.env.DB;
  const org = await first<{ petty_cash_limit_paise: number }>(db, 'SELECT petty_cash_limit_paise FROM orgs WHERE id = ?', c.get('orgId'));
  const needs = !has(c, 'approvals.manage') && b.amountPaise > (org?.petty_cash_limit_paise ?? 0);
  if (b.spentOn && b.spentOn > todayIST()) throw new ApiError(400, 'invalid', 'The date is in the future.', { fields: { spentOn: 'In the future' } });
  if (b.outletId && !(await first(db, 'SELECT 1 AS x FROM outlets WHERE id = ? AND org_id = ?', b.outletId, c.get('orgId')))) throw notFound('Outlet');
  const id = newId('ex');
  const stmts = [];
  let approvalId: string | null = null;
  if (needs) {
    const ap = createApproval(db, { orgId: c.get('orgId'), kind: 'petty_cash', title: `Petty cash: ${b.category.replace('_', ' ')}${b.paidTo ? ` to ${b.paidTo}` : ''}`, amountPaise: b.amountPaise, refId: id, by: c.get('caller').uid });
    approvalId = ap.id;
    stmts.push(ap.stmt);
  }
  stmts.unshift(db.prepare('INSERT INTO expenses (id, org_id, outlet_id, category, amount_paise, paid_to, note, method, status, approval_id, spent_on, by_uid, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, c.get('orgId'), b.outletId ?? null, b.category, b.amountPaise, b.paidTo, b.note, b.method, needs ? 'pending' : 'approved', approvalId, b.spentOn ?? todayIST(), c.get('caller').uid, nowIso()));
  stmts.push(audit(db, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'create', entity: 'expense', entityId: id, summary: `Spent ₹${(b.amountPaise / 100).toLocaleString('en-IN')} on ${b.category.replace('_', ' ')}` }));
  await db.batch(stmts);
  return c.json({ id, status: needs ? 'pending' : 'approved', approvalId }, 201);
});

// ── Shift handover notes ──────────────────────────────────────────────────
team.get('/handover', async (c) => {
  const rows = await all(c.env.DB, 'SELECT h.id, h.department, h.note, h.cash_paise AS cashPaise, h.created_at AS createdAt, COALESCE(s.name, u.name) AS byName FROM handover_notes h LEFT JOIN users u ON u.uid = h.by_uid LEFT JOIN staff s ON s.id = h.by_staff_id WHERE h.org_id = ? ORDER BY h.created_at DESC LIMIT 50', c.get('orgId'));
  return c.json({ notes: rows });
});
team.post('/handover', async (c) => {
  const b = parse(HandoverInput, await c.req.json());
  const staffId = await actingStaff(c);
  const id = newId('ho');
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO handover_notes (id, org_id, department, note, cash_paise, by_uid, by_staff_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, c.get('orgId'), b.department, b.note, b.cashPaise ?? null, c.get('caller').uid, staffId ?? null, nowIso()),
    audit(c.env.DB, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'create', entity: 'handover', entityId: id, summary: `Shift handover${b.department ? ` (${b.department.replace('_', ' ')})` : ''}` }),
  ]);
  return c.json({ id }, 201);
});

// ── Activity feed (also the in-app "end of day" summary) ──────────────────
team.get('/activity', requireAny('approvals.manage', 'reports.view'), async (c) => {
  const before = c.req.query('before') ?? '9999';
  const rows = await all(c.env.DB, `SELECT a.id, a.action, a.entity, a.entity_id AS entityId, a.at, a.summary, u.name AS byName
    FROM audit_log a LEFT JOIN users u ON u.uid = a.uid WHERE a.org_id = ? AND a.at < ? ORDER BY a.at DESC LIMIT 60`, c.get('orgId'), before);
  return c.json({ activity: rows.map((r) => ({ ...r, summary: (r as { summary: string | null }).summary ?? `${(r as { action: string }).action} ${(r as { entity: string }).entity}` })) });
});
