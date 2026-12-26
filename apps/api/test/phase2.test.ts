import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, todayIST } from '@atithi/shared';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import { makeD1 } from './d1';

const app = createApp();
let env: Env;
let orgId = '';
let hallId = '';
const D = (n: number) => addDays(todayIST(), n);

const OWNER = 'dev:owner02:owner2@venue.in';
const WAITER = 'dev:waiter1:waiter@venue.in';
const CHEF = 'dev:chef002:chef2@venue.in';

async function call(token: string, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { 'content-type': 'application/json', authorization: `Bearer ${token}` };
  if (orgId) headers['x-org-id'] = orgId;
  const res = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  const json = (await res.json()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- test convenience
  return { status: res.status, json };
}

beforeAll(async () => {
  env = { DB: await makeD1(), FIREBASE_PROJECT_ID: 'test', AUTH_DEV_BYPASS: '1' };
  const r = await call(OWNER, 'POST', '/v1/orgs', {
    name: 'Royal Palace', venueType: 'unified', city: 'Jaipur', gstPercent: 18, upiId: 'royal@okicici',
    spaces: [{ name: 'Darbar Hall', type: 'hall', capacityMin: 50, capacityMax: 600, basePlatePaise: 100000 }],
  });
  orgId = r.json.id;
  hallId = (await call(OWNER, 'GET', '/v1/org/spaces')).json.spaces[0].id;
  for (const [tok, role] of [[WAITER, 'staff'], [CHEF, 'kitchen']] as const) {
    const code = (await call(OWNER, 'POST', '/v1/org/invites', { role })).json.code;
    await call(tok, 'POST', '/v1/orgs/join', { code });
  }
});

describe('HRMS', () => {
  let ramId = '';
  it('adds staff linked to an app login; staff cannot manage HR', async () => {
    const bad = await call(OWNER, 'POST', '/v1/hr/staff', { name: 'Ram', payType: 'monthly', ratePaise: 1_560_000, uid: 'nobody' });
    expect(bad.status).toBe(400);
    const r = await call(OWNER, 'POST', '/v1/hr/staff', { name: 'Ram Kumar', title: 'Waiter', payType: 'monthly', ratePaise: 1_560_000, uid: 'waiter1' });
    expect(r.status).toBe(201);
    ramId = r.json.id;
    await call(OWNER, 'POST', '/v1/hr/staff', { name: 'Shyam', title: 'Helper', payType: 'daily', ratePaise: 60_000 });
    expect((await call(WAITER, 'GET', '/v1/hr/staff')).status).toBe(403);
  });

  it('checks in and out with the kiosk code, refusing a wrong one', async () => {
    const k = await call(OWNER, 'GET', '/v1/hr/kiosk');
    expect(k.json.code).toMatch(/^\d{6}$/);
    const wrong = String((Number(k.json.code) + 1) % 1_000_000).padStart(6, '0');
    expect((await call(WAITER, 'POST', '/v1/hr/checkin', { code: wrong })).status).toBe(400);
    expect((await call(CHEF, 'POST', '/v1/hr/checkin', { code: k.json.code })).status).toBe(409); // chef has no staff profile
    expect((await call(WAITER, 'POST', '/v1/hr/checkin', { code: k.json.code })).json.action).toBe('in');
    // A second tap in the same minute must not check the person out.
    expect((await call(WAITER, 'POST', '/v1/hr/checkin', { code: k.json.code })).json.error.code).toBe('just_in');
    await env.DB.prepare('UPDATE attendance SET check_in_at = ? WHERE staff_id = ?').bind(new Date(Date.now() - 600_000).toISOString(), ramId).run();
    expect((await call(WAITER, 'POST', '/v1/hr/checkin', { code: k.json.code })).json.action).toBe('out');
    expect((await call(WAITER, 'POST', '/v1/hr/checkin', { code: k.json.code })).status).toBe(409);
    const reg = await call(OWNER, 'GET', '/v1/hr/attendance');
    expect(reg.json.register.find((x: { staffId: string }) => x.staffId === ramId)).toMatchObject({ status: 'present', method: 'kiosk' });
  });

  it('marks attendance by hand and computes payroll (+CSV)', async () => {
    const staff = (await call(OWNER, 'GET', '/v1/hr/staff')).json.staff;
    const shyam = staff.find((s: { name: string }) => s.name === 'Shyam').id;
    expect((await call(OWNER, 'POST', '/v1/hr/attendance', { staffId: shyam, date: D(0), status: 'half_day' })).status).toBe(200);
    const p = await call(OWNER, 'GET', `/v1/hr/payroll?month=${D(0).slice(0, 7)}`);
    const ram = p.json.rows.find((r: { staffId: string }) => r.staffId === ramId);
    expect(ram.paidDays).toBe(1);
    expect(ram.payPaise).toBe(60_000); // ₹15,600 / 26 days
    expect(p.json.rows.find((r: { name: string }) => r.name === 'Shyam').payPaise).toBe(30_000);
    const csv = await call(OWNER, 'GET', `/v1/hr/payroll?month=${D(0).slice(0, 7)}&format=csv`);
    expect(csv.json.csv.split('\n')[0]).toContain('Paid days');
  });

  it('plans shifts and tasks; staff see and close only their own', async () => {
    expect((await call(OWNER, 'POST', '/v1/hr/shifts', { shifts: [{ staffId: ramId, date: D(1), startTime: '17:00', endTime: '23:30', roleNote: 'Starters counter' }] })).status).toBe(201);
    const t = await call(OWNER, 'POST', '/v1/hr/tasks', { title: 'Set up stage lights', staffId: ramId, dueDate: D(1) });
    const other = await call(OWNER, 'POST', '/v1/hr/tasks', { title: 'Count chairs' });
    const me = await call(WAITER, 'GET', '/v1/hr/me');
    expect(me.json.staff.name).toBe('Ram Kumar');
    expect(me.json.shifts).toHaveLength(1);
    expect(me.json.tasks.map((x: { id: string }) => x.id)).toEqual([t.json.id]);
    expect((await call(WAITER, 'POST', `/v1/hr/tasks/${other.json.id}/done`)).status).toBe(403);
    expect((await call(WAITER, 'POST', `/v1/hr/tasks/${t.json.id}/done`)).status).toBe(200);
    expect((await call(WAITER, 'GET', '/v1/hr/tasks')).json.tasks).toHaveLength(0);
  });
});

describe('cafe', () => {
  let tableId = '';
  let chai = '';
  let maggi = '';
  let milk = '';
  it('sets up stock, a menu with recipes and tables', async () => {
    milk = (await call(CHEF, 'POST', '/v1/inventory/items', { name: 'Milk', category: 'dairy', unit: 'l', reorderLevel: 2, costPaise: 6000, openingQty: 10 })).json.id;
    chai = (await call(CHEF, 'POST', '/v1/cafe/menu', { name: 'Masala Chai', category: 'beverages', pricePaise: 4000, lines: [{ itemId: milk, qty: 0.15 }] })).json.id;
    maggi = (await call(CHEF, 'POST', '/v1/cafe/menu', { name: 'Veg Maggi', category: 'snacks', pricePaise: 8000 })).json.id;
    expect((await call(WAITER, 'POST', '/v1/cafe/menu', { name: 'X', pricePaise: 1 })).status).toBe(403);
    await call(CHEF, 'POST', '/v1/cafe/tables', { tables: [{ name: 'T1' }, { name: 'T2', seats: 2 }] });
    const t = await call(WAITER, 'GET', '/v1/cafe/tables');
    expect(t.json.tables).toHaveLength(2);
    tableId = t.json.tables[0].id;
    const menu = await call(WAITER, 'GET', '/v1/cafe/menu');
    expect(menu.json.menu[0].costPaise).toBeUndefined(); // waiter sees no food cost
  });

  it('takes an order, sends a KOT, bills with GST and uses stock', async () => {
    const o = await call(WAITER, 'POST', '/v1/cafe/orders', { tableId, guestPhone: '9811122233' });
    expect((await call(WAITER, 'POST', '/v1/cafe/orders', { tableId })).status).toBe(409);
    const id = o.json.id;
    const added = await call(WAITER, 'POST', `/v1/cafe/orders/${id}/lines`, { lines: [{ menuItemId: chai, qty: 4 }, { menuItemId: maggi, qty: 1, note: 'less spicy' }] });
    expect(added.json.order.subtotalPaise).toBe(24000);
    const kot = await call(WAITER, 'POST', `/v1/cafe/orders/${id}/kot`);
    expect(kot.json.slip).toContain('4 × Masala Chai');
    expect((await call(CHEF, 'GET', '/v1/cafe/kitchen')).json.lines).toHaveLength(2);
    const sentLine = added.json.order.lines[0].id;
    expect((await call(WAITER, 'DELETE', `/v1/cafe/orders/${id}/lines/${sentLine}`)).status).toBe(409);
    const bill = await call(WAITER, 'GET', `/v1/cafe/orders/${id}/bill`);
    expect(bill.json.order.totalPaise).toBe(25200); // 240 + 5% GST
    expect(bill.json.upi).toContain('am=252.00');
    const paid = await call(WAITER, 'POST', `/v1/cafe/orders/${id}/pay`, { method: 'upi' });
    expect(paid.json.order.status).toBe('paid');
    const stock = await call(CHEF, 'GET', '/v1/inventory/items');
    expect(stock.json.items.find((i: { itemId: string }) => i.itemId === milk).onHand).toBe(9.4);
    expect((await call(OWNER, 'GET', '/v1/cafe/orders')).json.salesPaise).toBe(25200);
    expect((await call(WAITER, 'GET', '/v1/cafe/orders')).json.salesPaise).toBeUndefined();
    expect((await call(CHEF, 'GET', '/v1/cafe/kitchen')).json.lines).toHaveLength(0); // a paid table has eaten
  });

  it('keeps a takeaway paid up front on the kitchen screen until it is served', async () => {
    const { id } = (await call(WAITER, 'POST', '/v1/cafe/orders', { guestName: 'Pickup' })).json;
    await call(WAITER, 'POST', `/v1/cafe/orders/${id}/lines`, { lines: [{ menuItemId: maggi, qty: 1 }] });
    await call(WAITER, 'POST', `/v1/cafe/orders/${id}/kot`);
    expect((await call(WAITER, 'POST', `/v1/cafe/orders/${id}/pay`, { method: 'cash' })).json.order.status).toBe('paid');
    const waiting = (await call(CHEF, 'GET', '/v1/cafe/kitchen')).json.lines;
    expect(waiting).toHaveLength(1);
    await call(CHEF, 'POST', `/v1/cafe/kitchen/${waiting[0].id}/served`);
    expect((await call(CHEF, 'GET', '/v1/cafe/kitchen')).json.lines).toHaveLength(0);
  });
});

describe('hotel rooms', () => {
  let r101 = '';
  it('never sells the same room night twice', async () => {
    await call(OWNER, 'POST', '/v1/rooms', { rooms: [{ number: '101', ratePaise: 250000 }, { number: '102', ratePaise: 250000 }] });
    expect((await call(OWNER, 'POST', '/v1/rooms', { number: '101', ratePaise: 1 })).status).toBe(409);
    r101 = (await call(OWNER, 'GET', '/v1/rooms')).json.rooms[0].id;
    const a = await call(OWNER, 'POST', '/v1/rooms/stays', { roomId: r101, guestName: 'Mehta family', guestPhone: '9811122233', checkIn: D(0), checkOut: D(3) });
    expect(a.status).toBe(201);
    const clash = await call(OWNER, 'POST', '/v1/rooms/stays', { roomId: r101, guestName: 'Gupta', checkIn: D(2), checkOut: D(4) });
    expect(clash.status).toBe(409);
    expect(clash.json.error.details.conflict.guest_name).toBe('Mehta family');
    expect((await call(OWNER, 'POST', '/v1/rooms/stays', { roomId: r101, guestName: 'Gupta', checkIn: D(3), checkOut: D(4) })).status).toBe(201);
    const grid = await call(OWNER, 'GET', `/v1/rooms/grid?from=${D(0)}&days=4`);
    expect(grid.json.occupancy.map((o: { taken: number }) => o.taken)).toEqual([1, 1, 1, 1]);
    // Check in, leave a day early: the last night frees up.
    expect((await call(OWNER, 'POST', `/v1/rooms/stays/${a.json.id}/out`)).status).toBe(409);
    expect((await call(OWNER, 'POST', `/v1/rooms/stays/${a.json.id}/in`, { ok: ['id_missing'] })).status).toBe(200);
    // Money is still due: the desk is told first, and may go on.
    const warn = await call(OWNER, 'POST', `/v1/rooms/stays/${a.json.id}/out`);
    expect(warn.json.error).toMatchObject({ code: 'balance_due', details: { canContinue: true } });
    const out = await call(OWNER, 'POST', `/v1/rooms/stays/${a.json.id}/out`, { ok: ['balance_due'] });
    expect(out.json.stay.checkOut).toBe(D(1));
    expect((await call(OWNER, 'POST', '/v1/rooms/stays', { roomId: r101, guestName: 'Walk-in', checkIn: D(1), checkOut: D(3) })).status).toBe(201);
    expect((await call(CHEF, 'GET', '/v1/rooms/stays')).status).toBe(403);
  });

  it('shows one customer across cafe and rooms', async () => {
    const c = await call(OWNER, 'GET', '/v1/customers/9811122233');
    expect(c.json.name).toBe('Mehta family');
    expect(c.json.cafe.visits).toBe(1);
    expect(c.json.stays).toHaveLength(1);
  });
});

describe('reports and forecasts', () => {
  it('learns turnout from past events and predicts plates', async () => {
    for (const [n, actual] of [[-30, 410], [-20, 400], [-10, 420]] as const) {
      const b = await call(OWNER, 'POST', '/v1/bookings', { spaceId: hallId, date: D(n), slot: 'evening', status: 'confirmed', title: `Wedding ${n}`, clientName: 'Past Client', clientPhone: '9822233344', eventType: 'wedding', guests: 500, platePaise: 100000, gstPercent: 18, ok: ['past_date'] });
      await call(OWNER, 'PATCH', `/v1/bookings/${b.json.id}`, { status: 'completed', actualGuests: actual });
    }
    const up = await call(OWNER, 'POST', '/v1/bookings', { spaceId: hallId, date: D(15), slot: 'evening', status: 'hold', title: 'Upcoming wedding', clientName: 'Next Client', clientPhone: '9833344455', eventType: 'wedding', guests: 300, platePaise: 100000, gstPercent: 18 });
    const p = await call(CHEF, 'GET', `/v1/insights/plates/${up.json.id}`);
    expect(p.json.ratio).toBeCloseTo(0.82);
    expect(p.json.plates).toBe(254);
  });

  it('suggests a price and stock demand', async () => {
    const pr = await call(OWNER, 'GET', `/v1/insights/price?date=${D(15)}&spaceId=${hallId}`);
    expect(pr.json.suggestedPlatePaise).toBeGreaterThanOrEqual(90000);
    expect(pr.json.reasons.length).toBeGreaterThan(0);
    expect((await call(CHEF, 'GET', `/v1/insights/price?date=${D(15)}&spaceId=${hallId}`)).status).toBe(403);
    const d = await call(CHEF, 'GET', '/v1/insights/demand?days=7');
    expect(d.json.items[0]).toHaveProperty('gap');
  });

  it('gives the owner monthly figures; others cannot see reports', async () => {
    const r = await call(OWNER, 'GET', '/v1/reports?months=3');
    expect(r.status).toBe(200);
    const thisMonth = r.json.months[r.json.months.length - 1];
    expect(thisMonth.month).toBe(D(0).slice(0, 7));
    expect(thisMonth.cafeSalesPaise).toBe(32000); // the table bill and the takeaway, before GST
    expect(thisMonth.roomRevenuePaise).toBeGreaterThan(0);
    expect((await call(CHEF, 'GET', '/v1/reports')).status).toBe(403);
  });
});
