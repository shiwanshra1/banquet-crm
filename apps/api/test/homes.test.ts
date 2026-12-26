import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { addDays, calendarUrlOk, homeState, readCalendar, rolesFor, todayIST, writeCalendar } from '@atithi/shared';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import { makeD1 } from './d1';

/**
 * Airbnb stories. Asha owns a villa, a flat let by the room and a cottage; Bunty and Chanda look after them.
 * Guests arrive, eat, leave, the home is cleaned, something breaks, and bookings come in from Airbnb's calendar.
 */
const app = createApp();
let env: Env;
let orgId = '';
const D = (n: number) => addDays(todayIST(), n);

/* eslint-disable @typescript-eslint/no-explicit-any -- test convenience */
async function call(who: string, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { 'content-type': 'application/json', authorization: `Bearer dev:home-${who}:${who}@home.in`, ...(orgId ? { 'x-org-id': orgId } : {}) };
  const res = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
}
async function does(who: string, method: string, path: string, body?: unknown) {
  const r = await call(who, method, path, body);
  if (r.status > 299) throw new Error(`${who} ${method} ${path} → ${r.status} ${JSON.stringify(r.json)}`);
  return r.json;
}
const get = (who: string, path: string) => does(who, 'GET', path);
const post = (who: string, path: string, body: unknown = {}) => does(who, 'POST', path, body);
async function stops(reason: string, who: string, method: string, path: string, body?: unknown) {
  const r = await call(who, method, path, body);
  expect(`${r.status > 299 ? 'stopped' : 'allowed'}: ${r.json.error?.code}`, `${who} ${method} ${path}`).toBe(`stopped: ${reason}`);
}
const id: Record<string, string> = {};
const units = async (who = 'asha') => (await get(who, '/v1/homes')).homes.flatMap((h: any) => h.units.map((u: any) => ({ ...u, home: h.name }))) as any[];
const unit = async (roomId: string, who = 'asha') => (await units(who)).find((u) => u.roomId === roomId);
const LATE = ['late_checkout'];

beforeAll(async () => {
  env = { DB: await makeD1(), FIREBASE_PROJECT_ID: 'test', AUTH_DEV_BYPASS: '1' };
});
afterEach(() => vi.unstubAllGlobals());

