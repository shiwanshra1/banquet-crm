import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, ROLES, todayIST, type Role } from '@atithi/shared';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import { makeD1 } from './d1';

/**
 * One full day at one hotel. All 13 roles do their own part and hand work to the next person:
 * the owner opens the hotel, the team joins, a guest stays, a cafe table eats, a wedding happens, and accounts close the day.
 */
const app = createApp();
let env: Env;
let orgId = '';
const D = (n: number) => addDays(todayIST(), n);

/* eslint-disable @typescript-eslint/no-explicit-any -- test convenience */
async function call(who: Role, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { 'content-type': 'application/json', authorization: `Bearer dev:day-${who}:${who}@day.in`, ...(orgId ? { 'x-org-id': orgId } : {}) };
  const res = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
}
/** The step must work; when it does not, say who was doing what and what the app answered. */
async function does(who: Role, method: string, path: string, body?: unknown) {
  const r = await call(who, method, path, body);
  if (r.status > 299) throw new Error(`${who} ${method} ${path} → ${r.status} ${JSON.stringify(r.json)}`);
  return r.json;
}
const get = (who: Role, path: string) => does(who, 'GET', path);
const post = (who: Role, path: string, body: unknown = {}) => does(who, 'POST', path, body);
const patch = (who: Role, path: string, body: unknown) => does(who, 'PATCH', path, body);
/** The app must stop or warn here, with this reason. */
async function stops(reason: string, who: Role, method: string, path: string, body?: unknown) {
  const r = await call(who, method, path, body);
  expect(`${r.status > 299 ? 'stopped' : 'allowed'}: ${r.json.error?.code}`, `${who} ${method} ${path}`).toBe(`stopped: ${reason}`);
}
const by = (list: any[], key: string, value: unknown) => {
  const x = list.find((i) => i[key] === value);
  if (!x) throw new Error(`No ${key}=${String(value)} in ${JSON.stringify(list).slice(0, 400)}`);
  return x;
};

// Caretakers belong to Airbnb properties only; their story is in homes.test.ts.
const TEAM = ROLES.filter((r) => r !== 'owner' && r !== 'caretaker');
const id: Record<string, string> = {};
const staff: Record<string, string> = {};
const room = async (n: string) => by((await get('front_desk', '/v1/rooms')).rooms, 'number', n).id as string;
const hk = async (n: string) => by((await get('housekeeping', '/v1/hotel/housekeeping')).rooms, 'number', n).hkStatus as string;

beforeAll(async () => {
  env = { DB: await makeD1(), FIREBASE_PROJECT_ID: 'test', AUTH_DEV_BYPASS: '1' };
});

