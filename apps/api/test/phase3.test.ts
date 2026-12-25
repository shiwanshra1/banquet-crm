import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, todayIST } from '@atithi/shared';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import { makeD1 } from './d1';

const app = createApp();
let env: Env;
let orgId = '';
const D = (n: number) => addDays(todayIST(), n);

const OWNER = 'dev:own3:owner3@hotel.in';
const GM = 'dev:gm3:gm@hotel.in';
const DESK = 'dev:desk3:desk@hotel.in';
const NEWBIE = 'dev:new3:new@hotel.in';
const PRE = 'dev:pre3:pre@hotel.in';

async function call(token: string, method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', authorization: `Bearer ${token}`, ...extra };
  if (orgId) headers['x-org-id'] = orgId;
  const res = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  const json = (await res.json().catch(() => ({}))) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- test convenience
  return { status: res.status, json };
}

beforeAll(async () => {
  env = { DB: await makeD1(), FIREBASE_PROJECT_ID: 'test', AUTH_DEV_BYPASS: '1' };
  orgId = (await call(OWNER, 'POST', '/v1/orgs', { name: 'Hotel Sunrise', venueType: 'unified', city: 'Udaipur', gstPercent: 5, spaces: [] })).json.id;
});

describe('joining with owner approval', () => {
  let code = '';
  it('gives a permanent property code', async () => {
    code = (await call(OWNER, 'GET', '/v1/org/join-code')).json.code;
    expect(code).toMatch(/^[A-Z0-9]{8}$/);
    expect((await call(OWNER, 'GET', '/v1/org/join-code')).json.code).toBe(code);
  });

  it('a join request waits; the owner approves with a different role', async () => {
    const r = await call(NEWBIE, 'POST', '/v1/orgs/join-request', { code, role: 'manager', note: 'Night shift' });
    expect(r.json.status).toBe('pending');
    expect((await call(NEWBIE, 'POST', '/v1/orgs/join-request', { code, role: 'manager' })).status).toBe(409);
    expect((await call(NEWBIE, 'GET', '/v1/org')).status).toBe(403); // not in yet
    const list = await call(OWNER, 'GET', '/v1/org/join-requests');
    expect(list.json.requests).toHaveLength(1);
    const d = await call(OWNER, 'POST', `/v1/org/join-requests/${list.json.requests[0].id}/decide`, { approve: true, role: 'front_desk' });
    expect(d.json.role).toBe('front_desk');
    const me = await call(NEWBIE, 'GET', '/v1/org');
    expect(me.json.role).toBe('front_desk');
    expect(me.json.perms).toContain('rooms.manage');
    expect(me.json.perms).not.toContain('reports.view');
  });

  it('pre-approved emails join at once', async () => {
    await call(OWNER, 'POST', '/v1/org/preapproved', { email: 'gm@hotel.in', role: 'manager' });
    const r = await call(GM, 'POST', '/v1/orgs/join-request', { code, role: 'waiter' });
    expect(r.json.status).toBe('approved');
    expect(r.json.role).toBe('manager');
    await call(OWNER, 'POST', '/v1/org/preapproved', { email: 'pre@hotel.in', role: 'front_desk' });
    await call(PRE, 'POST', '/v1/orgs/join-request', { code, role: 'waiter' });
    await call(OWNER, 'POST', '/v1/org/preapproved', { email: 'desk@hotel.in', role: 'front_desk' });
    await call(DESK, 'POST', '/v1/orgs/join-request', { code, role: 'front_desk' });
  });

  it('a manager cannot make managers; custom permissions and instant removal work', async () => {
    expect((await call(GM, 'PATCH', '/v1/org/members/pre3', { role: 'manager' })).status).toBe(403);
    expect((await call(GM, 'PATCH', '/v1/org/members/pre3', { perms: ['pos.use', 'enquiry.log'] })).status).toBe(200);
    const me = await call(PRE, 'GET', '/v1/org');
    expect(me.json.perms).toEqual(['pos.use', 'enquiry.log']);
    expect((await call(OWNER, 'DELETE', '/v1/org/members/pre3')).status).toBe(200);
    expect((await call(PRE, 'GET', '/v1/org')).status).toBe(403);
    expect((await call(OWNER, 'DELETE', '/v1/org/members/own3')).status).toBe(409); // last owner stays
  });
});