describe('an owner with several homes and caretakers', () => {
  it('opens an Airbnb property and adds three homes', async () => {
    orgId = (await post('asha', '/v1/orgs', { name: 'Asha Stays', venueType: 'airbnb', city: 'Udaipur', gstPercent: 18, spaces: [] })).id;
    id.villa = (await post('asha', '/v1/homes', { name: 'Lake Villa', address: '4 Lake Road', wifiName: 'lake', wifiPass: 'boat1234', entryNote: 'Key with the guard', cleaningFeePaise: 50000, units: [{ name: 'Whole home', sleeps: 6, ratePaise: 500000 }] })).id;
    id.flat = (await post('asha', '/v1/homes', { name: 'City Flat', units: [{ name: 'Room 1', sleeps: 2, ratePaise: 150000 }, { name: 'Room 2', sleeps: 3, ratePaise: 180000 }] })).id;
    id.cottage = (await post('asha', '/v1/homes', { name: 'Hill Cottage', units: [{ name: 'Whole home', ratePaise: 200000 }] })).id;
    await stops('duplicate', 'asha', 'POST', '/v1/homes', { name: 'Lake Villa', units: [{ name: 'Whole home', ratePaise: 1 }] });
    await stops('invalid', 'asha', 'POST', '/v1/homes', { name: 'No price', units: [{ name: 'Whole home', ratePaise: 0 }] });
    const all = await units();
    expect(all).toHaveLength(4);
    expect(all.every((u) => u.state === 'ready')).toBe(true);
    id.v = all.find((u) => u.home === 'Lake Villa').roomId;
    id.r1 = all.find((u) => u.name === 'Room 1').roomId;
    id.r2 = all.find((u) => u.name === 'Room 2').roomId;
    id.c = all.find((u) => u.home === 'Hill Cottage').roomId;
  });

  it('caretakers join with the code, whatever job they picked, and get only their homes', async () => {
    const { code } = await get('asha', '/v1/org/join-code');
    const org = orgId;
    for (const [who, role] of [['bunty', 'caretaker'], ['chanda', 'housekeeping'], ['mohan', 'manager']]) {
      orgId = '';
      expect((await post(who!, '/v1/orgs/join-request', { code, role })).status).toBe('pending');
      orgId = org;
    }
    const { requests } = await get('asha', '/v1/org/join-requests');
    expect(requests.map((r: any) => r.role).sort()).toEqual(['caretaker', 'caretaker', 'manager']);
    for (const r of requests) await post('asha', `/v1/org/join-requests/${r.id}/decide`, { approve: true, role: r.role });
    expect((await get('bunty', '/v1/homes')).homes).toEqual([]);

    const { people } = await get('asha', '/v1/homes/people');
    const uid = (who: string) => people.find((p: any) => p.name.includes(who) || p.uid.includes(who)).uid;
    await does('asha', 'PUT', `/v1/homes/${id.villa}/caretakers`, { uids: [uid('bunty'), uid('chanda')] });
    await does('asha', 'PUT', `/v1/homes/${id.flat}/caretakers`, { uids: [uid('chanda')] });
    await stops('not_found', 'asha', 'PUT', `/v1/homes/${id.flat}/caretakers`, { uids: ['nobody'] });
    expect((await units('bunty')).map((u) => u.home)).toEqual(['Lake Villa']);
    expect(new Set((await units('chanda')).map((u) => u.home))).toEqual(new Set(['Lake Villa', 'City Flat']));
    expect((await units('mohan'))).toHaveLength(4);
  });

  it('keeps earnings and other homes away from a caretaker', async () => {
    await stops('not_found', 'bunty', 'GET', `/v1/homes/${id.cottage}`);
    await stops('not_found', 'bunty', 'POST', `/v1/homes/units/${id.c}/start`);
    for (const [m, p] of [['GET', '/v1/homes/money'], ['POST', '/v1/homes/stays'], ['POST', '/v1/homes/sync'], ['PATCH', `/v1/homes/${id.villa}`], ['DELETE', `/v1/homes/${id.villa}`], ['GET', '/v1/leads'], ['GET', '/v1/rooms'], ['GET', '/v1/homes/people']]) await stops('forbidden', 'bunty', m!, p!, m === 'GET' ? undefined : {});
    const home = await get('bunty', `/v1/homes/${id.villa}`);
    expect(home.home.wifiPass).toBe('boat1234');
    expect(JSON.stringify([home, await get('bunty', '/v1/homes'), await get('bunty', '/v1/homes/vacancy')])).not.toMatch(/ratePaise|totalPaise|cleaningFee|share/);
  });
});

