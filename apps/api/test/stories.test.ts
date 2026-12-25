import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, hoursWorked, lateMinutes, parseTable, readDate, shiftHours, todayIST } from '@atithi/shared';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import { makeD1 } from './d1';

/** One day told by each person: the guest, the desk, a cook without a phone, HR, the waiter, the store and the owner. */
const app = createApp();
let env: Env;
let orgId = '';
const D = (n: number) => addDays(todayIST(), n);
const OWNER = 'dev:storyown:owner@story.in';
const DESK = 'dev:storydsk:desk@story.in';
const WAITER = 'dev:storywtr:waiter@story.in';
const HR = 'dev:storyhr1:hr@story.in';

/* eslint-disable @typescript-eslint/no-explicit-any -- test convenience */
async function call(token: string, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { 'content-type': 'application/json', authorization: `Bearer ${token}`, ...(orgId ? { 'x-org-id': orgId } : {}) };
  const res = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
}
const code = (r: { json: Record<string, any> }) => r.json.error?.code;
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

beforeAll(async () => {
  env = { DB: await makeD1(), FIREBASE_PROJECT_ID: 'test', AUTH_DEV_BYPASS: '1' };
  orgId = (await call(OWNER, 'POST', '/v1/orgs', { name: 'Story Hotel', venueType: 'unified', city: 'Pune', gstPercent: 18, spaces: [{ name: 'Lawn', type: 'lawn', capacityMin: 10, capacityMax: 900, basePlatePaise: 50000 }] })).json.id;
  for (const [tok, role] of [[DESK, 'front_desk'], [WAITER, 'waiter'], [HR, 'hr']] as const) {
    const invite = (await call(OWNER, 'POST', '/v1/org/invites', { role })).json.code;
    expect((await call(tok, 'POST', '/v1/orgs/join', { code: invite })).status).toBeLessThan(300);
  }
  await call(OWNER, 'POST', '/v1/rooms', { rooms: [{ number: '101', ratePaise: 100000 }, { number: '102', ratePaise: 100000 }] });
});

describe('the guest', () => {
  const guest = { guestName: 'Meera Nair', guestPhone: '9811122233' };
  const room = async (n: string) => (await call(DESK, 'GET', '/v1/rooms')).json.rooms.find((r: any) => r.number === n).id;
  let first = '';
  it('is asked for an ID at check-in, and every step is on her story', async () => {
    first = (await call(DESK, 'POST', '/v1/rooms/stays', { ...guest, roomId: await room('101'), checkIn: D(0), checkOut: D(1) })).json.id;
    expect(code(await call(DESK, 'POST', `/v1/rooms/stays/${first}/in`))).toBe('id_missing');
    await call(DESK, 'PATCH', `/v1/rooms/stays/${first}/guest`, { idType: 'aadhaar', idNumber: '123412341234', address: 'Kochi' });
    expect((await call(DESK, 'POST', `/v1/rooms/stays/${first}/in`)).status).toBe(200);
    await call(DESK, 'POST', `/v1/hotel/stays/${first}/charges`, { kind: 'laundry', description: 'Two shirts', amountPaise: 20000, gstPercent: 18 });
    expect((await call(DESK, 'POST', `/v1/rooms/stays/${first}/out`, { ok: ['balance_due', 'late_checkout'] })).status).toBe(200);
    const story = (await call(DESK, 'GET', `/v1/hotel/stays/${first}/story`)).json.events.map((e: any) => e.action);
    expect(story).toEqual(['reserved', 'stay_in', 'charge', 'stay_out']);
    expect((await call(WAITER, 'GET', `/v1/hotel/stays/${first}/story`)).status).toBe(403);
  });
  it('is remembered next time, with what she still owes', async () => {
    const g = (await call(DESK, 'GET', '/v1/rooms/stays/guest?phone=9811122233')).json.guest;
    expect(g).toMatchObject({ name: 'Meera Nair', visits: 1, hasId: true });
    expect(g.owingPaise).toBeGreaterThan(0);
    expect(JSON.stringify(g)).not.toContain('123412341234');
    const again = (await call(DESK, 'POST', '/v1/rooms/stays', { ...guest, roomId: await room('102'), checkIn: D(0), checkOut: D(1) })).json.id;
    expect((await call(DESK, 'POST', `/v1/rooms/stays/${again}/in`)).status).toBe(200);
    // Another name on the same phone does not get her ID.
    const son = (await call(DESK, 'POST', '/v1/rooms/stays', { ...guest, guestName: 'Arun Nair', roomId: await room('102'), checkIn: D(5), checkOut: D(6) })).json.id;
    expect((await call(DESK, 'GET', `/v1/hotel/stays/${son}/folio`)).json.stay.idNumber).toBeFalsy();
  });
});