describe('setup and outlets', () => {
  it('saves the property profile and outlets that share a kitchen', async () => {
    expect((await call(OWNER, 'PATCH', '/v1/org', { legalName: 'Sunrise Hospitality Pvt Ltd', pincode: '313001', starRating: 3, checkInTime: '13:00' })).status).toBe(200);
    expect((await call(OWNER, 'PATCH', '/v1/org', { pincode: '31300' })).status).toBe(400);
    const r = await call(OWNER, 'POST', '/v1/org/outlets', { outlets: [{ name: 'Rasoi Restaurant', type: 'restaurant' }, { name: 'Chai Cafe', type: 'cafe', sharesWith: '#0' }] });
    expect(r.json.ids).toHaveLength(2);
    const o = await call(OWNER, 'GET', '/v1/org');
    expect(o.json.org.legalName).toBe('Sunrise Hospitality Pvt Ltd');
    expect(o.json.setup.steps.find((s: { step: string }) => s.step === 'outlets').done).toBe(true);
    const outlets = (await call(DESK, 'GET', '/v1/org/outlets')).json.outlets;
    expect(outlets[1].sharesWith).toBe(r.json.ids[0]);
  });
});

describe('team: approvals, leave, advances, petty cash, PIN', () => {
  let staffId = '';
  it('leave goes to the approvals inbox; the requester cannot approve it', async () => {
    staffId = (await call(OWNER, 'POST', '/v1/hr/staff', { name: 'Desk Dev', title: 'Front desk', payType: 'monthly', ratePaise: 1_800_000, uid: 'desk3' })).json.id;
    const l = await call(DESK, 'POST', '/v1/team/leave', { fromDate: D(3), toDate: D(4), kind: 'casual', reason: 'Family function' });
    expect(l.status).toBe(201);
    const inbox = await call(GM, 'GET', '/v1/team/approvals');
    expect(inbox.json.approvals[0].kind).toBe('leave');
    expect((await call(DESK, 'GET', '/v1/team/approvals')).status).toBe(403);
    expect((await call(GM, 'POST', `/v1/team/approvals/${l.json.approvalId}/decide`, { approve: true })).json.status).toBe('approved');
    expect((await call(DESK, 'GET', '/v1/team/leave')).json.leave[0].status).toBe('approved');
  });

  it('approved advances come off payroll', async () => {
    const month = todayIST().slice(0, 7);
    const a = await call(OWNER, 'POST', '/v1/team/advances', { staffId, amountPaise: 500_000, deductMonth: month });
    await call(OWNER, 'POST', `/v1/team/approvals/${a.json.approvalId}/decide`, { approve: true });
    const p = await call(OWNER, 'GET', `/v1/hr/payroll?month=${month}`);
    const row = p.json.rows.find((r: { staffId: string }) => r.staffId === staffId);
    expect(row.advancePaise).toBe(500_000);
    expect(row.netPaise).toBe(Math.max(0, row.payPaise - 500_000));
  });

  it('petty cash over the limit needs approval', async () => {
    const small = await call(DESK, 'POST', '/v1/team/expenses', { category: 'stationery', amountPaise: 15_000 });
    expect(small.json.status).toBe('approved');
    const big = await call(DESK, 'POST', '/v1/team/expenses', { category: 'repairs', amountPaise: 900_000, paidTo: 'Electrician' });
    expect(big.json.status).toBe('pending');
  });

  it('a shared phone records who did it by PIN', async () => {
    await call(DESK, 'PUT', `/v1/team/staff/${staffId}/pin`, { pin: '4321' });
    expect((await call(DESK, 'POST', '/v1/team/pin-check', {}, { 'x-staff-pin': `${staffId}:1111` })).status).toBe(403);
    expect((await call(DESK, 'POST', '/v1/team/pin-check', {}, { 'x-staff-pin': `${staffId}:4321` })).json.name).toBe('Desk Dev');
    await call(DESK, 'POST', '/v1/team/handover', { department: 'front_desk', note: 'Room 204 wants late checkout', cashPaise: 1_250_000 }, { 'x-staff-pin': `${staffId}:4321` });
    expect((await call(GM, 'GET', '/v1/team/handover')).json.notes[0].byName).toBe('Desk Dev');
  });

  it('shows the staff board and a readable activity feed', async () => {
    await call(OWNER, 'PATCH', `/v1/team/staff/${staffId}`, { department: 'front_desk', assignment: 'Lobby, day shift' });
    const b = await call(GM, 'GET', '/v1/team/board');
    expect(b.json.board[0].assignment).toBe('Lobby, day shift');
    expect(b.json.byDept.front_desk.total).toBe(1);
    const feed = await call(OWNER, 'GET', '/v1/team/activity');
    expect(feed.json.activity.some((a: { summary: string }) => a.summary.startsWith('Approved'))).toBe(true);
  });
});

