import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, todayIST } from '@atithi/shared';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import { makeD1 } from './d1';

/** The awkward moments of a working day: double taps, late guests, moved dates, wrong outlets, missing rights. */
const app = createApp();
let env: Env;
let orgId = '';
const D = (n: number) => addDays(todayIST(), n);
const OWNER = 'dev:edgeown:owner@edge.in';
const GM = 'dev:edgegm1:gm@edge.in';
const DESK = 'dev:edgedsk:desk@edge.in';
const WAITER = 'dev:edgewtr:waiter@edge.in';
const CHEF = 'dev:edgechf:chef@edge.in';
const CLEANER = 'dev:edgehk1:clean@edge.in';

/* eslint-disable @typescript-eslint/no-explicit-any -- test convenience */
async function call(token: string, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { 'content-type': 'application/json', authorization: `Bearer ${token}`, ...(orgId ? { 'x-org-id': orgId } : {}) };
  const res = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
}
const code = (r: { json: Record<string, any> }) => r.json.error?.code;

let hall = '';
let bigHall = '';
beforeAll(async () => {
  env = { DB: await makeD1(), FIREBASE_PROJECT_ID: 'test', AUTH_DEV_BYPASS: '1' };
  const made = await call(OWNER, 'POST', '/v1/orgs', { name: 'Edge Hotel', venueType: 'unified', city: 'Pune', gstPercent: 18,
    spaces: [{ name: 'Small Hall', type: 'hall', capacityMin: 10, capacityMax: 100, basePlatePaise: 50000 }, { name: 'Big Lawn', type: 'lawn', capacityMin: 10, capacityMax: 900, basePlatePaise: 50000 }] });
  expect(made.status, JSON.stringify(made.json)).toBe(201);
  orgId = made.json.id;
  const spaces = (await call(OWNER, 'GET', '/v1/org/spaces')).json.spaces;
  hall = spaces.find((s: any) => s.name === 'Small Hall').id;
  bigHall = spaces.find((s: any) => s.name === 'Big Lawn').id;
  for (const [tok, role] of [[GM, 'manager'], [DESK, 'front_desk'], [WAITER, 'waiter'], [CHEF, 'kitchen'], [CLEANER, 'housekeeping']] as const) {
    const invite = (await call(OWNER, 'POST', '/v1/org/invites', { role })).json.code;
    expect((await call(tok, 'POST', '/v1/orgs/join', { code: invite })).status).toBeLessThan(300);
  }
});

const event = (more: object = {}) => ({ spaceId: hall, date: D(20), slot: 'evening', status: 'confirmed', title: 'Sharma wedding', clientName: 'Sharma', clientPhone: '9811100011', eventType: 'wedding', guests: 80, platePaise: 100000, gstPercent: 18, ...more });