describe('a guest from booking to a clean home', () => {
  it('books the villa and refuses a second guest on the same nights', async () => {
    const r = await post('asha', '/v1/homes/stays', { roomId: id.v, guestName: 'Ravi Menon', guestPhone: '9876500011', checkIn: D(0), checkOut: D(2), guests: 8, site: 'airbnb', paidOnSite: true });
    id.ravi = r.id;
    expect(r.warnings[0]).toContain('sleeps 6');
    await stops('room_taken', 'asha', 'POST', '/v1/homes/stays', { roomId: id.v, guestName: 'Someone Else', checkIn: D(1), checkOut: D(3) });
    await stops('invalid', 'asha', 'POST', '/v1/homes/stays', { roomId: id.v, guestName: 'Past Guest', checkIn: D(-5), checkOut: D(-3) });
    expect(await unit(id.v!)).toMatchObject({ state: 'arriving', next: { guestName: 'Ravi Menon', totalPaise: 1000000 } });
    const v = await get('asha', '/v1/homes/vacancy?days=7');
    expect(v.units.find((u: any) => u.roomId === id.v)).toMatchObject({ freeNights: 5 });
    expect(v.free.map((f: any) => f.homes)).toEqual([3, 3, 4, 4, 4, 4, 4]);
  });

  it('the caretaker lets the guest in, adds food and collects only the food', async () => {
    await stops('id_missing', 'bunty', 'POST', `/v1/homes/stays/${id.ravi}/in`);
    await post('bunty', `/v1/homes/stays/${id.ravi}/id`, { idType: 'aadhaar', idNumber: '999900001111' });
    await post('bunty', `/v1/homes/stays/${id.ravi}/in`);
    expect((await unit(id.v!, 'bunty')).state).toBe('staying');
    await post('asha', '/v1/cafe/menu', { name: 'Poha', category: 'Breakfast', pricePaise: 8000, diet: 'veg' });
    const { menu } = await get('bunty', '/v1/homes/menu');
    await post('bunty', `/v1/homes/stays/${id.ravi}/food`, { lines: [{ menuItemId: menu[0].id, qty: 3 }] });
    const s = await get('bunty', `/v1/homes/stays/${id.ravi}`);
    expect(s).toMatchObject({ collectPaise: 24000, extras: [{ description: '3 × Poha', amountPaise: 24000 }], home: { wifiPass: 'boat1234' } });
    expect(s.totalPaise).toBeUndefined();
    expect(await get('asha', `/v1/homes/stays/${id.ravi}`)).toMatchObject({ totalPaise: 1074000, paidPaise: 1050000, collectPaise: 24000 });
    await stops('not_found', 'chanda', 'GET', `/v1/homes/stays/none`);
  });

  it('check-out leaves the home dirty; cleaning with damage opens a repair and a shopping list', async () => {
    await stops('balance_due', 'bunty', 'POST', `/v1/homes/stays/${id.ravi}/out`, { ok: LATE });
    await post('bunty', `/v1/homes/stays/${id.ravi}/payments`, { amountPaise: 24000, method: 'cash' });
    await post('bunty', `/v1/homes/stays/${id.ravi}/out`, { ok: LATE });
    expect((await unit(id.v!)).state).toBe('dirty');
    expect((await get('asha', '/v1/homes')).counts).toMatchObject({ total: 4, free: 3, toClean: 1 });
    await post('chanda', `/v1/homes/units/${id.v}/start`);
    expect((await unit(id.v!)).state).toBe('cleaning');
    const done = { condition: 'small_damage', damage: 'Bathroom tap leaks', toBuy: 'Soap, tissue', leftBehind: 'Phone charger', skipped: ['Clean the bathroom'] };
    await stops('invalid', 'chanda', 'POST', `/v1/homes/units/${id.v}/done`, { condition: 'big_damage' });
    await stops('not_all_done', 'chanda', 'POST', `/v1/homes/units/${id.v}/done`, done);
    const r = await post('chanda', `/v1/homes/units/${id.v}/done`, { ...done, ok: ['not_all_done'] });
    expect(await unit(id.v!)).toMatchObject({ state: 'ready', repairs: 1 });
    const h = await get('asha', `/v1/homes/${id.villa}`);
    expect(h.cleanings[0]).toMatchObject({ condition: 'small_damage', damage: 'Bathroom tap leaks', leftBehind: 'Phone charger', after: 'Ravi Menon', skipped: ['Clean the bathroom'], bought: false });
    expect(h.cleanings[0].startedAt).toBeTruthy();
    const { toBuy } = await get('asha', '/v1/homes');
    expect(toBuy).toMatchObject([{ home: 'Lake Villa', what: 'Soap, tissue' }]);
    await post('bunty', `/v1/homes/bought/${toBuy[0].id}`);
    expect((await get('asha', '/v1/homes')).toBuy).toEqual([]);
    await post('bunty', `/v1/homes/repairs/${r.ticketId}/done`);
    expect((await unit(id.v!)).repairs).toBe(0);
  });

  it('big damage closes the home until the repair is done, then it is cleaned again', async () => {
    const r = await post('chanda', `/v1/homes/units/${id.r1}/done`, { condition: 'big_damage', damage: 'Ceiling is leaking', closeHome: true });
    expect((await unit(id.r1!)).state).toBe('repair');
    const s = await post('asha', '/v1/homes/stays', { roomId: id.r1, guestName: 'Early Bird', checkIn: D(0), checkOut: D(1) });
    expect((await unit(id.r1!)).hurry).toBe(true);
    await stops('out_of_order', 'chanda', 'POST', `/v1/homes/stays/${s.id}/in`, { ok: ['id_missing'] });
    await stops('out_of_order', 'chanda', 'POST', `/v1/homes/units/${id.r1}/done`, { condition: 'good' });
    await post('chanda', `/v1/homes/repairs/${r.ticketId}/done`);
    expect((await unit(id.r1!)).state).toBe('dirty');
    await post('chanda', `/v1/homes/units/${id.r1}/done`, { condition: 'good' });
    expect((await unit(id.r1!)).state).toBe('arriving');
    await post('chanda', `/v1/homes/stays/${s.id}/in`, { ok: ['id_missing'] });
    await stops('room_occupied', 'chanda', 'POST', `/v1/homes/units/${id.r1}/repairs`, { title: 'Paint the wall', closeHome: true });
    expect(await get('chanda', `/v1/homes/stays/${s.id}`)).toMatchObject({ collectPaise: 150000 });
  });
});