describe('enquiry log', () => {
  it('logs in seconds, spots returning callers, makes leads, and only the owner voids', async () => {
    const a = await call(DESK, 'POST', '/v1/enquiries', { channel: 'call_in', purpose: 'room', outcome: 'unavailable', forDate: D(10), roomsWanted: 3, phone: '9811122233', name: 'Mehta' });
    expect(a.status).toBe(201);
    expect(a.json.returning).toBeNull();
    const b = await call(DESK, 'POST', '/v1/enquiries', { channel: 'whatsapp', purpose: 'wedding', outcome: 'follow_up', phone: '9811122233', name: 'Mehta', partySize: 400, forDate: D(60), followUpOn: D(0), makeLead: true });
    expect(b.json.returning.enquiries).toBe(1);
    expect(b.json.leadId).toBeTruthy();
    await call(DESK, 'POST', '/v1/enquiries', { channel: 'walk_in', purpose: 'restaurant', outcome: 'booked' });
    expect((await call(DESK, 'GET', '/v1/enquiries/follow-ups')).json.followUps).toHaveLength(1);
    expect((await call(GM, 'POST', `/v1/enquiries/${a.json.id}/void`, { reason: 'Test entry' })).status).toBe(403);
    expect((await call(OWNER, 'POST', `/v1/enquiries/${a.json.id}/void`, { reason: 'Duplicate entry' })).status).toBe(200);
    const s = await call(GM, 'GET', '/v1/enquiries/stats');
    expect(s.json.total).toBe(2);
    expect(s.json.booked).toBe(1);
    expect(s.json.heatmap).toHaveLength(7);
    expect((await call(DESK, 'GET', '/v1/enquiries/stats')).status).toBe(403);
  });
});

