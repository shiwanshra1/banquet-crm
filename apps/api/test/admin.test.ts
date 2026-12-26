import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, todayIST } from '@atithi/shared';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import { makeD1 } from './d1';

/** Two owners run their properties and ask for help; the software's own owner watches from the super admin dashboard. */
const app = createApp();
let env: Env;
/* eslint-disable @typescript-eslint/no-explicit-any -- test convenience */
async function call(who: string, method: string, path: string, body?: unknown, org?: string) {
  const headers: Record<string, string> = { 'content-type': 'application/json', authorization: `Bearer dev:adm-${who}:${who}@test.in`, ...(org ? { 'x-org-id': org } : {}) };
  const res = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
}
let hotel = '';
let homes = '';

beforeAll(async () => {
  env = { DB: await makeD1(), FIREBASE_PROJECT_ID: 'test', AUTH_DEV_BYPASS: '1', ADMIN_EMAILS: ' Boss@Test.in, other@test.in' };
  const make = async (who: string, name: string, venueType: string) => (await call(who, 'POST', '/v1/orgs', { name, venueType, city: 'Pune', gstPercent: 18, spaces: [] })).json.id as string;
  hotel = await make('hari', 'Hari Palace', 'hotel');
  homes = await make('asha', 'Asha Stays', 'airbnb');
  const { code } = (await call('hari', 'GET', '/v1/org/join-code', undefined, hotel)).json;
  await call('sita', 'POST', '/v1/orgs/join-request', { code, role: 'front_desk' });
  const { requests } = (await call('hari', 'GET', '/v1/org/join-requests', undefined, hotel)).json;
  await call('hari', 'POST', `/v1/org/join-requests/${requests[0].id}/decide`, { approve: true, role: 'front_desk' }, hotel);
});

describe('super admin', () => {
  it('is invisible to everyone else, owners included, and to everyone when no email is set', async () => {
    for (const p of ['/v1/admin', '/v1/admin/properties', `/v1/admin/properties/${hotel}`, '/v1/admin/logins', '/v1/admin/help']) expect((await call('hari', 'GET', p, undefined, hotel)).status, p).toBe(404);
    expect((await call('hari', 'GET', '/v1/me')).json.admin).toBeUndefined();
    expect((await call('boss', 'GET', '/v1/me')).json.admin).toBe(true);
    const on = env.ADMIN_EMAILS;
    env.ADMIN_EMAILS = undefined;
    expect((await call('boss', 'GET', '/v1/admin')).status).toBe(404);
    env.ADMIN_EMAILS = on;
  });

  it('counts who opened the app, by role', async () => {
    await call('hari', 'GET', '/v1/org', undefined, hotel);
    await call('hari', 'GET', '/v1/org', undefined, hotel);
    await call('sita', 'GET', '/v1/org', undefined, hotel);
    const d = (await call('boss', 'GET', '/v1/admin')).json;
    expect(d.properties).toMatchObject({ total: 2, fresh: 2 });
    expect(d.people).toMatchObject({ signed: 4, owners: 2, working: 1, alone: 1 });
    expect(d.roles).toEqual(expect.arrayContaining([{ role: 'owner', n: 2, today: 1, week: 1 }, { role: 'front_desk', n: 1, today: 1, week: 1 }]));
    expect(d.active).toMatchObject({ today: 2, week: 2, month: 2, since: todayIST() });
    expect(d.days).toHaveLength(14);
    expect(d.days[13]).toEqual({ date: todayIST(), people: 2 });
    const all = (await call('boss', 'GET', '/v1/admin/logins')).json.logins;
    expect(all).toHaveLength(2);
    expect(all.find((l: any) => l.role === 'owner')).toMatchObject({ property: 'Hari Palace', opens: 2, days: 1 });
    expect((await call('boss', 'GET', '/v1/admin/logins?role=front_desk')).json.logins).toHaveLength(1);
  });

  it('an owner complains, the admin answers, and only that owner reads it', async () => {
    expect((await call('asha', 'POST', '/v1/help', { kind: 'complaint', message: 'no' }, homes)).status).toBe(400);
    await call('asha', 'POST', '/v1/help', { kind: 'complaint', message: 'The calendar did not sync' }, homes);
    await call('sita', 'POST', '/v1/help', { kind: 'idea', message: 'Bigger buttons please' }, hotel);
    const d = (await call('boss', 'GET', '/v1/admin')).json.help;
    expect(d).toMatchObject({ open: 2, complaints: 1 });
    expect(d.latest[0]).toMatchObject({ kind: 'complaint', property: 'Asha Stays', role: 'owner' });
    await call('boss', 'POST', `/v1/admin/help/${d.latest[0].id}`, { reply: 'Fixed today' });
    expect((await call('asha', 'GET', '/v1/help', undefined, homes)).json.requests).toMatchObject([{ status: 'done', reply: 'Fixed today' }]);
    expect((await call('sita', 'GET', '/v1/help', undefined, hotel)).json.requests).toHaveLength(1);
    expect((await call('hari', 'GET', '/v1/help', undefined, hotel)).json.requests).toEqual([]);
    expect((await call('boss', 'GET', '/v1/admin/help')).json.requests).toHaveLength(1);
    expect((await call('boss', 'GET', '/v1/admin/help?status=done')).json.requests).toHaveLength(1);
  });

  it('shows a property without its guests or money, and points at ones that went quiet', async () => {
    await call('hari', 'POST', '/v1/leads', { name: 'Secret Guest', phone: '9876500033', source: 'phone', eventType: 'wedding', budgetPaise: 123456700 }, hotel);
    const p = (await call('boss', 'GET', `/v1/admin/properties/${hotel}`)).json;
    expect(p.used).toMatchObject({ leads: 1 });
    expect(p.people).toHaveLength(2);
    expect(JSON.stringify(p)).not.toMatch(/Secret|1234567/);
    expect((await call('boss', 'GET', '/v1/admin/properties?q=asha')).json.properties).toMatchObject([{ name: 'Asha Stays', owner: 'asha', logins: 1 }]);
    const old = `${addDays(todayIST(), -40)}T00:00:00.000Z`;
    await env.DB.prepare('UPDATE orgs SET created_at = ? WHERE id = ?').bind(old, homes).run();
    await env.DB.prepare('UPDATE audit_log SET at = ? WHERE org_id = ?').bind(old, homes).run();
    await env.DB.prepare('DELETE FROM app_opens WHERE org_id = ?').bind(homes).run();
    expect((await call('boss', 'GET', '/v1/admin')).json.attention).toMatchObject([{ name: 'Asha Stays', why: 'quiet' }]);
  });

  it('forgets a person who deletes their account', async () => {
    expect((await call('sita', 'GET', '/v1/me/export')).json).toMatchObject({ opened: [{ role: 'front_desk' }], helpMessages: [{ kind: 'idea' }] });
    expect((await call('sita', 'DELETE', '/v1/me')).status).toBe(200);
    expect((await call('boss', 'GET', '/v1/admin/logins')).json.logins).toHaveLength(1);
    expect((await call('boss', 'GET', '/v1/admin/help')).json.requests).toHaveLength(0);
  });
});