describe('leads and money', () => {
  it('an enquiry from Airbnb becomes a booking and is marked won', async () => {
    const lead = await post('asha', '/v1/leads', { name: 'Neha Gupta', phone: '9876500022', source: 'airbnb', eventType: 'stay', eventDate: D(10), guests: 2 });
    expect((await get('mohan', '/v1/leads?stage=open')).leads).toHaveLength(1);
    await post('mohan', '/v1/homes/stays', { roomId: id.c, guestName: 'Neha Gupta', guestPhone: '9876500022', checkIn: D(10), checkOut: D(12), guests: 2, leadId: lead.id });
    expect((await get('asha', `/v1/leads/${lead.id}`)).lead.stage).toBe('won');
  });

  it('adds up what each home earned and spent', async () => {
    const cost = await post('bunty', '/v1/homes/costs', { homeId: id.villa, kind: 'repair', amountPaise: 70000, note: 'Tap', spentOn: D(0) });
    await stops('not_found', 'bunty', 'POST', '/v1/homes/costs', { homeId: id.cottage, kind: 'repair', amountPaise: 1, spentOn: D(0) });
    const m = await get('asha', '/v1/homes/money');
    // Ravi left after one night of two; Airbnb pays the same. Plus the cleaning fee and food.
    expect(m.homes.find((h: any) => h.name === 'Lake Villa')).toMatchObject({ nights: 1, stayPaise: 1000000, extraPaise: 74000, costPaise: 70000, profitPaise: 1004000 });
    await does('asha', 'DELETE', `/v1/homes/costs/${cost.id}`);
    expect((await get('asha', '/v1/homes/money')).totals.costPaise).toBe(0);
  });
});