describe('banquet bookings', () => {
  let id = '';
  it('warns when the hall is too small, then lets the person go on', async () => {
    const r = await call(OWNER, 'POST', '/v1/bookings', event({ guests: 300, date: D(40) }));
    expect(r.status).toBe(409);
    expect(r.json.error).toMatchObject({ code: 'over_capacity', details: { canContinue: true } });
    expect((await call(OWNER, 'POST', '/v1/bookings', event({ guests: 300, date: D(40), ok: ['over_capacity'] }))).status).toBe(201);
    expect((await call(OWNER, 'POST', '/v1/bookings', event({ date: D(-3), status: 'hold' }))).status).toBe(400);
  });

  it('keeps the payment plan equal to the total when the guest count changes', async () => {
    id = (await call(OWNER, 'POST', '/v1/bookings', event())).json.id;
    await call(OWNER, 'PATCH', `/v1/bookings/${id}`, { guests: 95 });
    const b = (await call(OWNER, 'GET', `/v1/bookings/${id}`)).json;
    expect(b.milestones.reduce((s: number, m: any) => s + m.duePaise, 0)).toBe(b.booking.quote.total);
    await call(OWNER, 'PATCH', `/v1/bookings/${id}`, { guests: 10 });
    const c = (await call(OWNER, 'GET', `/v1/bookings/${id}`)).json;
    expect(c.milestones.reduce((s: number, m: any) => s + m.duePaise, 0)).toBe(c.booking.quote.total);
  });

  it('moves an event to a new date and frees the old one; never onto a taken one', async () => {
    const other = (await call(OWNER, 'POST', '/v1/bookings', event({ date: D(21), title: 'Verma party' }))).json.id;
    expect(code(await call(OWNER, 'POST', `/v1/bookings/${id}/move`, { date: D(21) }))).toBe('slot_taken');
    expect((await call(OWNER, 'POST', `/v1/bookings/${id}/move`, { date: D(25), spaceId: bigHall })).status).toBe(200);
    expect((await call(OWNER, 'POST', '/v1/bookings', event({ title: 'New family' }))).status).toBe(201);
    const b = (await call(OWNER, 'GET', `/v1/bookings/${id}`)).json;
    expect(b.booking.date).toBe(D(25));
    expect(b.milestones.every((m: any) => !m.dueDate || m.dueDate <= D(25))).toBe(true);
    expect(other).toBeTruthy();
  });

  it('takes payments sensibly: not in the future, not on another booking, refunds by a manager only', async () => {
    expect((await call(OWNER, 'POST', `/v1/bookings/${id}/payments`, { amountPaise: 100, method: 'cash', paidOn: D(1) })).status).toBe(400);
    expect((await call(OWNER, 'POST', `/v1/bookings/${id}/payments`, { amountPaise: 100, method: 'cash', paidOn: D(0), milestoneId: 'ms_nope' })).status).toBe(404);
    expect((await call(OWNER, 'POST', `/v1/bookings/${id}/payments`, { amountPaise: 500000, method: 'cash', paidOn: D(0) })).status).toBe(201);
    expect((await call(OWNER, 'POST', `/v1/bookings/${id}/payments`, { amountPaise: 600000, method: 'cash', paidOn: D(0), refund: true })).status).toBe(400);
    expect(code(await call(OWNER, 'PATCH', `/v1/bookings/${id}`, { status: 'cancelled', cancelReason: 'Date changed' }))).toBe('has_advance');
    expect((await call(OWNER, 'PATCH', `/v1/bookings/${id}`, { status: 'cancelled', cancelReason: 'Date changed', ok: ['has_advance'] })).status).toBe(200);
    expect((await call(OWNER, 'POST', `/v1/bookings/${id}/payments`, { amountPaise: 500000, method: 'upi', paidOn: D(0), refund: true })).status).toBe(201);
    const b = (await call(OWNER, 'GET', `/v1/bookings/${id}`)).json.booking;
    expect(b).toMatchObject({ status: 'cancelled', cancelReason: 'Date changed', paidPaise: 0 });
  });

  it('extends a hold, frees an expired one, but never drops a hold that has been paid for', async () => {
    const a = (await call(OWNER, 'POST', '/v1/bookings', event({ status: 'hold', date: D(50) }))).json;
    const longer = await call(OWNER, 'POST', `/v1/bookings/${a.id}/hold`, { hours: 24 });
    expect(Date.parse(longer.json.holdExpiresAt)).toBeGreaterThan(Date.parse(a.holdExpiresAt));
    const b = (await call(OWNER, 'POST', '/v1/bookings', event({ status: 'hold', date: D(51) }))).json;
    await call(OWNER, 'POST', `/v1/bookings/${b.id}/payments`, { amountPaise: 100000, method: 'upi', paidOn: D(0) });
    await env.DB.prepare('UPDATE bookings SET hold_expires_at = ? WHERE id IN (?, ?)').bind('2020-01-01T00:00:00.000Z', a.id, b.id).run();
    await call(OWNER, 'GET', '/v1/dashboard');
    expect((await call(OWNER, 'GET', `/v1/bookings/${a.id}`)).json.booking.status).toBe('cancelled');
    expect((await call(OWNER, 'GET', `/v1/bookings/${b.id}`)).json.booking.status).toBe('hold');
  });

  it("hides money and the client's number from the kitchen", async () => {
    const list = (await call(CHEF, 'GET', `/v1/bookings?from=${D(0)}&to=${D(60)}`)).json.bookings;
    expect(list.length).toBeGreaterThan(0);
    for (const b of list) {
      expect(b.quote).toBeUndefined();
      expect(b.clientPhone).toBeUndefined();
    }
  });

  it('asks before adding the same lead twice', async () => {
    const lead = { name: 'Asha', phone: '9812345678', source: 'phone', eventType: 'wedding' };
    expect((await call(OWNER, 'POST', '/v1/leads', lead)).status).toBe(201);
    expect(code(await call(OWNER, 'POST', '/v1/leads', lead))).toBe('duplicate_lead');
    expect((await call(OWNER, 'POST', '/v1/leads', { ...lead, ok: ['duplicate_lead'] })).status).toBe(201);
    expect((await call(OWNER, 'GET', '/v1/leads?q=%2B91%2098123%2045678')).json.leads).toHaveLength(2);
  });
});