describe('outlet stock and restaurant billing', () => {
  let itemId = '';
  let cafeId = '';
  let restId = '';
  it('transfers stock from the main store to an outlet and counts it there', async () => {
    const outlets = (await call(OWNER, 'GET', '/v1/org/outlets')).json.outlets;
    restId = outlets[0].id;
    cafeId = outlets[1].id; // shares the restaurant's store
    itemId = (await call(OWNER, 'POST', '/v1/inventory/items', { name: 'Milk', unit: 'l', category: 'dairy', costPaise: 6000, reorderLevel: 5, openingQty: 40 })).json.id;
    expect((await call(OWNER, 'POST', '/v1/stock/transfers', { from: null, to: cafeId, lines: [{ itemId, qty: 5 }] })).status).toBe(400);
    expect((await call(OWNER, 'POST', '/v1/stock/transfers', { from: null, to: restId, lines: [{ itemId, qty: 50 }] })).status).toBe(409);
    expect((await call(OWNER, 'POST', '/v1/stock/transfers', { from: null, to: restId, lines: [{ itemId, qty: 10 }] })).status).toBe(201);
    const at = await call(OWNER, 'GET', `/v1/stock/at/${restId}`);
    expect(at.json.items.find((i: { id: string }) => i.id === itemId).onHand).toBe(10);
    expect((await call(OWNER, 'GET', '/v1/stock/at/main')).json.items.find((i: { id: string }) => i.id === itemId).onHand).toBe(30);
    await call(OWNER, 'POST', `/v1/stock/at/${restId}/use`, { type: 'wastage', lines: [{ itemId, qty: 1 }], reason: 'Spoilt' });
    const locs = await call(OWNER, 'GET', '/v1/stock/locations');
    expect(locs.json.locations.find((l: { id: string }) => l.id === restId).wastage30Paise).toBe(6000);
    expect((await call(OWNER, 'GET', '/v1/stock/transfers')).json.transfers).toHaveLength(1);
  });

  it('cafe sales come out of the shared outlet store; big discounts need approval', async () => {
    await call(OWNER, 'POST', '/v1/cafe/tables', { name: 'C1', outletId: cafeId });
    const tea = (await call(OWNER, 'POST', '/v1/cafe/menu', { name: 'Masala chai', pricePaise: 4000, outletId: cafeId, lines: [{ itemId, qty: 0.1 }] })).json.id;
    const table = (await call(OWNER, 'GET', `/v1/cafe/tables?outletId=${cafeId}`)).json.tables[0];
    const o = (await call(DESK, 'POST', '/v1/cafe/orders', { tableId: table.id })).json;
    await call(DESK, 'POST', `/v1/cafe/orders/${o.id}/lines`, { lines: [{ menuItemId: tea, qty: 10 }] });
    expect((await call(DESK, 'POST', `/v1/cafe/orders/${o.id}/pay`, { method: 'cash', discountPaise: 10000 })).status).toBe(403);
    const req = await call(DESK, 'POST', `/v1/cafe/orders/${o.id}/discount-request`, { discountPaise: 10000, reason: 'Regular guest' });
    await call(GM, 'POST', `/v1/team/approvals/${req.json.approvalId}/decide`, { approve: true });
    expect((await call(DESK, 'POST', `/v1/cafe/orders/${o.id}/pay`, { method: 'cash', discountPaise: 10000 })).status).toBe(200);
    expect((await call(OWNER, 'GET', `/v1/stock/at/${restId}`)).json.items.find((i: { id: string }) => i.id === itemId).onHand).toBe(8);
  });
});