describe('morning: the hotel opens', () => {
  it('the owner sets up the hotel', async () => {
    orgId = (await post('owner', '/v1/orgs', { name: 'Full Day Palace', venueType: 'unified', city: 'Jaipur', gstPercent: 18, spaces: [{ name: 'Rose Hall', type: 'hall', capacityMin: 20, capacityMax: 200, basePlatePaise: 80000 }] })).id;
    id.hall = (await get('owner', '/v1/org/spaces')).spaces[0].id;
    id.rest = (await post('owner', '/v1/org/outlets', { outlets: [{ name: 'Rasoi', type: 'restaurant' }] })).ids[0];
    id.deluxe = (await post('owner', '/v1/hotel/room-types', { roomTypes: [{ name: 'Deluxe', baseRatePaise: 300000, weekendRatePaise: 300000 }] })).ids[0];
    expect(await post('owner', '/v1/hotel/floors', { floors: [{ floor: '1', rooms: ['101', '102', '103'].map((number) => ({ number, roomTypeId: id.deluxe })) }] })).toMatchObject({ added: 3 });
    await post('owner', '/v1/cafe/tables', { tables: [{ name: 'T1', outletId: id.rest }, { name: 'T2', outletId: id.rest }] });
  });

  it('all twelve others ask to join, and nobody gets in before a yes', async () => {
    const { code } = await get('owner', '/v1/org/join-code');
    const org = orgId;
    for (const role of TEAM) {
      orgId = '';
      expect((await post(role, '/v1/orgs/join-request', { code, role: role === 'manager' ? 'staff' : role })).status).toBe('pending');
      orgId = org;
      expect((await call(role, 'GET', '/v1/org')).status, role).toBe(403);
    }
    const ask = (await get('owner', '/v1/org/join-requests')).requests;
    expect(ask).toHaveLength(12);
    const byEmail = (r: Role) => ask.find((q: any) => JSON.stringify(q).includes(`${r}@day.in`)).id;
    await post('owner', `/v1/org/join-requests/${byEmail('manager')}/decide`, { approve: true, role: 'manager' });
    // From here the manager lets the rest of the team in.
    for (const role of TEAM.filter((r) => r !== 'manager')) await post('manager', `/v1/org/join-requests/${byEmail(role)}/decide`, { approve: true, role });
    for (const role of TEAM) expect((await get(role, '/v1/org')).role).toBe(role);
  });

  it('HR adds everyone to the staff list and plans the shifts; all check in at the entrance', async () => {
    const members = (await get('owner', '/v1/org/members')).members;
    for (const role of TEAM) {
      const uid = members.find((m: any) => m.email === `${role}@day.in`).uid;
      staff[role] = (await post('hr', '/v1/hr/staff', { name: `Test ${role}`, title: role, payType: 'daily', ratePaise: 60000, uid })).id;
      await post('hr', '/v1/hr/shifts', { staffId: staff[role], date: D(0), startTime: '00:00', endTime: '23:59' });
    }
    staff.cook = (await post('hr', '/v1/hr/staff', { name: 'Raju no phone', title: 'Cook', payType: 'daily', ratePaise: 50000 })).id;
    const { code } = await get('hr', '/v1/hr/kiosk');
    for (const role of TEAM) {
      expect((await post(role, '/v1/hr/checkin', { code })).action, role).toBe('in');
      expect((await get(role, '/v1/hr/me')).shifts.length, role).toBeGreaterThan(0);
    }
    const badge = (await get('hr', `/v1/hr/staff/${staff.cook}/badge`)).code;
    expect(await post('hr', '/v1/hr/scan', { code: badge })).toMatchObject({ action: 'in', name: 'Raju no phone' });
    expect((await get('manager', '/v1/team/board')).board.filter((b: any) => b.state === 'in')).toHaveLength(13);
  });
});

describe('the store fills the kitchen', () => {
  it('store orders and receives, sends stock to the restaurant, and the chef makes the menu', async () => {
    id.vendor = (await post('store', '/v1/inventory/vendors', { name: 'Test Grocer', phone: '9000000101' })).id;
    id.rice = (await post('store', '/v1/inventory/items', { name: 'Rice', category: 'grocery', unit: 'kg', reorderLevel: 5, costPaise: 6000 })).id;
    id.po = (await post('store', '/v1/inventory/pos', { vendorId: id.vendor, lines: [{ itemId: id.rice, qty: 100, unitCostPaise: 6000 }] })).id;
    await post('store', `/v1/inventory/pos/${id.po}/sent`);
    await post('store', `/v1/inventory/pos/${id.po}/received`);
    await stops('closed', 'store', 'POST', `/v1/inventory/pos/${id.po}/received`, {});
    await post('store', '/v1/stock/transfers', { from: null, to: id.rest, lines: [{ itemId: id.rice, qty: 20 }] });
    expect(by((await get('kitchen', `/v1/stock/at/${id.rest}`)).items, 'id', id.rice).onHand).toBe(20);
    id.biryani = (await post('kitchen', '/v1/cafe/menu', { name: 'Veg biryani', category: 'mains', pricePaise: 20000, outletId: id.rest, lines: [{ itemId: id.rice, qty: 0.5 }] })).id;
    id.pack = (await post('kitchen', '/v1/inventory/packages', { name: 'Silver veg', kind: 'veg', platePaise: 80000, lines: [{ itemId: id.rice, qtyPerPlate: 0.2 }] })).id;
  });
});