describe('cafe and stock', () => {
  let rice = '';
  let dish = '';
  let cafe = '';
  let bar = '';
  const newOrder = async (tableId?: string) => (await call(OWNER, 'POST', '/v1/cafe/orders', tableId ? { tableId } : {})).json.id as string;
  const onHand = async () => (await call(OWNER, 'GET', '/v1/inventory/items')).json.items.find((i: any) => i.itemId === rice);

  it('pays a bill once even when two phones tap together, and takes stock once', async () => {
    cafe = (await call(OWNER, 'POST', '/v1/org/outlets', { name: 'Cafe', type: 'cafe' })).json.ids[0];
    bar = (await call(OWNER, 'POST', '/v1/org/outlets', { name: 'Bar', type: 'bar' })).json.ids[0];
    rice = (await call(OWNER, 'POST', '/v1/inventory/items', { name: 'Rice', category: 'grocery', unit: 'kg', reorderLevel: 1, costPaise: 6000, openingQty: 20 })).json.id;
    dish = (await call(OWNER, 'POST', '/v1/cafe/menu', { name: 'Pulao', pricePaise: 20000, lines: [{ itemId: rice, qty: 1 }] })).json.id;
    const o = await newOrder();
    await call(OWNER, 'POST', `/v1/cafe/orders/${o}/lines`, { lines: [{ menuItemId: dish, qty: 2 }] });
    expect(code(await call(OWNER, 'POST', `/v1/cafe/orders/${o}/pay`, { method: 'cash', expectedSubtotalPaise: 20000 }))).toBe('bill_changed');
    const both = await Promise.all([1, 2].map(() => call(OWNER, 'POST', `/v1/cafe/orders/${o}/pay`, { method: 'cash' })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await onHand()).onHand).toBe(18);
  });

  it('lets only a manager remove food the kitchen already has, and asks why', async () => {
    const o = await newOrder();
    const lines = (await call(OWNER, 'POST', `/v1/cafe/orders/${o}/lines`, { lines: [{ menuItemId: dish, qty: 1 }] })).json.order.lines;
    await call(OWNER, 'POST', `/v1/cafe/orders/${o}/kot`);
    expect((await call(WAITER, 'DELETE', `/v1/cafe/orders/${o}/lines/${lines[0].id}`)).status).toBe(409);
    expect((await call(WAITER, 'POST', `/v1/cafe/orders/${o}/cancel`, { reason: 'Guest left' })).status).toBe(403);
    expect((await call(GM, 'POST', `/v1/cafe/orders/${o}/cancel`, {})).status).toBe(400);
    expect((await call(GM, 'POST', `/v1/cafe/orders/${o}/cancel`, { reason: 'Guest left' })).status).toBe(200);
  });

  it('moves a party to a free table only, and keeps a busy table from being removed', async () => {
    await call(OWNER, 'POST', '/v1/cafe/tables', { tables: ['T1', 'T2'].map((name) => ({ name, outletId: cafe })) });
    const t = (await call(OWNER, 'GET', '/v1/cafe/tables')).json.tables;
    const [a, b] = ['T1', 'T2'].map((n) => t.find((x: any) => x.name === n).id);
    const o1 = await newOrder(a);
    const o2 = await newOrder(b);
    expect(code(await call(OWNER, 'POST', `/v1/cafe/orders/${o1}/move`, { tableId: b }))).toBe('table_busy');
    expect((await call(OWNER, 'POST', `/v1/cafe/orders/${o2}/cancel`, {})).status).toBe(200);
    expect((await call(OWNER, 'POST', `/v1/cafe/orders/${o1}/move`, { tableId: b })).json.order.tableName).toBe('T2');
    expect(code(await call(OWNER, 'DELETE', `/v1/cafe/tables/${b}`))).toBe('table_busy');
  });

  it('counts the main store without touching the cafe shelf', async () => {
    expect((await call(OWNER, 'POST', '/v1/stock/transfers', { from: null, to: cafe, lines: [{ itemId: rice, qty: 5 }] })).status).toBe(201);
    expect((await onHand()).mainQty).toBe(13);
    expect((await call(OWNER, 'POST', '/v1/inventory/moves', { itemId: rice, type: 'issue', qty: 15 })).status).toBe(409);
    await call(OWNER, 'POST', '/v1/inventory/count', { counts: [{ itemId: rice, counted: 13 }] });
    expect((await onHand()).onHand).toBe(18);
    expect(code(await call(OWNER, 'PATCH', `/v1/inventory/items/${rice}`, { unit: 'g' }))).toBe('unit_in_use');
    expect(bar).toBeTruthy();
  });

  it('receives a purchase order once and keeps the old price when the new one is blank', async () => {
    const vendorId = (await call(OWNER, 'POST', '/v1/inventory/vendors', { name: 'Gupta Traders' })).json.id;
    expect((await call(OWNER, 'POST', '/v1/inventory/pos', { vendorId, lines: [{ itemId: rice, qty: 1, unitCostPaise: 1 }, { itemId: rice, qty: 2, unitCostPaise: 1 }] })).status).toBe(400);
    const po = (await call(OWNER, 'POST', '/v1/inventory/pos', { vendorId, lines: [{ itemId: rice, qty: 10, unitCostPaise: 0 }] })).json.id;
    const both = await Promise.all([1, 2].map(() => call(OWNER, 'POST', `/v1/inventory/pos/${po}/received`, {})));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const i = await onHand();
    expect(i.onHand).toBe(28);
    expect(i.costPaise).toBe(6000);
  });

  it('shows a day with many bills within the free plan limits', async () => {
    for (let n = 0; n < 40; n++) {
      const o = await newOrder();
      await call(OWNER, 'POST', `/v1/cafe/orders/${o}/lines`, { lines: [{ menuItemId: dish, qty: 1 }] });
      await call(OWNER, 'POST', `/v1/cafe/orders/${o}/pay`, { method: 'upi' });
    }
    const real = env.DB;
    let calls = 0;
    const DB = new Proxy(real, { get: (t, k) => (k === 'prepare' ? (sql: string) => { calls++; return t.prepare(sql); } : typeof (t as any)[k] === 'function' ? (t as any)[k].bind(t) : (t as any)[k]) });
    env = { ...env, DB };
    for (const path of ['/v1/cafe/orders', '/v1/dashboard', '/v1/command', '/v1/inbox', '/v1/search?q=ri']) {
      calls = 0;
      expect((await call(OWNER, 'GET', path)).status, path).toBe(200);
      expect(calls, path).toBeLessThan(45);
    }
    env = { ...env, DB: real };
  }, 30_000);
});