describe('hotel operations', () => {
  let deluxe = '';
  let roomId = '';
  let stayId = '';
  it('sets up room types and numbers floors in one go', async () => {
    const t = await call(OWNER, 'POST', '/v1/hotel/room-types', { roomTypes: [{ name: 'Deluxe', beds: 'King', baseRatePaise: 300000, weekendRatePaise: 350000, amenities: ['AC', 'TV'] }, { name: 'Suite', baseRatePaise: 900000 }] });
    deluxe = t.json.ids[0];
    const f = await call(OWNER, 'POST', '/v1/hotel/floors', { floors: [{ floor: '1', rooms: ['101', '102', '103'].map((n) => ({ number: n, roomTypeId: deluxe })) }, { floor: '2', rooms: [{ number: '201', roomTypeId: t.json.ids[1] }, { number: '101', roomTypeId: deluxe }] }] });
    expect(f.json).toEqual({ added: 4, skipped: 1 });
    const rooms = (await call(DESK, 'GET', '/v1/rooms')).json.rooms;
    roomId = rooms.find((r: { number: string }) => r.number === '101').id;
    expect(rooms.find((r: { number: string }) => r.number === '201').type).toBe('Suite');
  });

  it('quotes and reserves with the rate plan and GST slab', async () => {
    const q = await call(DESK, 'GET', `/v1/hotel/quote?roomTypeId=${deluxe}&checkIn=${D(0)}&checkOut=${D(2)}&mealPlan=EP`);
    expect(q.json.nights).toHaveLength(2);
    expect(q.json.roomsFree).toBe(3);
    const s = await call(DESK, 'POST', '/v1/rooms/stays', { roomId, guestName: 'John Smith', guestPhone: '9822233344', checkIn: D(0), checkOut: D(2), nationality: 'British', idType: 'passport', idNumber: 'X1234567', adults: 2 });
    expect(s.status).toBe(201);
    expect(s.json.gstPercent).toBe(5);
    stayId = s.json.id;
    await call(DESK, 'POST', `/v1/rooms/stays/${stayId}/in`, { ok: ['id_missing'] });
    expect((await call(DESK, 'GET', '/v1/hotel/form-c')).json.pending).toHaveLength(1);
  });

  it('builds one guest bill with restaurant charges, payments and an invoice number', async () => {
    await call(DESK, 'POST', `/v1/hotel/stays/${stayId}/charges`, { kind: 'laundry', description: 'Laundry', amountPaise: 20000, gstPercent: 18 });
    expect((await call(DESK, 'POST', `/v1/hotel/stays/${stayId}/charges`, { kind: 'discount', description: 'Sorry', amountPaise: 10000 })).status).toBe(403);
    const f1 = await call(DESK, 'GET', `/v1/hotel/stays/${stayId}/folio`);
    await call(DESK, 'POST', `/v1/hotel/stays/${stayId}/payments`, { amountPaise: f1.json.totals.totalPaise, method: 'upi' });
    const f2 = await call(DESK, 'GET', `/v1/hotel/stays/${stayId}/folio`);
    expect(f2.json.totals.balancePaise).toBe(0);
    expect(f2.json.totals.taxes.map((t: { rate: number }) => t.rate).sort()).toEqual([18, 5]);
    // Leaving a night early after paying in full: the desk is reminded to give money back.
    expect((await call(DESK, 'POST', `/v1/rooms/stays/${stayId}/out`)).json.error.code).toBe('refund_due');
    const out = await call(DESK, 'POST', `/v1/rooms/stays/${stayId}/out`, { ok: ['refund_due'] });
    expect(out.json.stay.invoiceNo).toMatch(/^INV\/\d{4}-\d{2}\/0001$/);
    const hk = await call(DESK, 'GET', '/v1/hotel/housekeeping');
    expect(hk.json.rooms.find((r: { id: string }) => r.id === roomId).hkStatus).toBe('dirty');
  });

  it('blocks a room for repairs and gives it back to housekeeping when fixed', async () => {
    const t = await call(DESK, 'POST', '/v1/hotel/tickets', { kind: 'maintenance', title: 'AC leaking', roomId, blockRoom: true, priority: 'urgent' });
    expect((await call(DESK, 'POST', '/v1/rooms/stays', { roomId, guestName: 'Late Guest', checkIn: D(0), checkOut: D(1) })).status).toBe(409);
    await call(OWNER, 'PATCH', `/v1/hotel/tickets/${t.json.id}`, { status: 'done', resolution: 'Gas refilled' });
    const hk = await call(DESK, 'GET', '/v1/hotel/housekeeping');
    expect(hk.json.rooms.find((r: { id: string }) => r.id === roomId).hkStatus).toBe('dirty');
    await call(DESK, 'PATCH', `/v1/hotel/rooms/${roomId}/hk`, { status: 'clean' });
  });

  it('closes the day, logs visitors, and shows the command centre and reports', async () => {
    const g = await call(DESK, 'POST', '/v1/hotel/gate', { kind: 'vendor', name: 'Sharma Dairy', purpose: 'Milk delivery' });
    await call(DESK, 'POST', `/v1/hotel/gate/${g.json.id}/out`);
    const dc = await call(OWNER, 'GET', '/v1/hotel/day-close');
    expect(dc.json.summary.rooms.available).toBe(4);
    expect((await call(OWNER, 'POST', '/v1/hotel/day-close', { cashCountedPaise: 0 })).status).toBe(201);
    expect((await call(OWNER, 'POST', '/v1/hotel/day-close', {})).status).toBe(409);
    const cc = await call(OWNER, 'GET', '/v1/command');
    expect(cc.status).toBe(200);
    expect(cc.json.rooms.floorMap).toHaveLength(4);
    expect(cc.json.outlets).toHaveLength(2);
    expect(cc.json.inbox.approvals).toBeGreaterThan(0);
    expect((await call(DESK, 'GET', '/v1/command')).status).toBe(403);
    const fc = await call(OWNER, 'GET', '/v1/command/forecast');
    expect(fc.json.nights).toHaveLength(14);
    expect(fc.json.nights[0].rates).toHaveLength(2);
    const gst = await call(OWNER, 'GET', '/v1/command/gst');
    expect(gst.json.invoices).toHaveLength(1);
    expect(gst.json.totals.gstPaise).toBeGreaterThan(0);
    expect((await call(OWNER, 'GET', '/v1/command/budget')).json.outlets).toHaveLength(2);
    expect((await call(OWNER, 'GET', '/v1/group')).json.properties).toHaveLength(1);
  });

  it('serves the public QR menu and takes guest feedback', async () => {
    const res = await app.request(`/p/${orgId}/menu`, {}, env);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Masala chai');
    await call(OWNER, 'PATCH', '/v1/org', { reviewUrl: 'https://g.page/r/example/review' });
    const fb = await app.request(`/p/${orgId}/feedback`, { method: 'POST', body: new URLSearchParams({ rating: '5', comment: 'Lovely stay', about: 'stay' }) }, env);
    expect(await fb.text()).toContain('Google review');
    expect((await call(OWNER, 'GET', '/v1/hotel/feedback')).json.average).toBe(5);
  });
});