describe('a cook without a phone', () => {
  let id = '';
  let badge = '';
  const scan = (c = badge) => call(HR, 'POST', '/v1/hr/scan', { code: c });
  const back = (sql: string, ...a: unknown[]) => env.DB.prepare(sql).bind(...a, id).run();
  it('checks in and out with a QR code, and a double scan does nothing', async () => {
    id = (await call(HR, 'POST', '/v1/hr/staff', { name: 'Raju', title: 'Cook', payType: 'hourly', ratePaise: 10000 })).json.id;
    badge = (await call(HR, 'GET', `/v1/hr/staff/${id}/badge`)).json.code;
    expect((await call(HR, 'GET', `/v1/hr/staff/${id}/badge`)).json.code).toBe(badge);
    expect((await scan()).json).toMatchObject({ action: 'in', name: 'Raju' });
    expect(code(await scan())).toBe('just_in');
    await back('UPDATE attendance SET check_in_at = ? WHERE staff_id = ?', ago(600));
    expect((await scan()).json.action).toBe('out');
    expect(code(await scan())).toBe('just_out');
  });
  it('works a morning and an evening shift, and the hours between are not paid', async () => {
    await back('UPDATE attendance SET check_out_at = ? WHERE staff_id = ?', ago(360));
    expect((await scan()).json).toMatchObject({ action: 'in', back: true });
    await scan();
    const reg = (await call(HR, 'GET', '/v1/hr/attendance')).json.register.find((r: any) => r.staffId === id);
    expect(reg.breakMinutes).toBe(360);
    expect(hoursWorked({ checkInAt: ago(600), checkOutAt: ago(0), breakMinutes: 360 })).toBe(4);
  });
  it('loses the card: the old code stops at once, and it stops when he leaves the job', async () => {
    const next = (await call(HR, 'POST', `/v1/hr/staff/${id}/badge/new`)).json.code;
    expect(code(await scan())).toBe('old_badge');
    expect(code(await scan('hello world'))).toBe('not_a_badge');
    expect((await call(WAITER, 'POST', '/v1/hr/scan', { code: next })).status).toBe(403);
    await call(HR, 'POST', '/v1/hr/shifts', { staffId: id, date: D(3), startTime: '09:00', endTime: '17:00' });
    expect((await call(HR, 'PATCH', `/v1/hr/staff/${id}`, { active: false })).json).toMatchObject({ shiftsRemoved: 1, stillHasLogin: false });
    expect(code(await scan(next))).toBe('inactive_staff');
  });
  it('prints a card for everyone who still works here, and only for them', async () => {
    const other = (await call(HR, 'POST', '/v1/hr/staff', { name: 'Kamla', title: 'Helper', payType: 'daily', ratePaise: 50000 })).json.id;
    const cards = (await call(HR, 'GET', '/v1/hr/badges')).json.badges;
    expect(cards.map((c: any) => c.staffId)).toEqual([other]);
    expect((await scan(cards[0].code)).json).toMatchObject({ action: 'in', name: 'Kamla' });
    expect((await call(DESK, 'GET', '/v1/hr/badges')).status).toBe(403);
    expect(JSON.stringify((await call(DESK, 'GET', '/v1/hr/staff')).json)).not.toContain('AFS.');
  });
  it('is late only after ten minutes, and night shifts have the right length', () => {
    expect(lateMinutes('2026-12-01T03:40:00Z', '09:00')).toBe(0);
    expect(lateMinutes('2026-12-01T04:00:00Z', '09:00')).toBe(30);
    expect(lateMinutes('2026-12-01T04:00:00Z', null)).toBe(0);
    expect(shiftHours('20:00', '04:00')).toBe(8);
  });
});

