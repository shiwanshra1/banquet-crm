import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { parseDevToken, verifyFirebaseIdToken, type Caller } from '@atithi/server';
import { effectivePermissions, ROLES, type Permission, type Role } from '@atithi/shared';
import type { AppEnv } from '../env';
import { ApiError } from '../lib/errors';
import { first, jsonArr, nowIso, run, sha256 } from '../lib/db';

/**
 * Requests made inside the Worker on behalf of a signed-in owner (the AI connector reads the same
 * endpoints as the app). Keyed by the Request object itself, so nothing on the network can claim it.
 */
export const internalCallers = new WeakMap<Request, Caller>();

/** Valid Firebase ID token (or a dev token when AUTH_DEV_BYPASS=1) → `c.var.caller`. Creates the user row once. */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const internal = internalCallers.get(c.req.raw);
  if (internal) {
    c.set('caller', internal);
    return next();
  }
  const m = /^Bearer\s+(\S+)$/i.exec(c.req.header('authorization') ?? '');
  if (!m?.[1]) throw new ApiError(401, 'unauthenticated', 'Please sign in.');
  const token = m[1];
  let caller = c.env.AUTH_DEV_BYPASS === '1' ? parseDevToken(token) : null;
  if (!caller) {
    try {
      caller = await verifyFirebaseIdToken(token, c.env.FIREBASE_PROJECT_ID);
    } catch {
      throw new ApiError(401, 'invalid_token', 'Your session has expired. Please sign in again.');
    }
  }
  await run(c.env.DB, 'INSERT INTO users (uid, email, name, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(uid) DO NOTHING', caller.uid, caller.email ?? null, caller.name ?? null, nowIso());
  c.set('caller', caller);
  await next();
});

/** The property comes from the `x-org-id` header; the caller must be a member. Sets `orgId`, `role`, `perms` and `outlets`. */
export const requireOrg = createMiddleware<AppEnv>(async (c, next) => {
  const orgId = c.req.header('x-org-id');
  if (!orgId) throw new ApiError(400, 'no_org', 'Choose a property first.');
  const m = await first<{ role: string; perms_json: string | null; outlets_json: string | null }>(c.env.DB, 'SELECT role, perms_json, outlets_json FROM members WHERE org_id = ? AND uid = ?', orgId, c.get('caller').uid);
  if (!m || !(ROLES as readonly string[]).includes(m.role)) throw new ApiError(403, 'not_member', 'You are not part of this property.');
  const role = m.role as Role;
  c.set('orgId', orgId);
  c.set('role', role);
  c.set('perms', effectivePermissions(role, m.perms_json ? jsonArr<string>(m.perms_json) : null));
  const outlets = m.outlets_json ? jsonArr<string>(m.outlets_json) : null;
  c.set('outlets', role === 'owner' || !outlets?.length ? null : outlets);
  await next();
});

/** Does the current member have this permission? */
export const has = (c: Context<AppEnv>, p: Permission) => c.get('perms').includes(p);

export const requirePerm = (p: Permission) =>
  createMiddleware<AppEnv>(async (c, next) => {
    if (!has(c, p)) throw new ApiError(403, 'forbidden', 'Your role cannot do this.');
    await next();
  });

/** Any one of these permissions. */
export const requireAny = (...ps: Permission[]) =>
  createMiddleware<AppEnv>(async (c, next) => {
    if (!ps.some((p) => has(c, p))) throw new ApiError(403, 'forbidden', 'Your role cannot do this.');
    await next();
  });

/** May this member work in this outlet? (Members without a limit may work everywhere.) */
export const inOutlet = (c: Context<AppEnv>, outletId: string | null | undefined) => {
  const allowed = c.get('outlets');
  return !allowed || !outletId || allowed.includes(outletId);
};

/**
 * On a shared front-desk phone, the person picks their name and types a 4-digit PIN; the app sends
 * `x-staff-pin: <staffId>:<pin>`. Returns that staff id (for "who did it"), or undefined when not sent.
 */
export async function actingStaff(c: Context<AppEnv>): Promise<string | undefined> {
  const h = c.req.header('x-staff-pin');
  if (!h) return undefined;
  const [staffId, pin] = h.split(':');
  if (!staffId || !pin || !/^\d{4}$/.test(pin)) throw new ApiError(403, 'bad_pin', 'Wrong PIN.');
  const s = await first<{ pin_hash: string | null }>(c.env.DB, 'SELECT pin_hash FROM staff WHERE id = ? AND org_id = ? AND active = 1', staffId, c.get('orgId'));
  if (!s?.pin_hash || s.pin_hash !== (await pinHash(c.get('orgId'), staffId, pin))) throw new ApiError(403, 'bad_pin', 'Wrong PIN.');
  return staffId;
}

export const pinHash = (orgId: string, staffId: string, pin: string) => sha256(`pin:${orgId}:${staffId}:${pin}`);