describe('calendar links', () => {
  const ics = (events: [string, string, string, string][]) => ['BEGIN:VCALENDAR', ...events.flatMap(([uid, a, b, t]) => ['BEGIN:VEVENT', `UID:${uid}`, `DTSTART;VALUE=DATE:${a.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${b.replace(/-/g, '')}`, `SUMMARY:${t}`, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
  let feed = '';
  const sync = async () => {
    await env.DB.prepare('UPDATE home_calendars SET synced_at = NULL').run();
    vi.stubGlobal('fetch', async () => new Response(feed));
    return post('asha', '/v1/homes/sync');
  };

  it('takes in new, moved and cancelled bookings and warns about a clash', async () => {
    const path = `/v1/homes/units/${id.c}/calendar`;
    await stops('invalid', 'asha', 'PUT', path, { site: 'airbnb', url: 'https://evil.example/a.ics' });
    await does('asha', 'PUT', path, { site: 'airbnb', url: 'https://www.airbnb.co.in/calendar/ical/1.ics?s=x' });
    feed = ics([['a1', D(3), D(5), 'Reserved'], ['b', D(20), D(22), 'Airbnb (Not available)'], ['a2', D(11), D(13), 'Reserved']]);
    const r = await sync();
    expect(r).toMatchObject({ added: 1, left: 0 });
    expect(r.problem).toContain('Neha Gupta');
    expect((await get('asha', '/v1/homes')).calendarProblems).toHaveLength(1);
    const next = (await unit(id.c!)).next;
    expect(next).toMatchObject({ guestName: 'Airbnb guest', site: 'airbnb', checkIn: D(3), needsDetails: true });
    expect(await sync()).toMatchObject({ added: 0, changed: 0, cancelled: 0 });

    // The owner fills in the name and the payout; the money is already with Airbnb.
    await does('asha', 'PATCH', `/v1/homes/stays/${next.id}`, { guestName: 'Tom Hill', totalPaise: 600000 });
    expect(await get('asha', `/v1/homes/stays/${next.id}`)).toMatchObject({ stay: { guestName: 'Tom Hill' }, totalPaise: 600000, collectPaise: 0 });

    feed = ics([['a1', D(4), D(7), 'Reserved']]);
    expect(await sync()).toMatchObject({ changed: 1, cancelled: 0 });
    expect((await unit(id.c!)).next).toMatchObject({ guestName: 'Tom Hill', checkIn: D(4), checkOut: D(7) });
    feed = ics([]);
    expect(await sync()).toMatchObject({ cancelled: 1 });
    expect((await unit(id.c!)).next.guestName).toBe('Neha Gupta');
  });

  it('a broken link is reported and cancels nothing', async () => {
    vi.stubGlobal('fetch', async () => new Response('oops', { status: 500 }));
    await env.DB.prepare('UPDATE home_calendars SET synced_at = NULL').run();
    expect((await post('asha', '/v1/homes/sync')).problem).toContain('could not be read');
    expect((await unit(id.c!)).next.guestName).toBe('Neha Gupta');
  });

  it('never follows a link away from the booking sites', async () => {
    const opened: string[] = [];
    vi.stubGlobal('fetch', async (u: string) => { opened.push(u); return new Response(null, { status: 302, headers: { location: 'https://evil.example/x' } }); });
    await env.DB.prepare('UPDATE home_calendars SET synced_at = NULL').run();
    await post('asha', '/v1/homes/sync');
    expect(opened).toHaveLength(1);
  });

  it('shares taken dates without names, and not back to the site they came from', async () => {
    const share = new URL((await get('asha', `/v1/homes/${id.cottage}`)).units[0].share).pathname;
    const text = async (p: string) => (await app.request(p, {}, env)).text();
    const all = await text(`${share}/airbnb.ics`);
    expect(readCalendar(all)).toMatchObject([{ from: D(10), to: D(12) }]);
    expect(all).not.toContain('Neha');
    expect((await app.request('/h/wrong/airbnb.ics', {}, env)).status).toBe(404);
  });
});

describe('notifications and search', () => {
  it('speak about homes, not hotel pages', async () => {
    const { items } = await get('asha', '/v1/inbox');
    expect(items.map((i: any) => i.path)).not.toContain('/night-audit');
    expect(items.filter((i: any) => /rooms|housekeeping/.test(i.path))).toEqual([]);
    const { stay } = await get('asha', `/v1/homes/stays/${(await get('asha', `/v1/homes/${id.cottage}`)).stays[0].id}`);
    const hit = (await get('asha', `/v1/search?q=${encodeURIComponent(stay.guestName)}`)).hits.find((h: any) => h.kind === 'Guest');
    expect(hit.path).toMatch(/^\/homes\/stay\//);
    expect(hit.sub).not.toContain('Room');
  });
});

describe('changing homes', () => {
  it('will not remove a home with a guest coming, and keeps history when it is removed', async () => {
    await stops('has_guests', 'asha', 'DELETE', `/v1/homes/${id.cottage}`);
    await stops('last_unit', 'asha', 'DELETE', `/v1/homes/units/${id.c}`);
    await does('asha', 'PATCH', `/v1/homes/${id.villa}`, { name: 'Lake House', checklist: ['Feed the fish'] });
    expect((await get('bunty', `/v1/homes/${id.villa}`)).home).toMatchObject({ name: 'Lake House', checklist: ['Feed the fish'], wifiPass: 'boat1234' });
    await does('asha', 'DELETE', `/v1/homes/units/${id.r2}`);
    await does('asha', 'DELETE', `/v1/homes/${id.villa}`);
    expect(await units()).toHaveLength(2);
    expect((await get('asha', '/v1/homes/money')).homes.map((h: any) => h.name)).toContain('Lake House');
    await post('asha', '/v1/homes', { name: 'Lake House', units: [{ name: 'Whole home', ratePaise: 100 }] });
  });

  it('is closed to a hotel, and a hotel never gets a caretaker', async () => {
    orgId = '';
    orgId = (await post('hotelier', '/v1/orgs', { name: 'Plain Hotel', venueType: 'hotel', city: 'Agra', gstPercent: 18, spaces: [] })).id;
    await stops('not_homes', 'hotelier', 'GET', '/v1/homes');
    const { code } = await get('hotelier', '/v1/org/join-code');
    const org = orgId;
    orgId = '';
    await post('ramu', '/v1/orgs/join-request', { code, role: 'caretaker' });
    orgId = org;
    expect((await get('hotelier', '/v1/org/join-requests')).requests[0].role).toBe('staff');
  });
});

describe('small rules', () => {
  it('works out what a home is doing', () => {
    const t = '2026-05-10';
    expect(homeState({ hk: 'clean', today: t, inside: { checkOut: '2026-05-12' } })).toBe('staying');
    expect(homeState({ hk: 'clean', today: t, inside: { checkOut: t } })).toBe('leaving');
    expect(homeState({ hk: 'dirty', today: t, arrivingToday: true })).toBe('dirty');
    expect(homeState({ hk: 'inspected', today: t })).toBe('ready');
    expect(rolesFor('airbnb')).toEqual(['owner', 'manager', 'caretaker']);
    expect(rolesFor('hotel')).not.toContain('caretaker');
  });
  it('reads folded lines and refuses lookalike addresses', () => {
    expect(readCalendar('BEGIN:VEVENT\r\nUID:ab\r\n c\r\nDTSTART:20260501T100000Z\r\nSUMMARY:Reserved\r\nEND:VEVENT')).toEqual([{ id: 'abc', from: '2026-05-01', to: '2026-05-02', title: 'Reserved' }]);
    for (const bad of ['http://www.airbnb.com/x', 'https://airbnb.com.evil.io/x', 'https://notairbnb.com/x', 'https://a@airbnb.com/x', 'https://localhost/x', 'nonsense']) expect(calendarUrlOk(bad), bad).toBe(false);
    expect(calendarUrlOk('https://ical.booking.com/v1/export?t=1')).toBe(true);
    expect(writeCalendar([], '2026-01-01T00:00:00.000Z')).toContain('END:VCALENDAR');
  });
});