describe('rooms', () => {
  let r1 = '';
  let r2 = '';
  const stay = async (roomId: string, a = 0, b = 2) => (await call(DESK, 'POST', '/v1/rooms/stays', { roomId, guestName: 'Ravi Rao', idType: 'aadhaar', idNumber: '999988887777', checkIn: D(a), checkOut: D(b) })).json.id as string;
  it('never puts two guests in one room, and warns about a dirty one', async () => {
    await call(OWNER, 'POST', '/v1/rooms', { rooms: [{ number: '1', ratePaise: 100000 }, { number: '2', ratePaise: 100000 }] });
    const rooms = (await call(DESK, 'GET', '/v1/rooms')).json.rooms;
    [r1, r2] = ['1', '2'].map((n) => rooms.find((r: any) => r.number === n).id) as [string, string];
    const a = await stay(r1);
    await call(DESK, 'PATCH', `/v1/hotel/rooms/${r1}/hk`, { status: 'dirty' });
    expect(code(await call(DESK, 'POST', `/v1/rooms/stays/${a}/in`))).toBe('room_dirty');
    expect((await call(DESK, 'POST', `/v1/rooms/stays/${a}/in`, { ok: ['room_dirty'] })).status).toBe(200);
    // Stays one night too long: still on the list, still filling the room.
    await env.DB.prepare('UPDATE stays SET check_in = ?, check_out = ? WHERE id = ?').bind(D(-2), D(-1), a).run();
    await env.DB.prepare('DELETE FROM room_nights WHERE stay_id = ?').bind(a).run();
    expect((await call(DESK, 'GET', '/v1/rooms/stays')).json.stays.find((s: any) => s.id === a).overdue).toBe(true);
    const cc = (await call(OWNER, 'GET', '/v1/command')).json;
    expect(cc.rooms).toMatchObject({ overdue: 1, occupied: 1 });
    expect(cc.rooms.floorMap.find((r: any) => r.id === r1).state).toBe('overdue');
    const b = await stay(r1);
    expect(code(await call(DESK, 'POST', `/v1/rooms/stays/${b}/in`, { ok: ['room_dirty'] }))).toBe('room_occupied');
    expect((await call(DESK, 'POST', `/v1/rooms/stays/${b}/change`, { roomId: r2 })).json.stay.roomNumber).toBe('2');
    expect((await call(DESK, 'POST', `/v1/rooms/stays/${b}/in`)).status).toBe(200);
  });

  it('gives each guest one invoice number even on a double tap', async () => {
    const b = (await call(DESK, 'GET', '/v1/rooms/stays')).json.stays.find((s: any) => s.roomNumber === '2');
    const both = await Promise.all([1, 2].map(() => call(DESK, 'POST', `/v1/rooms/stays/${b.id}/out`, { ok: ['balance_due'] })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await env.DB.prepare('SELECT invoice_seq AS n FROM orgs WHERE id = ?').bind(orgId).first<{ n: number }>())?.n).toBe(1);
    const gst = (await call(OWNER, 'GET', '/v1/command/gst')).json;
    expect(gst.invoices).toHaveLength(1);
    expect(gst.invoices[0].date).toBe(D(0));
  });
});