describe('a guest stays', () => {
  it('front desk reserves; housekeeping cleans; the guest checks in', async () => {
    await patch('housekeeping', `/v1/hotel/rooms/${await room('101')}/hk`, { status: 'dirty' });
    id.stay = (await post('front_desk', '/v1/rooms/stays', { roomId: await room('101'), guestName: 'Meera Test', guestPhone: '9000000201', checkIn: D(0), checkOut: D(1) })).id;
    await stops('room_dirty', 'front_desk', 'POST', `/v1/rooms/stays/${id.stay}/in`, { ok: ['id_missing'] });
    await patch('housekeeping', `/v1/hotel/rooms/${await room('101')}/hk`, { status: 'cleaning' });
    await patch('housekeeping', `/v1/hotel/rooms/${await room('101')}/hk`, { status: 'clean' });
    await patch('front_desk', `/v1/rooms/stays/${id.stay}/guest`, { idType: 'aadhaar', idNumber: '000011112222', address: 'Test Road' });
    await post('front_desk', `/v1/rooms/stays/${id.stay}/in`);
  });

  it('the AC breaks: front desk reports it, maintenance fixes it', async () => {
    const t = await post('front_desk', '/v1/hotel/tickets', { kind: 'maintenance', title: 'AC not cooling', roomId: await room('101'), assignedStaffId: staff.maintenance, priority: 'urgent' });
    const seen = by((await get('maintenance', '/v1/hotel/tickets')).tickets, 'id', t.id);
    expect(seen.status).toBe('open');
    await patch('maintenance', `/v1/hotel/tickets/${t.id}`, { status: 'in_progress' });
    await patch('maintenance', `/v1/hotel/tickets/${t.id}`, { status: 'done', resolution: 'Gas filled' });
    expect((await get('front_desk', '/v1/hotel/tickets')).tickets.filter((x: any) => x.id === t.id && x.status !== 'done')).toEqual([]);
  });

  it('the guest eats: waiter orders, kitchen cooks, captain puts it on the room', async () => {
    const t1 = by((await get('waiter', '/v1/cafe/tables')).tables, 'name', 'T1').id;
    const order = (await post('waiter', '/v1/cafe/orders', { tableId: t1 })).id;
    await post('waiter', `/v1/cafe/orders/${order}/lines`, { lines: [{ menuItemId: id.biryani, qty: 2 }] });
    await post('waiter', `/v1/cafe/orders/${order}/kot`);
    const [line] = (await get('kitchen', '/v1/cafe/kitchen')).lines;
    expect(JSON.stringify(line)).toContain('Veg biryani');
    expect(JSON.stringify(line)).not.toMatch(/paise/i);
    await post('kitchen', `/v1/cafe/kitchen/${line.id}/served`);
    expect((await get('kitchen', '/v1/cafe/kitchen')).lines).toEqual([]);
    const guest = by((await get('captain', '/v1/cafe/in-house')).stays, 'room', '101');
    await post('captain', `/v1/cafe/orders/${order}/to-room`, { stayId: guest.id ?? guest.stayId });
    expect(by((await get('kitchen', `/v1/stock/at/${id.rest}`)).items, 'id', id.rice).onHand).toBe(19);
  });

  it('another table asks for a big discount: the captain asks, the manager says yes, cash is taken', async () => {
    const t2 = by((await get('captain', '/v1/cafe/tables')).tables, 'name', 'T2').id;
    const order = (await post('captain', '/v1/cafe/orders', { tableId: t2 })).id;
    await post('captain', `/v1/cafe/orders/${order}/lines`, { lines: [{ menuItemId: id.biryani, qty: 5 }] });
    await post('captain', `/v1/cafe/orders/${order}/kot`);
    await stops('needs_approval', 'captain', 'POST', `/v1/cafe/orders/${order}/pay`, { method: 'cash', discountPaise: 40000 });
    const { approvalId } = await post('captain', `/v1/cafe/orders/${order}/discount-request`, { discountPaise: 40000, reason: 'Birthday' });
    await post('manager', `/v1/team/approvals/${approvalId}/decide`, { approve: true });
    // The captain's own phone says so: on the order, on the bill and on Home.
    expect((await get('captain', `/v1/cafe/orders/${order}`)).order.discountAsk).toMatchObject({ status: 'approved', amountPaise: 40000 });
    expect((await get('captain', `/v1/cafe/orders/${order}/bill`)).order.discountAsk.status).toBe('approved');
    expect((await get('captain', '/v1/inbox')).items.some((w: { key: string }) => w.key === 'discounts')).toBe(true);
    const paid = (await post('captain', `/v1/cafe/orders/${order}/pay`, { method: 'cash', discountPaise: 40000 })).order;
    expect(paid.totalPaise).toBe(63000); // (1,000 − 400) + 5% GST
  });

  it('the guest pays one bill and leaves; the room goes back to housekeeping', async () => {
    await post('front_desk', `/v1/hotel/stays/${id.stay}/charges`, { kind: 'laundry', description: 'Two shirts', amountPaise: 20000, gstPercent: 18 });
    const { totals } = await get('front_desk', `/v1/hotel/stays/${id.stay}/folio`);
    expect(totals.totalPaise).toBe(300000 * 1.05 + 40000 * 1.05 + 20000 * 1.18);
    await stops('balance_due', 'front_desk', 'POST', `/v1/rooms/stays/${id.stay}/out`, { ok: ['late_checkout'] });
    await post('front_desk', `/v1/hotel/stays/${id.stay}/payments`, { amountPaise: 200000, method: 'cash' });
    await post('front_desk', `/v1/hotel/stays/${id.stay}/payments`, { amountPaise: totals.totalPaise - 200000, method: 'upi' });
    expect((await post('front_desk', `/v1/rooms/stays/${id.stay}/out`, { ok: ['late_checkout'] })).stay.invoiceNo).toMatch(/0001$/);
    expect(await hk('101')).toBe('dirty');
    await patch('housekeeping', `/v1/hotel/rooms/${await room('101')}/hk`, { status: 'clean' });
    const fb = await app.request(`/p/${orgId}/feedback`, { method: 'POST', body: new URLSearchParams({ rating: '5', comment: 'Lovely', about: 'stay' }) }, env);
    expect(fb.status).toBe(200);
  });
});

