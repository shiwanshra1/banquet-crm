import { createMiddleware } from 'hono/factory';
import { parseDevToken, verifyFirebaseIdToken } from '@atithi/server';
import { can, ROLES, type Permission, type Role } from '@atithi/shared';
import type { AppEnv } from '../env';
import { ApiError } from '../lib/errors';
import { first, nowIso, run } from '../lib/db';

/** Valid Firebase ID token (or a dev token when AUTH_DEV_BYPASS=1) → `c.var.caller`. Creates the user row once. */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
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

/** The property comes from the `x-org-id` header; the caller must be a member. Sets `orgId` and `role`. */
export const requireOrg = createMiddleware<AppEnv>(async (c, next) => {
  const orgId = c.req.header('x-org-id');
  if (!orgId) throw new ApiError(400, 'no_org', 'Choose a property first.');
  const m = await first<{ role: string }>(c.env.DB, 'SELECT role FROM members WHERE org_id = ? AND uid = ?', orgId, c.get('caller').uid);
  if (!m || !(ROLES as readonly string[]).includes(m.role)) throw new ApiError(403, 'not_member', 'You are not part of this property.');
  c.set('orgId', orgId);
  c.set('role', m.role as Role);
  await next();
});

export const requirePerm = (p: Permission) =>
  createMiddleware<AppEnv>(async (c, next) => {
    if (!can(c.get('role'), p)) throw new ApiError(403, 'forbidden', 'Your role cannot do this.');
    await next();
  });