describe('Excel import and export', () => {
  it('checks pasted rows first, then adds them', async () => {
    const t = await call(OWNER, 'GET', '/v1/io/import/templates');
    expect(t.json.templates.map((x: { kind: string }) => x.kind)).toContain('items');
    const bad = await call(OWNER, 'POST', '/v1/io/import/items', { text: 'Name\tCategory\tUnit\tCost per unit (Rs)\nGhee\tdairy\tkg\t600\nSugar\tsweets\tkg\t45', dryRun: false });
    expect(bad.json.errors).toHaveLength(1);
    expect(bad.json.errors[0].row).toBe(3);
    const ok = await call(OWNER, 'POST', '/v1/io/import/items', { text: 'Name\tCategory\tUnit\tCost per unit (Rs)\tOpening Stock\nGhee\tdairy\tkg\t600\t4\nSugar\tgrocery\tkg\t"1,045"\t10', dryRun: false });
    expect(ok.json.added).toBe(2);
    const staff = await call(OWNER, 'POST', '/v1/io/import/staff', { text: 'Name,Phone,Pay Type,Pay (Rs)\nSita Devi,+91 98765 43210,monthly,12000', dryRun: false });
    expect(staff.json.added).toBe(1);
    expect((await call(DESK, 'POST', '/v1/io/import/rooms', { text: 'Room No\tRoom Type\n301\tDeluxe' })).status).toBe(403);
  });

  it('exports with a one-time link', async () => {
    const r = await call(OWNER, 'POST', '/v1/io/export/token', { kind: 'stock' });
    const path = new URL(r.json.url).pathname;
    const res = await app.request(path, {}, env);
    expect(res.headers.get('content-type')).toContain('text/csv');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // UTF-8 BOM so Excel shows ₹ and Hindi correctly
    const csv = new TextDecoder().decode(bytes);
    expect(csv).toContain('Ghee');
    expect((await app.request(path, {}, env)).status).toBe(410);
    expect((await call(DESK, 'POST', '/v1/io/export/token', { kind: 'payroll' })).status).toBe(403);
  });
});