describe('a wedding', () => {
  it('front desk takes the call; sales turns it into a booking and takes the advance', async () => {
    const e = await post('front_desk', '/v1/enquiries', { channel: 'call_in', purpose: 'wedding', outcome: 'follow_up', name: 'Asha Test', phone: '9000000301', partySize: 100, forDate: D(0), makeLead: true });
    expect(by((await get('sales', '/v1/leads')).leads, 'id', e.leadId).name).toBe('Asha Test');
    await patch('sales', `/v1/leads/${e.leadId}`, { stage: 'site_visit' });
    id.event = (await post('sales', '/v1/bookings', { leadId: e.leadId, spaceId: id.hall, date: D(0), slot: 'evening', status: 'hold', title: 'Asha wedding', clientName: 'Asha Test', clientPhone: '9000000301', eventType: 'wedding', guests: 100, platePaise: 80000, packageId: id.pack, gstPercent: 18 })).id;
    await stops('slot_taken', 'sales', 'POST', '/v1/bookings', { spaceId: id.hall, date: D(0), slot: 'evening', status: 'hold', title: 'Clash', clientName: 'Other', clientPhone: '9000000302', eventType: 'birthday', guests: 50, platePaise: 80000, gstPercent: 18 });
    await patch('sales', `/v1/bookings/${id.event}`, { status: 'confirmed' });
    await post('sales', `/v1/bookings/${id.event}/payments`, { amountPaise: 5000000, method: 'cash', paidOn: D(0) });
    expect(by((await get('sales', '/v1/leads')).leads, 'id', e.leadId).stage).toBe('won');
  });

  it('everyone who works the event sees it, and only people who handle money see money', async () => {
    for (const role of ['manager', 'front_desk', 'captain', 'waiter', 'kitchen', 'store', 'hr', 'accounts', 'staff'] as const) {
      const seen = by((await get(role, `/v1/bookings?from=${D(0)}&to=${D(1)}`)).bookings, 'id', id.event);
      expect(/paise/i.test(JSON.stringify(seen)), role).toBe(['manager', 'front_desk', 'captain', 'accounts'].includes(role));
    }
    for (const role of ['housekeeping', 'maintenance'] as const) expect((await call(role, 'GET', `/v1/bookings/${id.event}`)).status, role).toBe(403);
  });

  it('store gives the food, staff check guests in at the door, extra plates are billed', async () => {
    await post('store', '/v1/inventory/moves', { type: 'issue', itemId: id.rice, qty: 22, bookingId: id.event });
    await post('sales', `/v1/bookings/${id.event}/guests`, { guests: [{ name: 'Uncle Test', partySize: 4 }] });
    const guest = (await get('staff', `/v1/bookings/${id.event}/guests`)).guests[0].id;
    await patch('staff', `/v1/bookings/${id.event}/guests/${guest}`, { checkedIn: true });
    expect((await get('hr', `/v1/bookings/${id.event}/guests`)).guests[0].checkedInAt).toBeTruthy();
    await patch('sales', `/v1/bookings/${id.event}`, { status: 'completed', actualGuests: 110, guests: 110 });
    const b = await get('accounts', `/v1/bookings/${id.event}`);
    expect((b.booking ?? b).quote.total).toBe(110 * 80000 * 1.18);
  });
});

