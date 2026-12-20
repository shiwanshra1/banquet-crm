import { Hono } from 'hono';
import { InviteInput, JoinInput, OrgInput, RoleSchema, SpaceBase, SpaceInput } from '@atithi/shared';
import type { AppEnv } from '../env';
import { all, audit, first, inviteCode, newId, nowIso } from '../lib/db';
import { ApiError, notFound, parse, parsePatch } from '../lib/errors';
import { requireOrg, requirePerm } from '../middleware/auth';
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
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO members (org_id, uid, role, created_at) VALUES (?, ?, ?, ?)').bind(inv.org_id, uid, inv.role, at),
    c.env.DB.prepare('UPDATE invites SET used_by = ?, used_at = ? WHERE code = ?').bind(uid, at, code),
    audit(c.env.DB, { orgId: inv.org_id, uid, action: 'join', entity: 'member', entityId: uid }),
  ]);
  return c.json({ orgId: inv.org_id, role: inv.role });
});

/** The current property (x-org-id). */
export const org = new Hono<AppEnv>();
org.use('*', requireOrg);

const orgRow = (o: Record<string, unknown>) => ({
  id: o.id, name: o.name, venueType: o.venue_type, city: o.city, phone: o.phone, gstin: o.gstin,
  gstPercent: o.gst_percent, upiId: o.upi_id, holdHours: o.hold_hours,
});

org.get('/', async (c) => {
  const o = await first<Record<string, unknown>>(c.env.DB, 'SELECT * FROM orgs WHERE id = ?', c.get('orgId'));
  if (!o) throw notFound('Property');
  return c.json({ org: orgRow(o), role: c.get('role') });
});

org.patch('/', requirePerm('org.manage'), async (c) => {
  const b = parsePatch(OrgInput.partial(), await c.req.json());
  const cols: Record<string, unknown> = { name: b.name, venue_type: b.venueType, city: b.city, phone: b.phone, gstin: b.gstin, gst_percent: b.gstPercent, upi_id: b.upiId, hold_hours: b.holdHours };
  const set = Object.entries(cols).filter(([, v]) => v !== undefined);
  if (set.length) await c.env.DB.prepare(`UPDATE orgs SET ${set.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...set.map(([, v]) => v), c.get('orgId')).run();
  return c.json({ ok: true });
});

org.get('/members', requirePerm('org.manage'), async (c) => {
  const rows = await all(c.env.DB, 'SELECT m.uid, m.role, m.created_at AS joinedAt, u.name, u.email FROM members m LEFT JOIN users u ON u.uid = m.uid WHERE m.org_id = ? ORDER BY m.created_at', c.get('orgId'));
  return c.json({ members: rows });
});

org.patch('/members/:uid', requirePerm('org.manage'), async (c) => {
  const { role } = parse(z.object({ role: RoleSchema }), await c.req.json());
  const target = c.req.param('uid');
  if (role !== 'owner') {
    const owners = await first<{ n: number }>(c.env.DB, "SELECT COUNT(*) AS n FROM members WHERE org_id = ? AND role = 'owner' AND uid != ?", c.get('orgId'), target);
    if (!owners?.n) throw new ApiError(409, 'last_owner', 'A property needs at least one owner.');
  }
  await c.env.DB.prepare('UPDATE members SET role = ? WHERE org_id = ? AND uid = ?').bind(role, c.get('orgId'), target).run();
  return c.json({ ok: true });
});

org.delete('/members/:uid', requirePerm('org.manage'), async (c) => {
  const target = c.req.param('uid');
  const owners = await first<{ n: number }>(c.env.DB, "SELECT COUNT(*) AS n FROM members WHERE org_id = ? AND role = 'owner' AND uid != ?", c.get('orgId'), target);
  if (!owners?.n) throw new ApiError(409, 'last_owner', 'A property needs at least one owner.');
  await c.env.DB.prepare('DELETE FROM members WHERE org_id = ? AND uid = ?').bind(c.get('orgId'), target).run();
  return c.json({ ok: true });
});

/** Invite codes last 7 days and work once. */
org.post('/invites', requirePerm('org.manage'), async (c) => {
  const { role } = parse(InviteInput, await c.req.json());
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
  const cols: Record<string, unknown> = { name: s.name, type: s.type, capacity_min: s.capacityMin, capacity_max: s.capacityMax, base_plate_paise: s.basePlatePaise, rent_paise: s.rentPaise, active: s.active === undefined ? undefined : s.active ? 1 : 0 };
  const set = Object.entries(cols).filter(([, v]) => v !== undefined);
  if (!set.length) return c.json({ ok: true });
  const r = await c.env.DB.prepare(`UPDATE spaces SET ${set.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ? AND org_id = ?`).bind(...set.map(([, v]) => v), c.req.param('id'), c.get('orgId')).run();
  if (!r.meta.changes) throw notFound('Space');
  return c.json({ ok: true });
});
