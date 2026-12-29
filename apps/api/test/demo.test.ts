import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, todayIST } from '@atithi/shared';
import demo, { moveDates, resetDemo } from '../src/demo';
import type { Env } from '../src/env';
import { makeD1 } from './d1';

/** The separate demo server: anyone picks a job, everything is filled, and it can always start again. */
const T = 60_000;
let env: Env & { DEMO?: string };
const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined, props: {} } as unknown as ExecutionContext;
/* eslint-disable @typescript-eslint/no-explicit-any -- test convenience */
async function call(who: string, method: string, path: string, body?: unknown, e = env) {
  const orgs = who && path !== '/v1/me' ? (await call(who, 'GET', '/v1/me')).json.orgs : [];
  const res = await demo.fetch(new Request(`https://demo.test${path}`, { method, headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer dev:demo-${who}:${who}@demo.atithiflow.in` } : {}), ...(orgs?.[0] ? { 'x-org-id': orgs[0].id } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), e, ctx);
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
}
beforeAll(async () => {
  env = { DB: await makeD1(), AUTH_DEV_BYPASS: '1', DEMO: '1', FIREBASE_PROJECT_ID: 'demo-only' } as Env & { DEMO?: string };
}, T);

describe('demo server', () => {
  it('moves whole days for the past and exact time for today', () => {
    const from = Date.parse('2026-12-29T10:00:00Z');
    const to = Date.parse('2027-01-02T12:30:00Z');
    expect(moveDates('2026-12-29', from, to)).toBe('2027-01-02');
    expect(moveDates('Closed 2026-12-28, open', from, to)).toBe('Closed 2027-01-01, open');
    expect(moveDates('2026-12-28T04:00:00.000Z', from, to)).toBe('2027-01-01T04:00:00.000Z');
    expect(moveDates('2026-12-29T09:30:00.000Z', from, to)).toBe('2027-01-02T12:00:00.000Z');
    expect(moveDates('Room 101', from, to)).toBe('Room 101');
  });

  it('fills itself on the first visit, and every job gets in with a role', async () => {
    const roles: Record<string, string> = { owner: 'owner', manager: 'manager', sales: 'sales', frontdesk: 'front_desk', captain: 'captain', waiter: 'waiter', kitchen: 'kitchen', store: 'store', housekeeping: 'housekeeping', maintenance: 'maintenance', hr: 'hr', accounts: 'accounts', staff: 'staff', nina: 'owner', ravi: 'caretaker' };
    for (const [who, role] of Object.entries(roles)) {
      const me = (await call(who, 'GET', '/v1/me')).json;
      expect([who, me.orgs?.[0]?.role]).toEqual([who, role]);
      expect(me.user.consent.version).toBe('2026-12');
    }
  }, T);

  it('works like the real thing, then starts again', async () => {
    const tables = (await call('waiter', 'GET', '/v1/cafe/tables')).json.tables as { id: string; name: string }[];
    const count = async () => (await env.DB.prepare('SELECT COUNT(*) AS n FROM orders').first<{ n: number }>())!.n;
    const before = await count();
    expect((await call('waiter', 'POST', '/v1/cafe/orders', { tableId: tables.find((t) => t.name === 'T2')!.id })).status).toBe(201);
    expect(await count()).toBe(before + 1);
    // Fresh data is under a minute old, so a second tap does nothing; later it does.
    expect((await call('', 'POST', '/demo/reset')).status).toBe(200);
    expect(await count()).toBe(before + 1);
    await env.DB.prepare("UPDATE orgs SET created_at = ?").bind(new Date(Date.now() - 120_000).toISOString()).run();
    expect((await call('', 'POST', '/demo/reset')).status).toBe(200);
    expect(await count()).toBe(before);
  }, T);

  it('keeps dates current whenever it starts', async () => {
    const later = Date.now() + 40 * 86_400_000;
    await resetDemo(env.DB, later);
    const day = todayIST(new Date(later));
    const wed = await env.DB.prepare("SELECT date FROM bookings WHERE title = 'Sharma Wedding'").first<{ date: string }>();
    expect(wed!.date).toBe(day);
    const last = await env.DB.prepare('SELECT MAX(date) AS d FROM day_closes').first<{ d: string }>();
    expect(last!.d).toBe(addDays(day, -1));
  }, T);

  it('is shut unless both demo switches are on', async () => {
    expect((await call('', 'POST', '/demo/reset', undefined, { ...env, DEMO: undefined })).status).toBe(404);
    expect((await call('', 'GET', '/v1/health', undefined, { ...env, AUTH_DEV_BYPASS: '0' })).status).toBe(404);
  }, T);
});