describe('the team’s own needs', () => {
  it('waiter asks for leave, HR gives an advance, front desk buys soap; the manager answers', async () => {
    const leave = await post('waiter', '/v1/team/leave', { fromDate: D(5), toDate: D(6), kind: 'casual', reason: 'Family' });
    const adv = await post('hr', '/v1/team/advances', { staffId: staff.waiter, amountPaise: 20000, deductMonth: D(0).slice(0, 7) });
    await stops('forbidden', 'waiter', 'POST', `/v1/team/approvals/${leave.approvalId}/decide`, { approve: true });
    for (const a of [leave, adv]) await post('manager', `/v1/team/approvals/${a.approvalId}/decide`, { approve: true });
    expect((await get('waiter', '/v1/team/leave')).leave[0].status).toBe('approved');
    expect((await post('front_desk', '/v1/team/expenses', { category: 'cleaning', amountPaise: 15000, paidTo: 'Shop' })).status).toBe('approved');
    const task = await post('hr', '/v1/hr/tasks', { title: 'Fold napkins', staffId: staff.staff });
    await post('staff', `/v1/hr/tasks/${task.id}/done`);
    await post('front_desk', '/v1/team/handover', { department: 'front_desk', note: 'All quiet' });
  });
});

describe('night: the day is closed', () => {
  it('the supplier is paid, and the cash in the drawer matches every step above', async () => {
    await post('store', `/v1/inventory/pos/${id.po}/paid`, { amountPaise: 600000, method: 'cash' });
    const { summary } = await get('accounts', '/v1/hotel/day-close');
    // cafe 630 + room 2,000 + event 50,000 − soap 150 − rice 6,000. A salary advance is not counted: the app does not ask how it was paid.
    expect(summary.supplierCashPaise).toBe(600000);
    expect(summary.cashExpectedPaise).toBe(63000 + 200000 + 5000000 - 15000 - 600000);
    await post('accounts', '/v1/hotel/day-close', { cashCountedPaise: summary.cashExpectedPaise });
    await stops('closed', 'manager', 'POST', '/v1/hotel/day-close', {});
  });

  it('accounts see the salary with the advance taken back', async () => {
    const row = by((await get('accounts', `/v1/hr/payroll?month=${D(0).slice(0, 7)}`)).rows, 'staffId', staff.waiter);
    expect(row).toMatchObject({ payPaise: 60000, advancePaise: 20000, netPaise: 40000 });
  });

  it('the owner sees the whole day', async () => {
    const cc = await get('owner', '/v1/command');
    expect(cc.rooms.floorMap).toHaveLength(3);
    expect((await get('owner', '/v1/hotel/feedback')).average).toBe(5);
    const feed = JSON.stringify((await get('owner', '/v1/team/activity')).activity);
    expect(feed).toContain('Closed the day');
    for (const p of ['/v1/dashboard', '/v1/reports', '/v1/command/forecast', '/v1/command/gst', '/v1/enquiries/stats', '/v1/inbox']) await get('owner', p);
  });

  it('home, inbox and search open for every role', async () => {
    for (const role of ['owner', ...TEAM] as Role[]) for (const p of ['/v1/dashboard', '/v1/inbox', '/v1/search?q=test', '/v1/hr/me']) expect((await call(role, 'GET', p)).status, `${role} ${p}`).toBe(200);
  });
});