describe('the waiter and the store', () => {
  it('takes half in cash and half by UPI; only the cash is expected in the drawer', async () => {
    const dish = (await call(OWNER, 'POST', '/v1/cafe/menu', { name: 'Thali', pricePaise: 20000 })).json.id;
    await call(OWNER, 'POST', '/v1/cafe/tables', { name: 'T1' });
    const table = (await call(OWNER, 'GET', '/v1/cafe/tables')).json.tables[0].id;
    const order = (await call(WAITER, 'POST', '/v1/cafe/orders', { tableId: table })).json.id;
    await call(WAITER, 'POST', `/v1/cafe/orders/${order}/lines`, { lines: [{ menuItemId: dish, qty: 1 }] });
    const pay = (cash: number) => call(WAITER, 'POST', `/v1/cafe/orders/${order}/pay`, { method: 'cash', split: [{ method: 'cash', amountPaise: cash }, { method: 'upi', amountPaise: 11000 }] });
    expect(code(await pay(5000))).toBe('split_total');
    expect((await pay(10000)).json.order).toMatchObject({ payMethod: 'split', totalPaise: 21000 });
    expect((await call(OWNER, 'GET', '/v1/hotel/day-close')).json.summary.cashExpectedPaise).toBe(10000);
    expect((await call(OWNER, 'GET', '/v1/cafe/orders')).json.byMethod).toEqual({ cash: 10000, upi: 11000 });
    expect((await call(WAITER, 'GET', '/v1/cafe/in-house')).json.stays).toEqual([expect.objectContaining({ room: '102', guest: 'Meera Nair' })]);
  });
  it('pays a supplier once, and the cash leaves the drawer', async () => {
    const vendorId = (await call(OWNER, 'POST', '/v1/inventory/vendors', { name: 'Sharma Dairy' })).json.id;
    const itemId = (await call(OWNER, 'POST', '/v1/inventory/items', { name: 'Paneer', category: 'dairy', unit: 'kg', reorderLevel: 0, costPaise: 4000 })).json.id;
    const po = (await call(OWNER, 'POST', '/v1/inventory/pos', { vendorId, lines: [{ itemId, qty: 1, unitCostPaise: 4000 }] })).json.id;
    const pay = () => call(OWNER, 'POST', `/v1/inventory/pos/${po}/paid`, { amountPaise: 4000, method: 'cash' });
    expect(code(await pay())).toBe('bad_state');
    await call(OWNER, 'POST', `/v1/inventory/pos/${po}/received`, {});
    expect((await pay()).status).toBe(200);
    expect(code(await pay())).toBe('closed');
    expect((await call(OWNER, 'GET', '/v1/hotel/day-close')).json.summary.cashExpectedPaise).toBe(6000);
  });
});

describe('the owner brings an Excel file', () => {
  const imp = (text: string, more: object = {}) => call(OWNER, 'POST', '/v1/io/import/staff', { text, dryRun: false, ...more });
  const csv = '\uFEFFName;Phone;Pay Type;Pay (Rs);Joined On\r\nSita Devi;9198765432;monthly;12000;01/04/2025\r\nBad Row;12;monthly;1;';
  it('reads Indian dates, semicolons and numbers that start with 91', async () => {
    expect(parseTable('a;b\n1;2')).toEqual([['a', 'b'], ['1', '2']]);
    expect([readDate('01/04/2025'), readDate('1-4-25'), readDate('2025-04-01'), readDate('31/02/2025'), readDate('soon')]).toEqual(['2025-04-01', '2025-04-01', '2025-04-01', '', '']);
    expect((await imp(csv)).json).toMatchObject({ ok: 1, dryRun: true });
    expect((await imp(csv, { skipBad: true })).json.added).toBe(1);
    const s = await env.DB.prepare("SELECT phone, joined_on FROM staff WHERE name = 'Sita Devi'").first<any>();
    expect(s).toEqual({ phone: '9198765432', joined_on: '2025-04-01' });
  });
  it('does not double the list when the same file is added again', async () => {
    expect((await imp(csv, { skipBad: true })).json.errors[0].message).toMatch(/already on the list/);
    const leads = await call(OWNER, 'POST', '/v1/io/import/leads', { text: 'Name,Phone,Event,Event Date,Guests\nAsha,9876511111,Wedding,14/02/2027,300', dryRun: false });
    expect(leads.json.added).toBe(1);
  });
});
