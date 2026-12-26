import { Hono } from 'hono';
import { ConsentInput } from '@atithi/shared';
import type { AppEnv } from '../env';
import { all, audit, first, nowIso } from '../lib/db';
import { ApiError, parse } from '../lib/errors';
import { isAdmin } from './admin';

export const me = new Hono<AppEnv>();

/** Who am I, which properties can I open, and have I given consent. */
me.get('/', async (c) => {
  const { uid } = c.get('caller');
  const user = await first<Record<string, unknown>>(c.env.DB, 'SELECT uid, email, name, consent_version, consent_marketing, consent_analytics, consent_at FROM users WHERE uid = ?', uid);
  const orgs = await all(c.env.DB, 'SELECT o.id, o.name, o.venue_type AS venueType, o.city, m.role FROM members m JOIN orgs o ON o.id = m.org_id WHERE m.uid = ? ORDER BY o.name', uid);
  return c.json({
    user: {
      uid,
      email: user?.email ?? null,
      name: user?.name ?? null,
      consent: user?.consent_version
        ? { version: user.consent_version, marketing: user.consent_marketing === 1, analytics: user.consent_analytics === 1, at: user.consent_at }
        : null,
    },
    orgs,
    ...(isAdmin(c) ? { admin: true } : {}),
  });
});

/** DPDP consent: essential processing is required; marketing and analytics are optional and can be withdrawn. */
me.post('/consent', async (c) => {
  const body = parse(ConsentInput, await c.req.json());
  const { uid } = c.get('caller');
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET consent_version = ?, consent_marketing = ?, consent_analytics = ?, consent_at = ? WHERE uid = ?').bind(body.version, body.marketing ? 1 : 0, body.analytics ? 1 : 0, nowIso(), uid),
    audit(c.env.DB, { uid, action: 'consent', entity: 'user', entityId: uid }),
  ]);
  return c.json({ ok: true });
});

/** Data portability: everything stored about the caller as a person. */
me.get('/export', async (c) => {
  const { uid } = c.get('caller');
  const user = await first(c.env.DB, 'SELECT * FROM users WHERE uid = ?', uid);
  const memberships = await all(c.env.DB, 'SELECT org_id, role, created_at FROM members WHERE uid = ?', uid);
  const activity = await all(c.env.DB, 'SELECT action, entity, entity_id, at FROM audit_log WHERE uid = ? ORDER BY at DESC LIMIT 500', uid);
  const opened = await all(c.env.DB, 'SELECT org_id, day, role, opens, last_at FROM app_opens WHERE uid = ? ORDER BY day DESC LIMIT 500', uid);
  const helpMessages = await all(c.env.DB, 'SELECT kind, message, reply, created_at FROM help_requests WHERE uid = ? ORDER BY created_at DESC', uid);
  return c.json({ exportedAt: nowIso(), user, memberships, activity, opened, helpMessages });
});

/** Erase my account. Refused while I am the only owner of a property (hand it over or close it first). */
me.delete('/', async (c) => {
  const { uid } = c.get('caller');
  const soleOwner = await first<{ org_id: string }>(
    c.env.DB,
    "SELECT m.org_id FROM members m WHERE m.uid = ? AND m.role = 'owner' AND (SELECT COUNT(*) FROM members x WHERE x.org_id = m.org_id AND x.role = 'owner') = 1 LIMIT 1",
    uid,
  );
  if (soleOwner) throw new ApiError(409, 'sole_owner', 'You are the only owner of a property. Make someone else owner first.');
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM members WHERE uid = ?').bind(uid),
    c.env.DB.prepare('DELETE FROM join_requests WHERE uid = ?').bind(uid),
    c.env.DB.prepare('DELETE FROM app_opens WHERE uid = ?').bind(uid),
    c.env.DB.prepare('DELETE FROM help_requests WHERE uid = ?').bind(uid),
    c.env.DB.prepare('DELETE FROM home_caretakers WHERE uid = ?').bind(uid),
    c.env.DB.prepare('UPDATE staff SET uid = NULL WHERE uid = ?').bind(uid),
    ...(c.get('caller').email ? [c.env.DB.prepare('DELETE FROM preapproved WHERE email = ?').bind(c.get('caller').email!.toLowerCase())] : []),
    c.env.DB.prepare('DELETE FROM users WHERE uid = ?').bind(uid),
    c.env.DB.prepare("UPDATE audit_log SET uid = 'erased' WHERE uid = ?").bind(uid),
  ]);
  return c.json({ ok: true });
});
