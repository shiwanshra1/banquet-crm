import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, todayIST } from '@atithi/shared';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import { makeD1 } from './d1';

const app = createApp();
let env: Env;
let orgId = '';
let hallId = '';
let lawnId = '';
const D = (n: number) => addDays(todayIST(), n);

const OWNER = 'dev:owner01:owner@venue.in';
const KITCHEN = 'dev:chef001:chef@venue.in';
const SALES = 'dev:sales01:sales@venue.in';

async function call(token: string | null, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  if (orgId) headers['x-org-id'] = orgId;
  const res = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  const json = (await res.json()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- test convenience
  return { status: res.status, json };
}

beforeAll(async () => {
  env = { DB: await makeD1(), FIREBASE_PROJECT_ID: 'test', AUTH_DEV_BYPASS: '1' };
});

describe('auth and onboarding', () => {
  it('needs a token', async () => {
    expect((await call(null, 'GET', '/v1/health')).status).toBe(200);
    expect((await call(null, 'GET', '/v1/me')).status).toBe(401);
    expect((await call('dev:bad', 'GET', '/v1/me')).status).toBe(401);
  });

  it('records consent and creates a property with spaces', async () => {
    expect((await call(OWNER, 'POST', '/v1/me/consent', { version: '1', essential: true, marketing: false, analytics: true })).status).toBe(200);
    const bad = await call(OWNER, 'POST', '/v1/orgs', { name: 'S', venueType: 'banquet', city: 'Lucknow' });
    expect(bad.status).toBe(400);
    expect(bad.json.error.details.fields.name).toBeTruthy();
    const r = await call(OWNER, 'POST', '/v1/orgs', {
      name: 'Shagun Banquets', venueType: 'banquet', city: 'Lucknow', gstPercent: 18, upiId: 'shagun@okaxis',
      spaces: [
        { name: 'Grand Hall', type: 'hall', capacityMin: 100, capacityMax: 800, basePlatePaise: 120000 },
        { name: 'Garden Lawn', type: 'lawn', capacityMin: 200, capacityMax: 1500, basePlatePaise: 100000, rentPaise: 5000000 },
      ],
    });
    expect(r.status).toBe(201);
    orgId = r.json.id;
    const me = await call(OWNER, 'GET', '/v1/me');
    expect(me.json.user.consent.analytics).toBe(true);
    expect(me.json.orgs).toHaveLength(1);
    const sp = await call(OWNER, 'GET', '/v1/org/spaces');
    hallId = sp.json.spaces.find((s: { type: string }) => s.type === 'hall').id;
    lawnId = sp.json.spaces.find((s: { type: string }) => s.type === 'lawn').id;
  });

  it('invites a kitchen and a sales teammate by code', async () => {
    const k = await call(OWNER, 'POST', '/v1/org/invites', { role: 'kitchen' });
    const s = await call(OWNER, 'POST', '/v1/org/invites', { role: 'sales' });
    expect(k.json.code).toMatch(/^[A-Z0-9]{6}$/);
    expect((await call(OWNER, 'POST', '/v1/org/invites', { role: 'owner' })).status).toBe(400);
    const saved = orgId;
    orgId = '';
    expect((await call(KITCHEN, 'POST', '/v1/orgs/join', { code: k.json.code })).json.role).toBe('kitchen');
    expect((await call(SALES, 'POST', '/v1/orgs/join', { code: s.json.code })).status).toBe(200);
    expect((await call(SALES, 'POST', '/v1/orgs/join', { code: k.json.code })).status).toBe(404); // used once
    orgId = saved;
    expect((await call(KITCHEN, 'GET', '/v1/org/members')).status).toBe(403);
    expect((await call(OWNER, 'GET', '/v1/org/members')).json.members).toHaveLength(3);
  });

  it('keeps at least one owner and refuses to erase a sole owner', async () => {
    expect((await call(OWNER, 'PATCH', '/v1/org/members/owner01', { role: 'sales' })).status).toBe(409);
    expect((await call(OWNER, 'DELETE', '/v1/me')).status).toBe(409);
  });
});

describe('leads', () => {
  let leadId = '';
  it('parses a pasted enquiry and saves a lead', async () => {
    const p = await call(SALES, 'POST', '/v1/leads/parse', { text: 'Hi this is Priya Verma, engagement on 14 feb evening for 250 guests, budget 3.5 lakh. 9876501234' });
    expect(p.json.parsed).toMatchObject({ name: 'Priya Verma', guests: 250, eventType: 'engagement', phone: '9876501234' });
    const r = await call(SALES, 'POST', '/v1/leads', { name: 'Priya Verma', phone: '9876501234', source: 'whatsapp', eventType: 'engagement', eventDate: D(20), slot: 'evening', spaceId: hallId, guests: 250, budgetPaise: 35000000, notes: 'Wants live counter' });
    expect(r.status).toBe(201);
    leadId = r.json.id;
    expect((await call(KITCHEN, 'GET', '/v1/leads')).status).toBe(403);
  });

  it('moves stages without wiping other fields, and scores', async () => {
    expect((await call(SALES, 'PATCH', `/v1/leads/${leadId}`, { stage: 'site_visit' })).status).toBe(200);
    const g = await call(SALES, 'GET', `/v1/leads/${leadId}`);
    expect(g.json.lead.notes).toBe('Wants live counter');
    expect(g.json.lead.dateFlexible).toBe(false);
    expect(g.json.lead.siteVisitDone).toBe(true);
    expect(g.json.lead.firstResponseMinutes).toBe(0);
    expect(g.json.lead.score.tier).toBe('hot');
    const open = await call(SALES, 'GET', '/v1/leads?stage=open&q=priya');
    expect(open.json.leads).toHaveLength(1);
  });
});

describe('bookings: no double booking', () => {
  let fullDayId = '';
  const base = { title: 'Sharma Wedding', clientName: 'Rohit Sharma', clientPhone: '9811122233', eventType: 'wedding', guests: 400, platePaise: 120000, gstPercent: 18, addons: [{ label: 'Decor', amountPaise: 5000000 }] };

  it('holds a full day and blocks both halves', async () => {
    const r = await call(SALES, 'POST', '/v1/bookings', { ...base, spaceId: hallId, date: D(5), slot: 'full_day', status: 'hold' });
    expect(r.status).toBe(201);
    expect(r.json.holdExpiresAt).toBeTruthy();
    fullDayId = r.json.id;
    const clash = await call(SALES, 'POST', '/v1/bookings', { ...base, title: 'Other', spaceId: hallId, date: D(5), slot: 'evening', status: 'confirmed' });
    expect(clash.status).toBe(409);
    expect(clash.json.error.details.conflict.id).toBe(fullDayId);
    expect((await call(SALES, 'POST', '/v1/bookings', { ...base, title: 'Lawn party', spaceId: lawnId, date: D(5), slot: 'evening', status: 'confirmed' })).status).toBe(201);
  });

  it('frees the slot when a hold is cancelled or expires', async () => {
    expect((await call(SALES, 'PATCH', `/v1/bookings/${fullDayId}`, { status: 'cancelled' })).status).toBe(200);
    const again = await call(SALES, 'POST', '/v1/bookings', { ...base, spaceId: hallId, date: D(5), slot: 'morning', status: 'hold' });
    expect(again.status).toBe(201);
    // Simulate the hold timing out.
    await env.DB.prepare('UPDATE bookings SET hold_expires_at = ? WHERE id = ?').bind('2000-01-01T00:00:00Z', again.json.id).run();
    expect((await call(SALES, 'POST', '/v1/bookings', { ...base, spaceId: hallId, date: D(5), slot: 'full_day', status: 'confirmed' })).status).toBe(201);
    expect((await call(SALES, 'PATCH', `/v1/bookings/${fullDayId}`, { status: 'confirmed' })).status).toBe(409);
  });

  it('lists the calendar without cancelled ones', async () => {
    const cal = await call(SALES, 'GET', `/v1/bookings?from=${D(0)}&to=${D(30)}`);
    expect(cal.json.bookings.map((b: { status: string }) => b.status)).not.toContain('cancelled');
    expect(cal.json.bookings.length).toBe(2);
  });
});

describe('money, guests and roles', () => {
  let id = '';
  it('quotes, splits milestones, takes payments, builds UPI links', async () => {
    const r = await call(SALES, 'POST', '/v1/bookings', { title: 'Gupta Reception', clientName: 'Anil Gupta', clientPhone: '9822233344', eventType: 'reception', guests: 300, platePaise: 100000, gstPercent: 18, addons: [], spaceId: lawnId, date: D(12), slot: 'evening', status: 'confirmed' });
    id = r.json.id;
    // 300 × ₹1000 + ₹50,000 lawn rent = ₹3,50,000 + 18% = ₹4,13,000
    expect(r.json.total).toBe(41300000);
    expect((await call(SALES, 'POST', `/v1/bookings/${id}/payments`, { amountPaise: 10325000, method: 'upi', paidOn: D(0) })).status).toBe(201);
    const d = await call(SALES, 'GET', `/v1/bookings/${id}`);
    expect(d.json.milestones.reduce((s: number, m: { duePaise: number }) => s + m.duePaise, 0)).toBe(41300000);
    expect(d.json.milestones[0].paidPaise).toBe(d.json.milestones[0].duePaise); // token fully covered
    expect(d.json.milestones[1].upi).toContain('upi://pay?pa=shagun%40okaxis');
    expect(d.json.balance.due).toBe(30975000);
  });

  it('kitchen sees the event but no money', async () => {
    const d = await call(KITCHEN, 'GET', `/v1/bookings/${id}`);
    expect(d.status).toBe(200);
    expect(d.json.booking.title).toBe('Gupta Reception');
    expect(d.json.booking.quote).toBeUndefined();
    expect(d.json.booking.platePaise).toBeUndefined();
    expect(d.json.milestones).toEqual([]);
    expect((await call(KITCHEN, 'POST', `/v1/bookings/${id}/payments`, { amountPaise: 100, method: 'cash', paidOn: D(0) })).status).toBe(403);
    const dash = await call(KITCHEN, 'GET', '/v1/dashboard');
    expect(dash.json.money).toBeUndefined();
    expect(dash.json.stock).toBeDefined();
  });

  it('manages the guest list and check-in', async () => {
    const add = await call(SALES, 'POST', `/v1/bookings/${id}/guests`, { guests: [{ name: 'Mehta family', partySize: 4, diet: 'jain', vip: true, rsvp: 'yes' }, { name: 'R. Khan', diet: 'non_veg' }] });
    expect(add.json.added).toBe(2);
    const list = await call(SALES, 'GET', `/v1/bookings/${id}/guests`);
    const mehta = list.json.guests[0];
    expect(mehta.vip).toBe(true);
    expect((await call(SALES, 'PATCH', `/v1/bookings/${id}/guests/${mehta.id}`, { checkedIn: true })).status).toBe(200);
    const after = await call(SALES, 'GET', `/v1/bookings/${id}/guests`);
    expect(after.json.guests[0].diet).toBe('jain'); // PATCH kept other fields
    const d = await call(SALES, 'GET', `/v1/bookings/${id}`);
    expect(d.json.guestSummary).toMatchObject({ total: 5, confirmed: 4, checkedIn: 4, byDiet: { jain: 4, non_veg: 1 } });
  });
});

describe('inventory', () => {
  let paneer = '';
  let rice = '';
  let pkg = '';
  let eventId = '';
  it('adds items with opening stock and a recipe', async () => {
    paneer = (await call(KITCHEN, 'POST', '/v1/inventory/items', { name: 'Paneer', category: 'dairy', unit: 'kg', reorderLevel: 5, costPaise: 35000, openingQty: 20 })).json.id;
    rice = (await call(KITCHEN, 'POST', '/v1/inventory/items', { name: 'Basmati rice', category: 'grocery', unit: 'kg', reorderLevel: 20, costPaise: 9000, openingQty: 100 })).json.id;
    expect((await call(SALES, 'POST', '/v1/inventory/items', { name: 'Oil', category: 'oil', unit: 'l', reorderLevel: 1, costPaise: 1 })).status).toBe(403);
    pkg = (await call(KITCHEN, 'POST', '/v1/inventory/packages', { name: 'Royal Veg', kind: 'veg', platePaise: 120000, lines: [{ itemId: paneer, qtyPerPlate: 0.08 }, { itemId: rice, qtyPerPlate: 0.1 }] })).json.id;
    const pk = await call(KITCHEN, 'GET', '/v1/inventory/packages');
    expect(pk.json.packages[0].foodCostPaise).toBe(3700); // 0.08×350 + 0.1×90 = ₹37
  });

  it('reserves stock for a confirmed event and flags the shortfall', async () => {
    eventId = (await call(SALES, 'POST', '/v1/bookings', { title: 'Corporate Dinner', clientName: 'Acme', clientPhone: '9833344455', eventType: 'corporate', guests: 400, platePaise: 120000, gstPercent: 18, addons: [], spaceId: hallId, date: D(3), slot: 'evening', status: 'confirmed', packageId: pkg })).json.id;
    const inv = await call(KITCHEN, 'GET', '/v1/inventory/items?days=7');
    const p = inv.json.items.find((i: { itemId: string }) => i.itemId === paneer);
    expect(p).toMatchObject({ onHand: 20, reserved: 32, free: -12, status: 'short' });
    expect(inv.json.items[0].itemId).toBe(paneer);
  });

  it('never issues more than on hand; tracks issues against the event', async () => {
    expect((await call(KITCHEN, 'POST', '/v1/inventory/moves', { itemId: paneer, type: 'issue', qty: 25, bookingId: eventId })).status).toBe(409);
    expect((await call(KITCHEN, 'POST', '/v1/inventory/moves', { moves: [{ itemId: paneer, type: 'issue', qty: 18, bookingId: eventId }, { itemId: rice, type: 'issue', qty: 40, bookingId: eventId }, { itemId: rice, type: 'wastage', qty: 2, reason: 'spoiled' }] })).status).toBe(201);
    await call(SALES, 'PATCH', `/v1/bookings/${eventId}`, { actualGuests: 200 });
    const v = await call(KITCHEN, 'GET', `/v1/inventory/events/${eventId}/variance`);
    // 200 plates × 0.08 = 16 kg expected, 18 issued → +2 kg (12.5%), ₹700 leakage; rice 20 expected, 40 issued.
    const pr = v.json.rows.find((r: { itemId: string }) => r.itemId === paneer);
    expect(pr).toMatchObject({ expected: 16, actual: 18, diff: 2, diffPct: 12.5, diffValuePaise: 70000 });
    expect(v.json.leakagePaise).toBe(70000 + 20 * 9000);
  });

  it('turns a stock count into adjustments and ranks movers', async () => {
    const c = await call(KITCHEN, 'POST', '/v1/inventory/count', { counts: [{ itemId: rice, counted: 55 }, { itemId: paneer, counted: 2 }] });
    expect(c.json.adjusted).toEqual([{ itemId: rice, diff: -3 }]);
    const m = await call(KITCHEN, 'GET', '/v1/inventory/movers');
    // Ranked by value used: paneer 18 kg × ₹350 beats rice 42 kg × ₹90.
    expect(m.json.movers.map((x: { itemId: string }) => x.itemId)).toEqual([paneer, rice]);
    expect(m.json.movers[0].velocity).toBe('fast');
  });

  it('receives a purchase order into stock', async () => {
    const v = await call(KITCHEN, 'POST', '/v1/inventory/vendors', { name: 'Amul Dairy Agency', phone: '9844455566', categories: ['dairy'] });
    const po = await call(KITCHEN, 'POST', '/v1/inventory/pos', { vendorId: v.json.id, lines: [{ itemId: paneer, qty: 40, unitCostPaise: 34000 }] });
    expect((await call(KITCHEN, 'POST', `/v1/inventory/pos/${po.json.id}/received`, { lines: [{ itemId: paneer, qty: 38, expiresOn: D(4) }] })).status).toBe(200);
    expect((await call(KITCHEN, 'POST', `/v1/inventory/pos/${po.json.id}/received`, {})).status).toBe(409);
    const inv = await call(KITCHEN, 'GET', '/v1/inventory/items');
    expect(inv.json.items.find((i: { itemId: string }) => i.itemId === paneer).onHand).toBe(40);
    const exp = await call(KITCHEN, 'GET', '/v1/inventory/expiring');
    expect(exp.json.batches[0]).toMatchObject({ itemId: paneer, daysLeft: 4 });
  });
});

describe('dashboard', () => {
  it('gives the owner money, leads and stock in one call', async () => {
    const d = await call(OWNER, 'GET', '/v1/dashboard');
    expect(d.status).toBe(200);
    expect(d.json.money.collectedThisMonthPaise).toBe(10325000);
    expect(d.json.leads.open).toBe(1);
    expect(d.json.weekEvents.length).toBeGreaterThan(0);
    expect(typeof d.json.stock.lowItems).toBe('number');
  });
});