describe('Claude / ChatGPT connector', () => {
  const rpc = (key: string, body: unknown) => app.request('/mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify(body) }, env);
  let key = '';
  it('is owner-only and off until switched on', async () => {
    expect((await call(GM, 'GET', '/v1/ai')).status).toBe(403);
    key = (await call(OWNER, 'POST', '/v1/ai/keys', { name: 'Claude' })).json.key;
    expect(key).toMatch(/^afk_/);
    const res = await rpc(key, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain('resource_metadata');
    await call(OWNER, 'PATCH', '/v1/ai', { enabled: true });
  });

  it('answers MCP calls read-only, hides guest details, and logs every question', async () => {
    const init = (await (await rpc(key, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } })).json()) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(init.result.protocolVersion).toBe('2025-06-18');
    expect((await rpc(key, { jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202);
    const list = (await (await rpc(key, { jsonrpc: '2.0', id: 2, method: 'tools/list' })).json()) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(list.result.tools.length).toBeGreaterThan(10);
    const ov = (await (await rpc(key, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_overview', arguments: {} } })).json()) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(ov.result.structuredContent.rooms.total).toBe(4);
    const enq = (await (await rpc(key, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_recent_activity', arguments: {} } })).json()) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(enq.result.content[0].type).toBe('text');
    const s = await call(OWNER, 'GET', '/v1/ai');
    expect(s.json.log[0].summary).toMatch(/^AI read:/);
  });

  it('signs in with OAuth + PKCE, refreshes, and stops at once when revoked', async () => {
    const reg = await app.request('/oauth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Claude', redirect_uris: ['https://claude.ai/api/mcp/auth_callback'] }) }, env);
    const { client_id } = (await reg.json()) as { client_id: string };
    const verifier = 'v'.repeat(50);
    const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    const challenge = btoa(String.fromCharCode(...d)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const q = { client_id, redirect_uri: 'https://claude.ai/api/mcp/auth_callback', code_challenge: challenge, code_challenge_method: 'S256', state: 'xyz', response_type: 'code' };
    expect((await app.request(`/oauth/authorize?${new URLSearchParams(q)}`, {}, env)).status).toBe(200);
    const wrong = await app.request('/oauth/authorize', { method: 'POST', body: new URLSearchParams({ ...q, ai_key: 'afk_nope' }) }, env);
    expect(wrong.status).toBe(401);
    const ok = await app.request('/oauth/authorize', { method: 'POST', body: new URLSearchParams({ ...q, ai_key: key }) }, env);
    const loc = new URL(ok.headers.get('location')!);
    expect(loc.searchParams.get('state')).toBe('xyz');
    const tok = (await (await app.request('/oauth/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code: loc.searchParams.get('code')!, client_id, redirect_uri: q.redirect_uri, code_verifier: verifier }) }, env)).json()) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(tok.access_token).toBeTruthy();
    expect((await rpc(tok.access_token, { jsonrpc: '2.0', id: 1, method: 'ping' })).status).toBe(200);
    const ref = (await (await app.request('/oauth/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: tok.refresh_token, client_id }) }, env)).json()) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(ref.access_token).toBeTruthy();
    const keyId = (await call(OWNER, 'GET', '/v1/ai')).json.keys[0].id;
    await call(OWNER, 'DELETE', `/v1/ai/keys/${keyId}`);
    expect((await rpc(ref.access_token, { jsonrpc: '2.0', id: 1, method: 'ping' })).status).toBe(401);
    expect((await rpc(key, { jsonrpc: '2.0', id: 1, method: 'ping' })).status).toBe(401);
  });
});
