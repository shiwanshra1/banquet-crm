import { Hono } from 'hono';
import {
  DecideJoinInput, InviteInput, JoinInput, JoinRequestInput, MemberUpdate, OrgInput, OutletInput, OutletUpdate, PERMISSIONS, PreapproveInput, ProfileInput,
  SETUP_STEPS, SetupStepInput, SpaceBase, SpaceInput, canAssignRole, effectivePermissions, roleAt, todayIST, type Role,
} from '@atithi/shared';
import type { AppEnv } from '../env';
import { all, audit, first, inviteCode, jsonArr, newId, nowIso, setClause } from '../lib/db';
import { ApiError, notFound, parse, parsePatch } from '../lib/errors';
import { requireOrg, requirePerm } from '../middleware/auth';
import { markOpen } from './admin';
import { z } from 'zod';

/** Routes that do not need a current property: create one, or join one with a code. */
export const orgsOpen = new Hono<AppEnv>();

const CreateOrg = OrgInput.extend({ spaces: z.array(SpaceInput).max(30).default([]) });

orgsOpen.post('/', async (c) => {
  const body = parse(CreateOrg, await c.req.json());
  const { uid } = c.get('caller');
  const id = newId('org');
  const at = nowIso();
  const db = c.env.DB;
  await db.batch([
    db.prepare('INSERT INTO orgs (id, name, venue_type, city, phone, gstin, gst_percent, upi_id, hold_hours, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, body.name, body.venueType, body.city, body.phone ?? null, body.gstin || null, body.gstPercent, body.upiId || null, body.holdHours, uid, at),
    db.prepare("INSERT INTO members (org_id, uid, role, created_at) VALUES (?, ?, 'owner', ?)").bind(id, uid, at),
    ...body.spaces.map((s) =>
      db.prepare('INSERT INTO spaces (id, org_id, name, type, capacity_min, capacity_max, base_plate_paise, rent_paise) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(newId('sp'), id, s.name, s.type, s.capacityMin, s.capacityMax, s.basePlatePaise, s.rentPaise),
    ),
    audit(db, { orgId: id, uid, action: 'create', entity: 'org', entityId: id }),
  ]);
  return c.json({ id }, 201);
});

orgsOpen.post('/join', async (c) => {
  const { code } = parse(JoinInput, await c.req.json());
  const { uid } = c.get('caller');
  const inv = await first<{ org_id: string; role: string; expires_at: string; used_by: string | null }>(c.env.DB, 'SELECT org_id, role, expires_at, used_by FROM invites WHERE code = ?', code);
  if (!inv || inv.used_by || inv.expires_at < nowIso()) throw new ApiError(404, 'bad_code', 'This code is wrong or has expired. Ask your manager for a new one.');
  const already = await first(c.env.DB, 'SELECT 1 AS x FROM members WHERE org_id = ? AND uid = ?', inv.org_id, uid);
  if (already) throw new ApiError(409, 'already_member', 'You are already part of this property.');
  const at = nowIso();
  // Claim the code first, so two people with the same code cannot both get in.
  const claim = await c.env.DB.prepare('UPDATE invites SET used_by = ?, used_at = ? WHERE code = ? AND used_by IS NULL').bind(uid, at, code).run();
  if (!claim.meta.changes) throw new ApiError(404, 'bad_code', 'This code was just used by someone else. Ask your manager for a new one.');
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO members (org_id, uid, role, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(org_id, uid) DO NOTHING').bind(inv.org_id, uid, inv.role, at),
    audit(c.env.DB, { orgId: inv.org_id, uid, action: 'join', entity: 'member', entityId: uid }),
  ]);
  return c.json({ orgId: inv.org_id, role: inv.role });
});

/**
 * Ask to join with the property's permanent code (printed as a QR at the back office). If the owner
 * pre-approved this Google email, the person joins at once; otherwise the request waits for approval.
 */
orgsOpen.post('/join-request', async (c) => {
  const b = parse(JoinRequestInput, await c.req.json());
  const { uid, email, name } = c.get('caller');
  const db = c.env.DB;
  const o = await first<{ id: string; name: string; venue_type: string }>(db, 'SELECT id, name, venue_type FROM orgs WHERE join_code = ?', b.code);
  if (!o) throw new ApiError(404, 'bad_code', 'No property has this code. Check it with your manager.');
  if (await first(db, 'SELECT 1 AS x FROM members WHERE org_id = ? AND uid = ?', o.id, uid)) throw new ApiError(409, 'already_member', 'You are already part of this property.');
  // Someone who picks a job this kind of property does not have asks for the nearest one instead.
  const asked = roleAt(o.venue_type, b.role as Role);
  const at = nowIso();
  const pre = email ? await first<{ role: string; department: string | null; outlets_json: string | null }>(db, 'SELECT role, department, outlets_json FROM preapproved WHERE org_id = ? AND email = ? AND used_at IS NULL', o.id, email.toLowerCase()) : null;
  if (pre) {
    await db.batch([
      db.prepare('INSERT INTO members (org_id, uid, role, created_at, outlets_json, department) VALUES (?, ?, ?, ?, ?, ?)').bind(o.id, uid, pre.role, at, pre.outlets_json, pre.department),
      db.prepare('UPDATE preapproved SET used_at = ? WHERE org_id = ? AND email = ?').bind(at, o.id, email!.toLowerCase()),
      audit(db, { orgId: o.id, uid, action: 'join', entity: 'member', entityId: uid, summary: `${name ?? email} joined (pre-approved as ${pre.role})` }),
    ]);
    return c.json({ status: 'approved', orgId: o.id, orgName: o.name, role: pre.role });
  }
  const id = newId('jr');
  try {
    await db.batch([
      db.prepare('INSERT INTO join_requests (id, org_id, uid, name, email, requested_role, department, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, o.id, uid, name ?? null, email ?? null, asked, b.department ?? null, b.note, at),
      audit(db, { orgId: o.id, uid, action: 'join_request', entity: 'join_request', entityId: id, summary: `${name ?? email ?? 'Someone'} asked to join as ${asked}` }),
    ]);
  } catch (e) {
    if (/UNIQUE|constraint/i.test(String(e))) throw new ApiError(409, 'already_requested', 'You have already asked to join. Wait for the owner to approve.');
    throw e;
  }
  return c.json({ status: 'pending', id, orgName: o.name }, 201);
});

/** My pending requests (so the app can show "waiting for approval"), and cancelling one. */
orgsOpen.get('/join-requests', async (c) => {
  const rows = await all(c.env.DB, "SELECT j.id, j.org_id AS orgId, o.name AS orgName, j.requested_role AS role, j.status, j.created_at AS createdAt FROM join_requests j JOIN orgs o ON o.id = j.org_id WHERE j.uid = ? AND (j.status = 'pending' OR j.decided_at > ?) ORDER BY j.created_at DESC", c.get('caller').uid, new Date(Date.now() - 7 * 86_400_000).toISOString());
  return c.json({ requests: rows });
});
orgsOpen.delete('/join-requests/:id', async (c) => {
  await c.env.DB.prepare("DELETE FROM join_requests WHERE id = ? AND uid = ? AND status = 'pending'").bind(c.req.param('id'), c.get('caller').uid).run();
  return c.json({ ok: true });
});

/** The current property (x-org-id). */
export const org = new Hono<AppEnv>();
org.use('*', requireOrg);

const orgRow = (o: Record<string, unknown>) => ({
  id: o.id, name: o.name, venueType: o.venue_type, city: o.city, phone: o.phone, gstin: o.gstin,
  gstPercent: o.gst_percent, upiId: o.upi_id, holdHours: o.hold_hours,
  legalName: o.legal_name ?? '', address: o.address ?? '', state: o.state ?? '', pincode: o.pincode ?? '', email: o.email ?? '',
  starRating: o.star_rating ?? undefined, checkInTime: o.check_in_time, checkOutTime: o.check_out_time,
  discountLimitPct: o.discount_limit_pct, pettyCashLimitPaise: o.petty_cash_limit_paise, revenueTargetPaise: o.revenue_target_paise,
  roomGstLowPct: o.room_gst_low_pct, roomGstHighPct: o.room_gst_high_pct, roomGstThresholdPaise: o.room_gst_threshold_paise,
  mealCpPaise: o.meal_cp_paise, mealMapPaise: o.meal_map_paise, mealApPaise: o.meal_ap_paise, reviewUrl: o.review_url ?? '',
  aiAccess: o.ai_access === 1, aiSharePersonal: o.ai_share_personal === 1,
});

/** Which setup steps are done (ticked by the owner, or detected from data). */
async function setupState(db: D1Database, orgId: string, saved: Record<string, boolean>) {
  const [outlets, types, rooms, spaces, staff, items, members] = await Promise.all(
    ['outlets', 'room_types', 'rooms', 'spaces', 'staff', 'items', 'members'].map((t) => first<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${t} WHERE org_id = ?`, orgId).then((r) => r?.n ?? 0)),
  );
  const auto: Record<string, boolean> = { outlets: outlets! > 0, room_types: types! > 0, rooms: rooms! > 0, halls: spaces! > 0, departments: staff! > 0, stock: items! > 0, team: members! > 1 };
  const steps = SETUP_STEPS.map((step) => ({ step, done: saved[step] ?? auto[step] ?? false }));
  return { steps, pct: Math.round((steps.filter((x) => x.done).length / steps.length) * 100) };
}

org.get('/', async (c) => {
  const o = await first<Record<string, unknown>>(c.env.DB, 'SELECT * FROM orgs WHERE id = ?', c.get('orgId'));
  if (!o) throw notFound('Property');
  await markOpen(c);
  const saved = JSON.parse(String(o.setup_json ?? '{}')) as Record<string, boolean>;
  return c.json({ org: orgRow(o), role: c.get('role'), perms: c.get('perms'), outlets: c.get('outlets'), setup: await setupState(c.env.DB, c.get('orgId'), saved) });
});

org.post('/setup', requirePerm('org.manage'), async (c) => {
  const b = parse(SetupStepInput, await c.req.json());
  const o = await first<{ setup_json: string }>(c.env.DB, 'SELECT setup_json FROM orgs WHERE id = ?', c.get('orgId'));
  const saved = { ...(JSON.parse(o?.setup_json ?? '{}') as Record<string, boolean>), [b.step]: b.done };
  await c.env.DB.prepare('UPDATE orgs SET setup_json = ? WHERE id = ?').bind(JSON.stringify(saved), c.get('orgId')).run();
  return c.json({ setup: await setupState(c.env.DB, c.get('orgId'), saved) });
});

org.patch('/', requirePerm('org.manage'), async (c) => {
  const raw = await c.req.json();
  const b = parsePatch(OrgInput.partial(), raw);
  const p = parsePatch(ProfileInput, raw);
  const cols: Record<string, unknown> = {
    name: b.name, venue_type: b.venueType, city: b.city, phone: b.phone, gstin: b.gstin, gst_percent: b.gstPercent, upi_id: b.upiId, hold_hours: b.holdHours,
    legal_name: p.legalName, address: p.address, state: p.state, pincode: p.pincode, email: p.email, star_rating: p.starRating, check_in_time: p.checkInTime, check_out_time: p.checkOutTime,
    discount_limit_pct: p.discountLimitPct, petty_cash_limit_paise: p.pettyCashLimitPaise, revenue_target_paise: p.revenueTargetPaise,
    room_gst_low_pct: p.roomGstLowPct, room_gst_high_pct: p.roomGstHighPct, room_gst_threshold_paise: p.roomGstThresholdPaise,
    meal_cp_paise: p.mealCpPaise, meal_map_paise: p.mealMapPaise, meal_ap_paise: p.mealApPaise, review_url: p.reviewUrl,
  };
  const set = Object.entries(cols).filter(([, v]) => v !== undefined);
  if (set.length) await c.env.DB.prepare(`UPDATE orgs SET ${set.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...set.map(([, v]) => v), c.get('orgId')).run();
  return c.json({ ok: true });
});

const memberRow = (m: Record<string, unknown>) => {
  const role = m.role as Role;
  const custom = m.perms_json ? jsonArr<string>(m.perms_json) : null;
  return {
    uid: m.uid, role, joinedAt: m.joinedAt, name: m.name, email: m.email, department: m.department ?? '',
    outlets: m.outlets_json ? jsonArr<string>(m.outlets_json) : null, customPerms: !!custom, perms: effectivePermissions(role, custom),
  };
};

org.get('/members', requirePerm('org.manage'), async (c) => {
  const rows = await all<Record<string, unknown>>(c.env.DB, 'SELECT m.uid, m.role, m.created_at AS joinedAt, m.perms_json, m.outlets_json, m.department, u.name, u.email FROM members m LEFT JOIN users u ON u.uid = m.uid WHERE m.org_id = ? ORDER BY m.created_at', c.get('orgId'));
  return c.json({ members: rows.map(memberRow) });
});

/** Change a member's role, outlets, department or exact permissions. Only owners can make or change owners and managers. */
org.patch('/members/:uid', requirePerm('org.manage'), async (c) => {
  const u = parsePatch(MemberUpdate, await c.req.json());
  const target = c.req.param('uid');
  const me = c.get('role');
  const cur = await first<{ role: Role }>(c.env.DB, 'SELECT role FROM members WHERE org_id = ? AND uid = ?', c.get('orgId'), target);
  if (!cur) throw notFound('Team member');
  if (!canAssignRole(me, cur.role) || (u.role && !canAssignRole(me, u.role))) throw new ApiError(403, 'forbidden', 'Only the owner can change owners and managers.');
  if (u.role && u.role !== 'owner' && cur.role === 'owner') {
    const owners = await first<{ n: number }>(c.env.DB, "SELECT COUNT(*) AS n FROM members WHERE org_id = ? AND role = 'owner' AND uid != ?", c.get('orgId'), target);
    if (!owners?.n) throw new ApiError(409, 'last_owner', 'A property needs at least one owner.');
  }
  if (target === c.get('caller').uid && me !== 'owner') throw new ApiError(403, 'forbidden', 'Someone else has to change your own access.');
  const extra = (u.perms ?? []).filter((p) => (PERMISSIONS as readonly string[]).includes(p) && !(c.get('perms') as string[]).includes(p));
  if (extra.length) throw new ApiError(403, 'forbidden', 'You can only give access that you have yourself.');
  // A new role starts with that role's own access; old hand-picked permissions must not stay behind.
  if (u.role && u.role !== cur.role && u.perms === undefined) u.perms = null;
  const perms = u.perms === undefined ? undefined : u.perms === null ? null : JSON.stringify(u.perms.filter((p) => (PERMISSIONS as readonly string[]).includes(p)));
  const outlets = u.outlets === undefined ? undefined : u.outlets === null || !u.outlets.length ? null : JSON.stringify(u.outlets);
  const parts: [string, unknown][] = [];
  if (u.role) parts.push(['role', u.role]);
  if (perms !== undefined) parts.push(['perms_json', perms]);
  if (outlets !== undefined) parts.push(['outlets_json', outlets]);
  if (u.department !== undefined) parts.push(['department', u.department]);
  if (parts.length) {
    await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE members SET ${parts.map(([k]) => `${k} = ?`).join(', ')} WHERE org_id = ? AND uid = ?`).bind(...parts.map(([, v]) => v), c.get('orgId'), target),
      audit(c.env.DB, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'member_update', entity: 'member', entityId: target, summary: `Changed access for a team member${u.role ? ` (now ${u.role})` : ''}` }),
    ]);
  }
  return c.json({ ok: true });
});

/** Remove access at once. Everything they did stays in the records. */
org.delete('/members/:uid', requirePerm('org.manage'), async (c) => {
  const target = c.req.param('uid');
  const cur = await first<{ role: Role }>(c.env.DB, 'SELECT role FROM members WHERE org_id = ? AND uid = ?', c.get('orgId'), target);
  if (!cur) throw notFound('Team member');
  if (!canAssignRole(c.get('role'), cur.role)) throw new ApiError(403, 'forbidden', 'Only the owner can remove owners and managers.');
  const owners = await first<{ n: number }>(c.env.DB, "SELECT COUNT(*) AS n FROM members WHERE org_id = ? AND role = 'owner' AND uid != ?", c.get('orgId'), target);
  if (!owners?.n) throw new ApiError(409, 'last_owner', 'A property needs at least one owner.');
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM members WHERE org_id = ? AND uid = ?').bind(c.get('orgId'), target),
    c.env.DB.prepare('DELETE FROM home_caretakers WHERE org_id = ? AND uid = ?').bind(c.get('orgId'), target),
    c.env.DB.prepare('UPDATE staff SET uid = NULL WHERE org_id = ? AND uid = ?').bind(c.get('orgId'), target),
    audit(c.env.DB, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'member_remove', entity: 'member', entityId: target, summary: 'Removed a team member' }),
  ]);
  return c.json({ ok: true });
});

// ── Joining: property code, requests, pre-approved emails ─────────────────
const codeChars = () => inviteCode() + inviteCode().slice(0, 2);
org.get('/join-code', requirePerm('org.manage'), async (c) => {
  const o = await first<{ join_code: string | null; name: string }>(c.env.DB, 'SELECT join_code, name FROM orgs WHERE id = ?', c.get('orgId'));
  let code = o?.join_code;
  if (!code) {
    code = codeChars();
    await c.env.DB.prepare('UPDATE orgs SET join_code = ? WHERE id = ? AND join_code IS NULL').bind(code, c.get('orgId')).run();
    code = (await first<{ join_code: string }>(c.env.DB, 'SELECT join_code FROM orgs WHERE id = ?', c.get('orgId')))!.join_code;
  }
  return c.json({ code, name: o?.name });
});
org.post('/join-code/reset', requirePerm('org.manage'), async (c) => {
  const code = codeChars();
  await c.env.DB.prepare('UPDATE orgs SET join_code = ? WHERE id = ?').bind(code, c.get('orgId')).run();
  return c.json({ code });
});

org.get('/join-requests', requirePerm('approvals.manage'), async (c) => {
  const status = c.req.query('status') ?? 'pending';
  const rows = await all(c.env.DB, 'SELECT id, uid, name, email, requested_role AS role, department, note, status, created_at AS createdAt, decided_at AS decidedAt FROM join_requests WHERE org_id = ? AND status = ? ORDER BY created_at DESC LIMIT 100', c.get('orgId'), status);
  return c.json({ requests: rows });
});

org.post('/join-requests/:id/decide', requirePerm('approvals.manage'), async (c) => {
  const d = parse(DecideJoinInput, await c.req.json());
  const db = c.env.DB;
  const r = await first<{ id: string; uid: string; name: string | null; requested_role: Role; department: string | null; status: string }>(db, 'SELECT id, uid, name, requested_role, department, status FROM join_requests WHERE id = ? AND org_id = ?', c.req.param('id'), c.get('orgId'));
  if (!r) throw notFound('Request');
  if (r.status !== 'pending') throw new ApiError(409, 'decided', 'This request was already answered.');
  const at = nowIso();
  const by = c.get('caller').uid;
  if (!d.approve) {
    await db.batch([
      db.prepare("UPDATE join_requests SET status = 'rejected', decided_by = ?, decided_at = ? WHERE id = ?").bind(by, at, r.id),
      audit(db, { orgId: c.get('orgId'), uid: by, action: 'join_rejected', entity: 'join_request', entityId: r.id, summary: `Turned down ${r.name ?? 'a join request'}` }),
    ]);
    return c.json({ ok: true, status: 'rejected' });
  }
  const role = (d.role ?? r.requested_role) as Role;
  if (role === 'owner' || !canAssignRole(c.get('role'), role)) throw new ApiError(403, 'forbidden', 'Only the owner can make managers.');
  if (d.perms?.some((p) => !(c.get('perms') as string[]).includes(p))) throw new ApiError(403, 'forbidden', 'You can only give access that you have yourself.');
  const perms = d.perms ? JSON.stringify(d.perms) : null;
  const outlets = d.outlets?.length ? JSON.stringify(d.outlets) : null;
  await db.batch([
    db.prepare('INSERT INTO members (org_id, uid, role, created_at, perms_json, outlets_json, department) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(org_id, uid) DO NOTHING').bind(c.get('orgId'), r.uid, role, at, perms, outlets, d.department ?? r.department),
    db.prepare("UPDATE join_requests SET status = 'approved', decided_by = ?, decided_at = ? WHERE id = ?").bind(by, at, r.id),
    audit(db, { orgId: c.get('orgId'), uid: by, action: 'join_approved', entity: 'member', entityId: r.uid, summary: `Approved ${r.name ?? 'a new member'} as ${role}` }),
  ]);
  return c.json({ ok: true, status: 'approved', role });
});

org.get('/preapproved', requirePerm('org.manage'), async (c) => {
  const rows = await all<Record<string, unknown>>(c.env.DB, 'SELECT email, role, department, outlets_json, created_at AS createdAt, used_at AS usedAt FROM preapproved WHERE org_id = ? ORDER BY created_at DESC', c.get('orgId'));
  return c.json({ preapproved: rows.map((r) => ({ email: r.email, role: r.role, department: r.department ?? '', outlets: r.outlets_json ? jsonArr<string>(r.outlets_json) : null, createdAt: r.createdAt, usedAt: r.usedAt ?? undefined })) });
});
org.post('/preapproved', requirePerm('org.manage'), async (c) => {
  const p = parse(PreapproveInput, await c.req.json());
  if (!canAssignRole(c.get('role'), p.role as Role)) throw new ApiError(403, 'forbidden', 'Only the owner can pre-approve managers.');
  await c.env.DB.prepare('INSERT INTO preapproved (org_id, email, role, department, outlets_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(org_id, email) DO UPDATE SET role = excluded.role, department = excluded.department, outlets_json = excluded.outlets_json, used_at = NULL')
    .bind(c.get('orgId'), p.email, p.role, p.department ?? null, p.outlets?.length ? JSON.stringify(p.outlets) : null, c.get('caller').uid, nowIso()).run();
  return c.json({ ok: true }, 201);
});
org.delete('/preapproved/:email', requirePerm('org.manage'), async (c) => {
  await c.env.DB.prepare('DELETE FROM preapproved WHERE org_id = ? AND email = ?').bind(c.get('orgId'), decodeURIComponent(c.req.param('email')).toLowerCase()).run();
  return c.json({ ok: true });
});

// ── Outlets ───────────────────────────────────────────────────────────────
const outletRow = (o: Record<string, unknown>) => ({ id: o.id, name: o.name, type: o.type, sharesWith: o.shares_with ?? null, monthlyTargetPaise: o.monthly_target_paise, active: o.active === 1 });

org.get('/outlets', async (c) => {
  const rows = await all<Record<string, unknown>>(c.env.DB, 'SELECT * FROM outlets WHERE org_id = ? ORDER BY active DESC, created_at', c.get('orgId'));
  return c.json({ outlets: rows.map(outletRow) });
});

org.post('/outlets', requirePerm('org.manage'), async (c) => {
  const body = (await c.req.json()) as { outlets?: unknown };
  const list = Array.isArray(body?.outlets) ? body.outlets.map((o) => parse(OutletInput, o)) : [parse(OutletInput, body)];
  const db = c.env.DB;
  for (const o of list) if (o.sharesWith && !o.sharesWith.startsWith('#') && !(await first(db, 'SELECT 1 AS x FROM outlets WHERE id = ? AND org_id = ?', o.sharesWith, c.get('orgId')))) throw notFound('Outlet');
  const ids = list.map(() => newId('ol'));
  // "Shares with" may point at an outlet created in the same request, by its position ("#0").
  const resolve = (v: string | null | undefined) => (v && /^#\d+$/.test(v) ? ids[Number(v.slice(1))] ?? null : v ?? null);
  await db.batch([
    ...list.map((o, i) => db.prepare('INSERT INTO outlets (id, org_id, name, type, shares_with, monthly_target_paise, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(ids[i], c.get('orgId'), o.name, o.type, resolve(o.sharesWith), o.monthlyTargetPaise, nowIso())),
    audit(db, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'create', entity: 'outlet', summary: `Added ${list.map((o) => o.name).join(', ')}` }),
  ]);
  return c.json({ ids }, 201);
});

org.patch('/outlets/:id', requirePerm('org.manage'), async (c) => {
  const u = parsePatch(OutletUpdate, await c.req.json());
  // Follow the chain of shared stores: it must stay inside this property and never come back round.
  for (let at: string | null | undefined = u.sharesWith, hops = 0; at; hops++) {
    if (at === c.req.param('id') || hops > 10) throw new ApiError(400, 'invalid', 'These outlets would share stock in a circle. Pick another store.', { fields: { sharesWith: 'Goes in a circle' } });
    const next: { shares_with: string | null } | null = await first<{ shares_with: string | null }>(c.env.DB, 'SELECT shares_with FROM outlets WHERE id = ? AND org_id = ?', at, c.get('orgId'));
    if (!next) throw notFound('Outlet');
    at = next.shares_with;
  }
  if (u.active === false) {
    const open = await first<{ n: number }>(c.env.DB, "SELECT COUNT(*) AS n FROM orders o JOIN cafe_tables t ON t.id = o.table_id WHERE o.org_id = ? AND t.outlet_id = ? AND o.status = 'open'", c.get('orgId'), c.req.param('id'));
    if (open?.n) throw new ApiError(409, 'open_bills', `This outlet still has ${open.n} open bill${open.n > 1 ? 's' : ''}. Close them first.`);
  }
  const sc = setClause({ name: u.name, type: u.type, shares_with: u.sharesWith, monthly_target_paise: u.monthlyTargetPaise, active: u.active === undefined ? undefined : u.active ? 1 : 0 });
  if (!sc) return c.json({ ok: true });
  const r = await c.env.DB.prepare(`UPDATE outlets SET ${sc.sql} WHERE id = ? AND org_id = ?`).bind(...sc.args, c.req.param('id'), c.get('orgId')).run();
  if (!r.meta.changes) throw notFound('Outlet');
  return c.json({ ok: true });
});

/** Invite codes last 7 days and work once. */
org.post('/invites', requirePerm('org.manage'), async (c) => {
  const { role } = parse(InviteInput, await c.req.json());
  if (!canAssignRole(c.get('role'), role)) throw new ApiError(403, 'forbidden', 'Only the owner can invite managers.');
  const code = inviteCode();
  const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
  await c.env.DB.prepare('INSERT INTO invites (code, org_id, role, created_by, expires_at) VALUES (?, ?, ?, ?, ?)').bind(code, c.get('orgId'), role, c.get('caller').uid, expiresAt).run();
  return c.json({ code, role, expiresAt }, 201);
});

org.get('/invites', requirePerm('org.manage'), async (c) => {
  const rows = await all(c.env.DB, 'SELECT code, role, expires_at AS expiresAt FROM invites WHERE org_id = ? AND used_by IS NULL AND expires_at > ? ORDER BY expires_at DESC', c.get('orgId'), nowIso());
  return c.json({ invites: rows });
});

// ── Spaces ────────────────────────────────────────────────────────────────
const spaceRow = (s: Record<string, unknown>) => ({
  id: s.id, name: s.name, type: s.type, capacityMin: s.capacity_min, capacityMax: s.capacity_max,
  basePlatePaise: s.base_plate_paise, rentPaise: s.rent_paise, active: s.active === 1,
});

org.get('/spaces', async (c) => {
  const rows = await all<Record<string, unknown>>(c.env.DB, 'SELECT * FROM spaces WHERE org_id = ? AND active = 1 ORDER BY name', c.get('orgId'));
  return c.json({ spaces: rows.map(spaceRow) });
});

org.post('/spaces', requirePerm('org.manage'), async (c) => {
  const s = parse(SpaceInput, await c.req.json());
  const id = newId('sp');
  await c.env.DB.prepare('INSERT INTO spaces (id, org_id, name, type, capacity_min, capacity_max, base_plate_paise, rent_paise) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, c.get('orgId'), s.name, s.type, s.capacityMin, s.capacityMax, s.basePlatePaise, s.rentPaise).run();
  return c.json({ id }, 201);
});

org.patch('/spaces/:id', requirePerm('org.manage'), async (c) => {
  const s = parsePatch(SpaceBase.partial().extend({ active: z.boolean().optional() }), await c.req.json());
  if (s.active === false) {
    const next = await first<{ n: number; d: string }>(c.env.DB, "SELECT COUNT(*) AS n, MIN(date) AS d FROM bookings WHERE org_id = ? AND space_id = ? AND date >= ? AND status IN ('hold', 'confirmed')", c.get('orgId'), c.req.param('id'), todayIST());
    if (next?.n) throw new ApiError(409, 'has_bookings', `This hall has ${next.n} coming event${next.n > 1 ? 's' : ''}, the first on ${next.d}. Move or cancel them first.`);
  }
  const cur = await first<{ capacity_min: number; capacity_max: number }>(c.env.DB, 'SELECT capacity_min, capacity_max FROM spaces WHERE id = ? AND org_id = ?', c.req.param('id'), c.get('orgId'));
  if (!cur) throw notFound('Space');
  if ((s.capacityMin ?? cur.capacity_min) > (s.capacityMax ?? cur.capacity_max)) throw new ApiError(400, 'invalid', 'The smallest group cannot be bigger than the largest.', { fields: { capacityMin: 'Bigger than the largest' } });
  const cols: Record<string, unknown> = { name: s.name, type: s.type, capacity_min: s.capacityMin, capacity_max: s.capacityMax, base_plate_paise: s.basePlatePaise, rent_paise: s.rentPaise, active: s.active === undefined ? undefined : s.active ? 1 : 0 };
  const set = Object.entries(cols).filter(([, v]) => v !== undefined);
  if (!set.length) return c.json({ ok: true });
  const r = await c.env.DB.prepare(`UPDATE spaces SET ${set.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ? AND org_id = ?`).bind(...set.map(([, v]) => v), c.req.param('id'), c.get('orgId')).run();
  if (!r.meta.changes) throw notFound('Space');
  return c.json({ ok: true });
});