describe('who sees what', () => {
  it('shows each role only its own work', async () => {
    const keys = async (t: string) => ((await call(t, 'GET', '/v1/inbox')).json.items as { key: string }[]).map((i) => i.key);
    expect(await keys(CLEANER)).toContain('dirty');
    for (const k of ['approvals', 'leads', 'overstays', 'bills']) expect(await keys(CLEANER)).not.toContain(k);
    expect(await keys(DESK)).toContain('overstays');
    expect(await keys(OWNER)).toContain('leads');
    const home = (await call(CLEANER, 'GET', '/v1/dashboard')).json;
    expect(home.todayEvents).toEqual([]);
    expect(home.weekEvents).toEqual([]);
    expect(home.money).toBeUndefined();
    expect(home.rooms.total).toBe(2);
  });

  it('finds records only for people who may open them', async () => {
    const kinds = async (t: string, q: string) => new Set(((await call(t, 'GET', `/v1/search?q=${q}`)).json.hits as { kind: string }[]).map((h) => h.kind));
    expect(await kinds(OWNER, 'Asha')).toEqual(new Set(['Lead']));
    expect((await kinds(CLEANER, 'Asha')).size).toBe(0);
    expect((await kinds(CHEF, '98111')).size).toBe(0); // a client's number is not a way in for the kitchen
    expect((await kinds(OWNER, '%25%25')).has('Lead')).toBe(true); // wildcards alone match like an empty word, still inside this property
  });

  it('locks a shared-phone PIN after five wrong tries', async () => {
    const id = (await call(OWNER, 'POST', '/v1/hr/staff', { name: 'Mohan', payType: 'daily', ratePaise: 50000 })).json.id;
    expect((await call(OWNER, 'PUT', `/v1/team/staff/${id}/pin`, { pin: '4321' })).status).toBeLessThan(300);
    const tryPin = async (pin: string) => (await app.request('/v1/team/pin-check', { method: 'POST', headers: { authorization: `Bearer ${DESK}`, 'x-org-id': orgId, 'x-staff-pin': `${id}:${pin}` } }, env)).status;
    expect(await tryPin('4321')).toBe(200);
    for (let i = 0; i < 5; i++) await tryPin('0000');
    expect(await tryPin('4321')).toBe(429);
  });

  it('hides money in the command centre from an approver without that right', async () => {
    const members = (await call(OWNER, 'GET', '/v1/org/members')).json.members;
    const gm = members.find((m: any) => m.email === 'gm@edge.in');
    expect((await call(OWNER, 'PATCH', `/v1/org/members/${gm.uid}`, { perms: ['approvals.manage', 'events.view'] })).status).toBe(200);
    const cc = (await call(GM, 'GET', '/v1/command')).json;
    expect(cc.money).toBeUndefined();
    expect(cc.outlets).toEqual([]);
    expect((await call(GM, 'GET', '/v1/command/budget')).status).toBe(403);
  });
});
