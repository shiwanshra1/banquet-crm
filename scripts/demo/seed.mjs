// Fills a PRIVATE local server with a made-up hotel and a made-up Airbnb, then saves everything as apps/api/demo/snapshot.json.
// Every name and number here is invented. Never point this at the live server.
//   1. wrangler dev --local --persist-to C:/x/demodb --port 8787 --var AUTH_DEV_BYPASS:1   (on an empty, migrated database)
//   2. node scripts/demo/seed.mjs <path to that database's .sqlite file>
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, writeFileSync } from 'node:fs';

const B = 'http://127.0.0.1:8787';
let org = '';
let bad = 0;
const DAY = 864e5, IST = 5.5 * 36e5;
const D = (n) => new Date(Date.now() + IST + n * DAY).toISOString().slice(0, 10);
/** A moment on day n at an Indian clock time. */
const at = (n, hhmm) => new Date(Date.parse(`${D(n)}T${hhmm}:00Z`) - IST).toISOString();
const ago = (min) => new Date(Date.now() - min * 6e4).toISOString();
async function call(who, m, p, b) {
  const r = await fetch(B + p, { method: m, headers: { 'content-type': 'application/json', authorization: `Bearer dev:demo-${who}:${who}@demo.atithiflow.in`, ...(org ? { 'x-org-id': org } : {}) }, body: b === undefined ? undefined : JSON.stringify(b) });
  const j = await r.json().catch(() => ({}));
  if (r.status > 299) { bad++; console.log('!!', who, m, p, r.status, JSON.stringify(j).slice(0, 220)); }
  return j;
}
const post = (w, p, b = {}) => call(w, 'POST', p, b);
const consent = { version: '2026-12', essential: true, marketing: false, analytics: false };
const db = new DatabaseSync(process.argv[2]);
db.exec('PRAGMA busy_timeout=8000');
const q = (s, ...a) => db.prepare(s).run(...a);
const all = (s, ...a) => db.prepare(s).all(...a);
const rnd = ((s) => () => ((s = (s * 16807) % 2147483647) / 2147483647))(20261229);
const pick = (a) => a[Math.floor(rnd() * a.length)];

// ── People ───────────────────────────────────────────────────────────────
const JOBS = { manager: 'manager', sales: 'sales', front_desk: 'frontdesk', captain: 'captain', waiter: 'waiter', kitchen: 'kitchen', store: 'store', housekeeping: 'housekeeping', maintenance: 'maintenance', hr: 'hr', accounts: 'accounts', staff: 'staff' };
await post('owner', '/v1/me/consent', consent);
org = (await post('owner', '/v1/orgs', { name: 'Shagun Palace', venueType: 'unified', city: 'Lucknow', phone: '9000000001', gstPercent: 18, upiId: 'demo@example', spaces: [
  { name: 'Grand Hall', type: 'hall', capacityMin: 50, capacityMax: 600, basePlatePaise: 120000, rentPaise: 7500000 },
  { name: 'Rose Lawn', type: 'lawn', capacityMin: 100, capacityMax: 1200, basePlatePaise: 110000, rentPaise: 10000000 },
  { name: 'Terrace', type: 'terrace', capacityMin: 20, capacityMax: 150, basePlatePaise: 90000, rentPaise: 2500000 }] })).id;
const HOTEL = org;
await call('owner', 'PATCH', '/v1/org', { legalName: 'Shagun Palace (demo)', address: '1 Demo Road, Lucknow', state: 'Uttar Pradesh', pincode: '226001', checkInTime: '12:00', checkOutTime: '11:00', discountLimitPct: 10, pettyCashLimitPaise: 100000, revenueTargetPaise: 600000000, mealCpPaise: 30000, mealMapPaise: 80000, mealApPaise: 130000 });
for (const [role, who] of Object.entries(JOBS)) {
  const { code } = await post('owner', '/v1/org/invites', { role });
  org = '';
  await post(who, '/v1/me/consent', consent);
  await post(who, '/v1/orgs/join', { code });
  org = HOTEL;
}
for (const s of ['profile', 'outlets', 'room_types', 'rooms', 'halls', 'departments', 'stock', 'team']) await post('owner', '/v1/org/setup', { step: s, done: true });

const STAFF = [ // name, job, department, monthly pay in rupees, login
  ['Kiran Mehta', 'General manager', 'management', 55000, 'manager'], ['Isha Verma', 'Banquet sales', 'banquet', 32000, 'sales'], ['Geeta Rani', 'Front desk', 'front_desk', 22000, 'frontdesk'],
  ['Sunil Yadav', 'Restaurant captain', 'service', 24000, 'captain'], ['Imran Ansari', 'Waiter', 'service', 16000, 'waiter'], ['Raju Kumar', 'Head chef', 'kitchen', 38000, 'kitchen'], ['Mohan Lal', 'Store keeper', 'store', 19000, 'store'],
  ['Kamla Devi', 'Housekeeping', 'housekeeping', 15000, 'housekeeping'], ['Vikas Pal', 'Electrician', 'maintenance', 18000, 'maintenance'], ['Pooja Nair', 'HR', 'management', 30000, 'hr'], ['Nitin Shah', 'Accountant', 'accounts', 34000, 'accounts'],
  ['Deepak Singh', 'Helper', 'banquet', 13000, 'staff'], ['Suresh Babu', 'Waiter', 'service', 16000, null], ['Lakshmi N', 'Cook', 'kitchen', 21000, null], ['Ramesh T', 'Security guard', 'security', 14000, null]];
const st = {};
for (const [i, [name, title, department, pay, login]] of STAFF.entries()) {
  const r = await post('owner', '/v1/hr/staff', { name, title, department, payType: 'monthly', ratePaise: pay * 100, phone: `90000002${String(i + 10)}`, joinedOn: D(-200 - i * 20), ...(login ? { uid: `demo-${login}` } : {}) });
  st[login ?? name] = r.id;
}
await call('owner', 'PUT', `/v1/team/staff/${st.frontdesk}/pin`, { pin: '1234' });
for (const [login, id] of Object.entries(st)) if (JOBS[login] || Object.values(JOBS).includes(login)) q('UPDATE staff SET uid = ? WHERE id = ?', `demo-${login}`, id);

// ── Places, rooms, stock ─────────────────────────────────────────────────
await post('owner', '/v1/org/outlets', { outlets: [{ name: 'Shagun Restaurant', type: 'restaurant', monthlyTargetPaise: 90000000 }, { name: 'Garden Cafe', type: 'cafe', sharesWith: '#0', monthlyTargetPaise: 40000000 }, { name: 'Room service', type: 'room_service', sharesWith: '#0', monthlyTargetPaise: 15000000 }] });
const OUT = Object.fromEntries((await call('owner', 'GET', '/v1/org/outlets')).outlets.map((o) => [o.name, o.id]));
const types = (await post('owner', '/v1/hotel/room-types', { roomTypes: [{ name: 'Deluxe', beds: 'King bed', baseRatePaise: 350000, extraBedPaise: 80000, amenities: ['AC', 'TV', 'Wi-Fi'] }, { name: 'Suite', beds: 'King bed and sofa', maxAdults: 3, baseRatePaise: 800000, extraBedPaise: 100000, amenities: ['AC', 'TV', 'Wi-Fi', 'Bathtub'] }] })).ids;
await post('owner', '/v1/hotel/floors', { floors: [1, 2].map((f) => ({ floor: String(f), rooms: Array.from({ length: 8 }, (_, k) => ({ number: `${f}0${k + 1}`, roomTypeId: types[f === 2 && k > 3 ? 1 : 0] })) })) });
const I = {};
for (const [name, category, unit, cost, qty, low, life] of [
  ['Paneer', 'dairy', 'kg', 340, 14, 25, 5], ['Milk', 'dairy', 'l', 62, 70, 30, 3], ['Curd', 'dairy', 'kg', 80, 18, 10, 4], ['Butter', 'dairy', 'kg', 520, 9, 5, 60], ['Chicken', 'meat', 'kg', 240, 35, 20, 3], ['Mutton', 'meat', 'kg', 720, 12, 8, 3],
  ['Basmati rice', 'grocery', 'kg', 95, 180, 60, 0], ['Wheat flour', 'grocery', 'kg', 42, 120, 50, 90], ['Black dal', 'grocery', 'kg', 130, 40, 15, 0], ['Sugar', 'grocery', 'kg', 46, 55, 20, 0], ['Tomato', 'vegetables', 'kg', 32, 22, 40, 6], ['Onion', 'vegetables', 'kg', 28, 95, 40, 20],
  ['Potato', 'vegetables', 'kg', 24, 80, 30, 25], ['Cauliflower', 'vegetables', 'kg', 35, 20, 10, 5], ['Refined oil', 'oil', 'l', 140, 75, 40, 0], ['Garam masala', 'spices', 'kg', 620, 6, 3, 0], ['Tea', 'beverages', 'kg', 480, 8, 3, 0], ['Coffee', 'beverages', 'kg', 900, 5, 2, 0],
  ['Water bottles', 'beverages', 'bottle', 12, 300, 120, 0], ['Paper napkins', 'disposables', 'packet', 40, 30, 50, 0], ['Floor cleaner', 'cleaning', 'l', 110, 14, 6, 0], ['Bath soap', 'cleaning', 'pcs', 8, 240, 100, 0]])
  I[name] = (await post('store', '/v1/inventory/items', { name, category, unit, reorderLevel: low, costPaise: cost * 100, openingQty: qty, shelfLifeDays: life })).id;
const pk = {};
for (const [name, kind, plate, lines] of [
  ['Silver Veg', 'veg', 900, { Paneer: 0.05, 'Basmati rice': 0.1, 'Wheat flour': 0.08, Tomato: 0.05, Onion: 0.05, 'Refined oil': 0.02 }],
  ['Royal Veg', 'veg', 1300, { Paneer: 0.09, 'Basmati rice': 0.12, 'Black dal': 0.05, Tomato: 0.07, Onion: 0.06, Butter: 0.02, 'Refined oil': 0.03, Milk: 0.1 }],
  ['Royal Non-veg', 'non_veg', 1600, { Chicken: 0.18, Mutton: 0.08, 'Basmati rice': 0.12, Tomato: 0.07, Onion: 0.08, 'Garam masala': 0.005, 'Refined oil': 0.03 }]])
  pk[name] = (await post('kitchen', '/v1/inventory/packages', { name, kind, platePaise: plate * 100, lines: Object.entries(lines).map(([k, qtyPerPlate]) => ({ itemId: I[k], qtyPerPlate })) })).id;
const vend = {};
for (const [i, [name, categories]] of [['Sharma Dairy', ['dairy']], ['Fresh Farm Vegetables', ['vegetables']], ['City Meat House', ['meat']], ['Gupta Grocery', ['grocery', 'spices', 'oil']]].entries()) vend[name] = (await post('store', '/v1/inventory/vendors', { name, phone: `900000050${i}`, categories })).id;
const po = async (v, lines) => (await post('owner', '/v1/inventory/pos', { vendorId: vend[v], lines: lines.map(([k, qty, c]) => ({ itemId: I[k], qty, unitCostPaise: c * 100 })) })).id;
const p1 = await po('Gupta Grocery', [['Basmati rice', 60, 95], ['Refined oil', 30, 140]]);
await post('owner', `/v1/inventory/pos/${p1}/sent`); await post('owner', `/v1/inventory/pos/${p1}/received`); await post('owner', `/v1/inventory/pos/${p1}/paid`, { amountPaise: 990000, method: 'upi' });
const p2 = await po('City Meat House', [['Chicken', 20, 240]]);
await post('owner', `/v1/inventory/pos/${p2}/sent`); await post('owner', `/v1/inventory/pos/${p2}/received`);
const p3 = await po('Fresh Farm Vegetables', [['Tomato', 60, 32], ['Onion', 40, 28]]); await post('owner', `/v1/inventory/pos/${p3}/sent`);
await po('Sharma Dairy', [['Paneer', 40, 340], ['Milk', 60, 62]]);
await post('store', '/v1/inventory/moves', { itemId: I.Milk, type: 'purchase', qty: 20, unitCostPaise: 6200, expiresOn: D(1), note: 'Morning delivery' });
await post('store', '/v1/inventory/moves', { itemId: I.Curd, type: 'purchase', qty: 6, unitCostPaise: 8000, expiresOn: D(2) });
await post('kitchen', '/v1/inventory/moves', { itemId: I.Cauliflower, type: 'wastage', qty: 2, reason: 'spoiled' });
await post('store', '/v1/stock/transfers', { from: null, to: OUT['Shagun Restaurant'], lines: [['Paneer', 4], ['Basmati rice', 25], ['Butter', 3], ['Tomato', 8], ['Onion', 15], ['Chicken', 12], ['Tea', 2], ['Milk', 20], ['Coffee', 1]].map(([k, qty]) => ({ itemId: I[k], qty })), note: 'For the restaurant kitchen' });

// ── Menu with prices and recipes, tables ─────────────────────────────────
const MENU = [
  ['Masala Chai', 'drinks', 40, 'veg', { Milk: 0.1, Tea: 0.005, Sugar: 0.01 }], ['Filter Coffee', 'drinks', 70, 'veg', { Milk: 0.12, Coffee: 0.01, Sugar: 0.01 }], ['Cold Coffee', 'drinks', 140, 'veg', { Milk: 0.2, Coffee: 0.01, Sugar: 0.02 }], ['Sweet Lassi', 'drinks', 110, 'veg', { Curd: 0.15, Sugar: 0.02 }], ['Fresh Lime Soda', 'drinks', 90, 'vegan', {}], ['Mineral Water', 'drinks', 30, 'vegan', { 'Water bottles': 1 }],
  ['Paneer Tikka', 'starters', 280, 'veg', { Paneer: 0.15, Onion: 0.05, 'Refined oil': 0.02 }], ['Veg Spring Roll', 'starters', 220, 'veg', { 'Wheat flour': 0.06, 'Refined oil': 0.04 }], ['Crispy Corn', 'starters', 210, 'vegan', { 'Refined oil': 0.04 }], ['Chicken Tikka', 'starters', 340, 'non_veg', { Chicken: 0.2, 'Refined oil': 0.02 }], ['Mutton Seekh Kebab', 'starters', 420, 'non_veg', { Mutton: 0.18 }],
  ['Dal Makhani', 'main course', 240, 'veg', { 'Black dal': 0.08, Butter: 0.02 }], ['Paneer Butter Masala', 'main course', 320, 'veg', { Paneer: 0.14, Tomato: 0.12, Butter: 0.03 }], ['Aloo Gobi', 'main course', 210, 'vegan', { Potato: 0.12, Cauliflower: 0.12, 'Refined oil': 0.02 }], ['Jain Mixed Veg', 'main course', 250, 'jain', { Cauliflower: 0.1, Tomato: 0.08 }], ['Butter Chicken', 'main course', 420, 'non_veg', { Chicken: 0.22, Tomato: 0.12, Butter: 0.03 }], ['Mutton Rogan Josh', 'main course', 520, 'non_veg', { Mutton: 0.2, Onion: 0.08 }],
  ['Veg Biryani', 'rice', 260, 'veg', { 'Basmati rice': 0.15, Onion: 0.05 }], ['Chicken Biryani', 'rice', 360, 'non_veg', { 'Basmati rice': 0.15, Chicken: 0.18 }], ['Jeera Rice', 'rice', 160, 'veg', { 'Basmati rice': 0.14 }],
  ['Butter Naan', 'breads', 50, 'veg', { 'Wheat flour': 0.09, Butter: 0.01 }], ['Tandoori Roti', 'breads', 25, 'vegan', { 'Wheat flour': 0.07 }], ['Laccha Paratha', 'breads', 60, 'veg', { 'Wheat flour': 0.1 }],
  ['Veg Sandwich', 'cafe snacks', 150, 'veg', { Tomato: 0.04 }], ['Paneer Burger', 'cafe snacks', 190, 'veg', { Paneer: 0.08 }], ['French Fries', 'cafe snacks', 140, 'vegan', { Potato: 0.18, 'Refined oil': 0.04 }],
  ['Gulab Jamun', 'desserts', 90, 'veg', { Sugar: 0.04, Milk: 0.05 }], ['Chocolate Brownie', 'desserts', 180, 'veg', { Butter: 0.03, Sugar: 0.04 }]];
const M = {}, PRICE = {};
for (const [name, category, price, diet, lines] of MENU) {
  M[name] = (await post('kitchen', '/v1/cafe/menu', { name, category, pricePaise: price * 100, diet, lines: Object.entries(lines).map(([k, qty]) => ({ itemId: I[k], qty })) })).id;
  PRICE[M[name]] = price * 100;
}
await post('kitchen', `/v1/cafe/menu/${M['Mutton Seekh Kebab']}/hide`);
await post('kitchen', '/v1/cafe/tables', { tables: ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8'].map((name, i) => ({ name, seats: i > 5 ? 8 : 4, zone: 'Restaurant', outletId: OUT['Shagun Restaurant'] })) });
await post('kitchen', '/v1/cafe/tables', { tables: ['C1', 'C2', 'C3', 'C4'].map((name) => ({ name, seats: 2, zone: 'Garden Cafe', outletId: OUT['Garden Cafe'] })) });
const T = Object.fromEntries((await call('waiter', 'GET', '/v1/cafe/tables')).tables.map((t) => [t.name, t.id]));

// ── Leads, enquiries, events ─────────────────────────────────────────────
const S = Object.fromEntries((await call('owner', 'GET', '/v1/org/spaces')).spaces.map((s) => [s.name, s.id]));
const EV = { wedding: 18, corporate: 18 };
const book = async (title, client, ev, guests, space, d, slot, plate, paid, pack = 'Royal Veg', status = 'confirmed', n = 10) => {
  const b = await post('sales', '/v1/bookings', { title, clientName: client, clientPhone: `90000003${n}`, eventType: ev, guests, platePaise: plate * 100, gstPercent: EV[ev] ?? 18, addons: [{ label: 'Flower decoration', amountPaise: 4500000 }, { label: 'DJ and lights', amountPaise: 2500000 }], spaceId: S[space], date: D(d), slot, status, packageId: pk[pack], startTime: slot === 'morning' ? '10:00' : '19:00', endTime: slot === 'morning' ? '15:00' : '23:30' });
  if (paid && b.id) await post('sales', `/v1/bookings/${b.id}/payments`, { amountPaise: paid * 100, method: 'upi', paidOn: D(0) });
  return b.id;
};
const wed = await book('Sharma Wedding', 'Rohit Sharma', 'wedding', 450, 'Grand Hall', 0, 'evening', 1400, 500000, 'Royal Veg', 'confirmed', 11);
await book('Kapoor Birthday', 'Neha Kapoor', 'birthday', 80, 'Terrace', 0, 'morning', 900, 60000, 'Silver Veg', 'confirmed', 12);
await book('Verma Reception', 'Anil Verma', 'reception', 600, 'Rose Lawn', 1, 'evening', 1300, 400000, 'Royal Veg', 'confirmed', 13);
await book('Gupta Engagement', 'Pooja Gupta', 'engagement', 180, 'Grand Hall', 2, 'evening', 1100, 100000, 'Silver Veg', 'confirmed', 14);
await book('Annual Sales Meet', 'Bright Labs', 'corporate', 220, 'Grand Hall', 3, 'morning', 950, 150000, 'Silver Veg', 'confirmed', 15);
await book('Mishra Wedding', 'Karan Mishra', 'wedding', 750, 'Rose Lawn', 5, 'full_day', 1600, 700000, 'Royal Non-veg', 'confirmed', 16);
await book('Singh Anniversary', 'Tara Singh', 'other', 120, 'Terrace', 7, 'evening', 1000, 40000, 'Silver Veg', 'confirmed', 17);
await book('Rao Reception', 'Meena Rao', 'reception', 400, 'Rose Lawn', 11, 'evening', 1250, 0, 'Royal Veg', 'hold', 18);
await book('Khan Wedding', 'Imran Khan S', 'wedding', 650, 'Rose Lawn', 16, 'full_day', 1600, 350000, 'Royal Non-veg', 'confirmed', 19);
await book('Mehta Wedding', 'Dev Mehta', 'wedding', 550, 'Grand Hall', 23, 'full_day', 1500, 500000, 'Royal Veg', 'confirmed', 20);
await call('sales', 'PATCH', `/v1/bookings/${wed}`, { beoNotes: 'Welcome drinks at 7 pm. Jain counter for 20 guests. Cake at 10 pm.' });
await post('sales', `/v1/bookings/${wed}/guests`, { guests: [['Suresh Sharma', 'groom', 4, true, 'veg'], ['Kavita Joshi', 'bride', 3, true, 'jain'], ['Manoj Tiwari', 'groom', 2, false, 'veg'], ['Anita Desai', 'bride', 5, false, 'veg'], ['Farhan Ali', 'host', 2, false, 'veg'], ['Lata Menon', 'bride', 1, true, 'vegan'], ['Harish Rawat', 'groom', 4, false, 'veg'], ['Ritu Saxena', 'bride', 2, false, 'jain']].map((g, i) => ({ name: g[0], side: g[1], partySize: g[2], vip: g[3], diet: g[4], rsvp: 'yes', table: `T${i + 1}` })) });
for (const g of ((await call('owner', 'GET', `/v1/bookings/${wed}/guests`)).guests ?? []).slice(0, 3)) await call('frontdesk', 'PATCH', `/v1/bookings/${wed}/guests/${g.id}`, { checkedIn: true });
for (const [i, l] of [['Priya Malhotra', 'whatsapp', 'wedding', 30, 550, 825000, 'new'], ['Arjun Nair', 'instagram', 'reception', 25, 350, 420000, 'site_visit'], ['Sunita Yadav', 'walk_in', 'engagement', 12, 200, 240000, 'new'], ['Vikram Joshi', 'referral', 'wedding', 45, 700, 1100000, 'tasting'], ['Bright Labs', 'corporate', 'corporate', 20, 150, 180000, 'contacted'], ['Nisha Agarwal', 'justdial', 'birthday', 9, 80, 75000, 'new'], ['Rahul Sinha', 'phone', 'wedding', 60, 400, 560000, 'contacted'], ['Farah Khan', 'website', 'reception', 40, 300, 360000, 'lost']].entries()) {
  const r = await post('sales', '/v1/leads', { name: l[0], phone: `90000001${10 + i}`, source: l[1], eventType: l[2], eventDate: D(l[3]), guests: l[4], budgetPaise: l[5] * 100, slot: 'evening', spaceId: S['Rose Lawn'], notes: i === 0 ? 'Wants the lawn, veg only, flower stage' : '' });
  if (l[6] !== 'new') await call('sales', 'PATCH', `/v1/leads/${r.id}`, { stage: l[6], ...(l[6] === 'lost' ? { lostReason: 'Too expensive' } : {}) });
}
for (const [i, e] of [['call_in', 'room', 'follow_up', 'Ajay Rana', { forDate: D(4), forDateEnd: D(6), roomsWanted: 2, followUpOn: D(0), note: 'Wants two deluxe rooms' }], ['walk_in', 'party', 'price_check', 'Shalini Roy', { forDate: D(18), partySize: 60 }], ['whatsapp', 'wedding', 'follow_up', 'Tarun Bedi', { forDate: D(50), partySize: 500, followUpOn: D(1) }], ['google', 'restaurant', 'booked', 'Neeraj Jha', { forDate: D(0), partySize: 6 }], ['call_in', 'room', 'too_expensive', 'Seema Pillai', { competitorNote: 'Another hotel gave a lower price' }], ['call_in', 'complaint', 'complaint', 'Room 204 guest', { note: 'Hot water was slow in the morning' }]].entries()) await post('frontdesk', '/v1/enquiries', { channel: e[0], purpose: e[1], outcome: e[2], name: e[3], phone: `900000060${i}`, ...e[4] });

// ── Rooms, guests, repairs ───────────────────────────────────────────────
const R = Object.fromEntries((await call('owner', 'GET', '/v1/rooms')).rooms.map((r) => [r.number, r.id]));
let gn = 10;
const stay = async (n, guest, a, b, inn, more = {}) => {
  const s = (await post('frontdesk', '/v1/rooms/stays', { roomId: R[n], guestName: guest, guestPhone: `90000004${gn++}`, checkIn: D(a), checkOut: D(b), idType: 'aadhaar', idNumber: '000011112222', address: 'Lucknow', adults: 2, source: 'phone', ...more })).id;
  if (inn && s) await post('frontdesk', `/v1/rooms/stays/${s}/in`);
  return s;
};
await post('owner', '/v1/hotel/accounts', { kind: 'corporate', name: 'Bright Labs', contact: 'Travel desk', phone: '9000000701', discountPct: 12, creditLimitPaise: 10000000 });
const meera = await stay('101', 'Meera Iyer', 0, 2, 1, { mealPlan: 'CP' });
const rohan = await stay('102', 'Rohan Das', 0, 1, 1);
await stay('104', 'Alka Bhatt', 0, 3, 1, { mealPlan: 'MAP' });
await stay('201', 'Rohit Sharma', 0, 2, 1, { source: 'banquet' });
await stay('205', 'Kavita Joshi', 0, 1, 1, { source: 'banquet' });
await stay('206', 'Emily Clark', 0, 2, 1, { nationality: 'British', idType: 'passport', idNumber: 'X0000000', source: 'ota' });
await stay('103', 'Nikhil Jain', 0, 2, 0); await stay('207', 'Tara Bose', 0, 1, 0); await stay('105', 'Sameer Roy', 1, 3, 0); await stay('202', 'Anand Rao', 2, 5, 0, { source: 'corporate' }); await stay('108', 'Leela Thomas', 3, 4, 0);
await post('frontdesk', `/v1/hotel/stays/${meera}/charges`, { kind: 'laundry', description: 'Laundry', amountPaise: 45000, gstPercent: 18 });
await post('frontdesk', `/v1/hotel/stays/${meera}/payments`, { amountPaise: 300000, method: 'upi' });
await post('frontdesk', `/v1/hotel/stays/${rohan}/payments`, { amountPaise: 200000, method: 'cash' });
for (const [n, status] of [['106', 'dirty'], ['203', 'dirty'], ['107', 'cleaning'], ['204', 'inspected']]) await call('housekeeping', 'PATCH', `/v1/hotel/rooms/${R[n]}/hk`, { status });
await post('frontdesk', '/v1/hotel/tickets', { kind: 'maintenance', title: 'AC not cooling', roomId: R['208'], priority: 'urgent', assignedStaffId: st.maintenance, blockRoom: true });
await post('housekeeping', '/v1/hotel/tickets', { kind: 'maintenance', title: 'Tap leaking', roomId: R['204'] });
await post('waiter', '/v1/hotel/tickets', { kind: 'maintenance', title: 'Kitchen exhaust is loud', location: 'Main kitchen', priority: 'low' });
await post('housekeeping', '/v1/hotel/tickets', { kind: 'lost_found', title: 'Black umbrella', roomId: R['106'] });
await post('frontdesk', '/v1/hotel/tickets', { kind: 'complaint', title: 'Hot water was slow', roomId: R['204'] });
for (const g of [['delivery', 'Sharma Dairy van', 'Milk and paneer'], ['visitor', 'Prakash Jain', 'Meeting the sales team'], ['contractor', 'Lift service', 'Monthly check']]) await post('staff', '/v1/hotel/gate', { kind: g[0], name: g[1], purpose: g[2] });

// ── Restaurant today ─────────────────────────────────────────────────────
const order = async (where, lines, kot = true, note = '') => {
  const o = (await post('waiter', '/v1/cafe/orders', where)).id;
  await post('waiter', `/v1/cafe/orders/${o}/lines`, { lines: Object.entries(lines).map(([k, qty]) => ({ menuItemId: M[k], qty, note })) });
  if (kot) await post('waiter', `/v1/cafe/orders/${o}/kot`);
  return o;
};
for (const [t, l, method] of [['T5', { 'Paneer Butter Masala': 2, 'Butter Naan': 6, 'Sweet Lassi': 3 }, 'upi'], ['T6', { 'Chicken Biryani': 3, 'Gulab Jamun': 3 }, 'cash'], ['C3', { 'Cold Coffee': 2, 'Veg Sandwich': 2 }, 'card'], ['T5', { 'Dal Makhani': 1, 'Jeera Rice': 2, 'Tandoori Roti': 4 }, 'cash'], ['C4', { 'Masala Chai': 4, 'French Fries': 2 }, 'upi']]) { const o = await order({ tableId: T[t] }, l); await post('captain', `/v1/cafe/orders/${o}/pay`, { method }); }
const rs = await order({ outletId: OUT['Room service'], stayId: meera, guestName: 'Meera Iyer' }, { 'Masala Chai': 2, 'Veg Sandwich': 2 });
await post('captain', `/v1/cafe/orders/${rs}/to-room`, { stayId: meera });
const t1 = await order({ tableId: T.T1 }, { 'Paneer Tikka': 2, 'Veg Biryani': 1, 'Butter Naan': 4, 'Masala Chai': 2 }, true, '');
await order({ tableId: T.T3 }, { 'Dal Makhani': 2, 'Butter Naan': 6, 'Jeera Rice': 2 });
await order({ tableId: T.C1 }, { 'Cold Coffee': 2, 'Chocolate Brownie': 1 });
await order({ guestName: 'Neeraj Jha', outletId: OUT['Shagun Restaurant'] }, { 'Butter Chicken': 1, 'Tandoori Roti': 4 });
const big = await order({ tableId: T.T7 }, { 'Mutton Rogan Josh': 3, 'Chicken Biryani': 3, 'Butter Naan': 8 });
await post('waiter', `/v1/cafe/orders/${big}/discount-request`, { discountPaise: 60000, reason: 'Regular guest, table of eight' });

// ── Staff day: shifts, tasks, leave, advances, money, registers ──────────
for (const [i, id] of Object.values(st).entries()) for (let d = 0; d < 5; d++) if ((i + d) % 7) await post('hr', '/v1/hr/shifts', { staffId: id, date: D(d), startTime: i % 3 === 2 ? '14:00' : '08:00', endTime: i % 3 === 2 ? '22:00' : '17:00' });
for (const [title, who, b] of [['Set the wedding stage by 5 pm', 'staff', wed], ['Check 40 tables and chairs', 'staff', wed], ['Pick up flowers for Sharma Wedding', 'sales', wed], ['Test the DJ and lights', 'maintenance', wed], ['Clean the lobby glass', 'housekeeping'], ['Call Priya about the site visit', 'sales'], ['Count the cutlery', 'waiter'], ['Order fresh paneer', 'store'], ['Taste the new dal', 'kitchen'], ['Update the salary sheet', 'accounts'], ['Print the week’s shifts', 'hr'], ['Ready the key cards', 'frontdesk'], ['Set the table for eight', 'captain'], ['Meet the lift service team', 'manager']]) await post('manager', '/v1/hr/tasks', { title, staffId: st[who], dueDate: D(0), ...(b ? { bookingId: b } : {}) });
await post('waiter', '/v1/team/leave', { fromDate: D(4), toDate: D(5), kind: 'casual', reason: 'Family function' });
await post('hr', '/v1/team/advances', { staffId: st.housekeeping, amountPaise: 300000, deductMonth: D(0).slice(0, 7), note: 'School fees' });
await post('frontdesk', '/v1/team/expenses', { category: 'repairs', amountPaise: 245000, paidTo: 'Plumber', note: 'New tap and pipe', method: 'cash' });
await post('frontdesk', '/v1/team/expenses', { category: 'transport', amountPaise: 45000, paidTo: 'Auto', note: 'Airport pick-up' });
await post('store', '/v1/team/expenses', { category: 'groceries', amountPaise: 62000, paidTo: 'Local market', note: 'Coriander and lemon' });
await post('frontdesk', '/v1/team/handover', { department: 'front_desk', note: 'Room 101 wants a late check-out. Two arrivals still to come: Nikhil Jain and Tara Bose.', cashPaise: 845000 });
await post('captain', '/v1/team/handover', { department: 'service', note: 'Table T7 waiting for the discount. Mutton kebab is sold out.', cashPaise: 312000 });
await post('owner', '/v1/help', { kind: 'help', message: 'How do I add one more hall?' }).catch(() => 0);
{ // someone new is waiting to be let in
  const code = (await call('owner', 'GET', '/v1/org/join-code')).code; const keep = org; org = '';
  await post('newperson', '/v1/me/consent', consent); await post('newperson', '/v1/orgs/join-request', { code, role: 'waiter', note: 'Joined today' }); org = keep;
}

// ── The weeks before today (written straight into the private database) ───
const id = (p, n) => `${p}_demo${String(n).padStart(5, '0')}`;
let n = 0;
for (let d = -24; d < 0; d++) for (let k = 0; k < 5 + (new Date(at(d, '12:00')).getUTCDay() % 6 === 0 ? 2 : 0); k++) {
  const o = id('or', ++n), cafe = rnd() < 0.35, h = 9 + Math.floor(rnd() * 12), when = at(d, `${String(h).padStart(2, '0')}:${10 + Math.floor(rnd() * 45)}`);
  q("INSERT INTO orders (id, org_id, table_id, status, gst_percent, pay_method, opened_by, opened_at, closed_at, outlet_id) VALUES (?, ?, ?, 'paid', 5, ?, 'demo-waiter', ?, ?, ?)", o, HOTEL, T[cafe ? pick(['C1', 'C2', 'C3']) : pick(['T1', 'T2', 'T4', 'T6', 'T8'])], pick(['upi', 'upi', 'cash', 'card']), when, new Date(Date.parse(when) + 45 * 6e4).toISOString(), OUT[cafe ? 'Garden Cafe' : 'Shagun Restaurant']);
  const names = cafe ? ['Cold Coffee', 'Veg Sandwich', 'Paneer Burger', 'Chocolate Brownie'] : ['Paneer Butter Masala', 'Butter Chicken', 'Chicken Biryani', 'Dal Makhani', 'Paneer Tikka'];
  for (const dish of new Set([pick(names), pick(names), cafe ? 'Masala Chai' : 'Butter Naan'])) q("INSERT INTO order_lines (id, order_id, menu_item_id, qty, price_paise, note, kot, created_at) VALUES (?, ?, ?, ?, ?, '', 'served', ?)", id('ol', ++n), o, M[dish], dish === 'Butter Naan' ? 6 : 2 + Math.floor(rnd() * 2), PRICE[M[dish]], when);
}
// Guests who stayed and left
const past = ['Asha Pillai', 'Mohit Garg', 'Divya Menon', 'Sanjay Gill', 'Rekha Nanda', 'Paul Dsouza', 'Zoya Sheikh', 'Harpreet Kaur', 'Amit Trivedi', 'Smita Kulkarni', 'Yash Vora', 'Bhavna Shetty', 'Gaurav Dubey', 'Ira Sen', 'Manav Lal', 'Kriti Sood', 'Omar Faruqi', 'Jaya Prasad', 'Ravi Teja', 'Uma Bharat', 'Dinesh More', 'Pallavi Naik', 'Kunal Behl', 'Alisha Roy'];
const free = new Map();
past.forEach((g, i) => {
  const from = -23 + i * 0.9 | 0, nights = 1 + (i % 3), to = Math.min(from + nights, 0), room = ['101', '102', '103', '104', '105', '201', '202', '205', '206'][i % 9];
  if ((free.get(room) ?? -99) > from || to <= from) return;
  free.set(room, to);
  const suite = Number(room) > 204, rate = suite ? 800000 : 350000, gst = suite ? 18 : 5, s = id('sy', ++n), sum = rate * (to - from), total = Math.round(sum * (1 + gst / 100));
  q("INSERT INTO stays (id, org_id, room_id, guest_name, guest_phone, check_in, check_out, rate_paise, gst_percent, status, created_by, created_at, adults, source, id_type, id_number, address, checked_in_at, checked_out_at, invoice_no) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'out', 'demo-frontdesk', ?, 2, ?, 'aadhaar', '000011112222', 'India', ?, ?, ?)", s, HOTEL, R[room], g, `90000008${10 + i}`, D(from), D(to), rate, gst, at(from - 3, '11:00'), pick(['phone', 'walk_in', 'ota', 'website', 'corporate']), at(from, '13:10'), to === 0 ? ago(200) : at(to, '10:30'), `DEMO-${String(i + 1).padStart(4, '0')}`);
  for (let x = from; x < to; x++) q('INSERT OR IGNORE INTO room_nights (room_id, night, org_id, stay_id) VALUES (?, ?, ?, ?)', R[room], D(x), HOTEL, s);
  q("INSERT INTO folio_payments (id, org_id, stay_id, amount_paise, method, created_by, created_at) VALUES (?, ?, ?, ?, ?, 'demo-frontdesk', ?)", id('fp', ++n), HOTEL, s, total, pick(['upi', 'card', 'cash']), to === 0 ? ago(200) : at(to, '10:25'));
});
q('UPDATE orgs SET invoice_seq = ? WHERE id = ?', past.length, HOTEL);
// Events already done, with their money
for (const [i, [title, ev, guests, came, space, d, plate]] of [['Bansal Wedding', 'wedding', 600, 548, 'Rose Lawn', -4, 1400], ['Iyer Reception', 'reception', 350, 322, 'Grand Hall', -7, 1250], ['Trade Meet', 'corporate', 160, 151, 'Grand Hall', -10, 950], ['Chopra Engagement', 'engagement', 200, 188, 'Terrace', -13, 1050], ['Reddy Wedding', 'wedding', 700, 655, 'Rose Lawn', -18, 1500], ['Das Birthday', 'birthday', 90, 84, 'Terrace', -21, 900]].entries()) {
  const b = id('bk', ++n), total = Math.round((guests * plate * 100 + 5000000) * 1.18);
  q("INSERT INTO bookings (id, org_id, space_id, date, slot, status, title, client_name, client_phone, event_type, guests, actual_guests, plate_paise, rent_paise, package_id, addons_json, gst_percent, start_time, end_time, created_by, created_at) VALUES (?, ?, ?, ?, 'evening', 'completed', ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 18, '19:00', '23:30', 'demo-sales', ?)", b, HOTEL, S[space], D(d), title, `${title.split(' ')[0]} family`, `900000091${i}`, ev, guests, came, plate * 100, pk['Royal Veg'], JSON.stringify([{ label: 'Decoration', amountPaise: 5000000 }]), at(d - 30, '12:00'));
  q("INSERT INTO booking_slots (space_id, date, part, org_id, booking_id) VALUES (?, ?, 'evening', ?, ?)", S[space], D(d), HOTEL, b);
  for (const [k, share] of [[-8, 0.5], [0, 0.5]]) q("INSERT INTO payments (id, org_id, booking_id, amount_paise, method, paid_on, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, 'demo-sales', ?)", id('pay', ++n), HOTEL, b, Math.round(total * share), k ? 'bank' : 'upi', D(d + k), at(d + k, '18:00'));
}
// Five earlier months in short, so the monthly reports have a story: a few events and one busy cafe evening a week
for (let mth = 1; mth <= 5; mth++) for (let w = 0; w < 4; w++) {
  const d = -28 - (mth - 1) * 30 - w * 7, guests = 150 + Math.floor(rnd() * 350), plate = pick([900, 1100, 1250]), b = id('bk', ++n);
  q("INSERT INTO bookings (id, org_id, space_id, date, slot, status, title, client_name, client_phone, event_type, guests, actual_guests, plate_paise, rent_paise, package_id, addons_json, gst_percent, start_time, end_time, created_by, created_at) VALUES (?, ?, ?, ?, 'evening', 'completed', ?, ?, '9000000700', ?, ?, ?, ?, 0, ?, '[]', 18, '19:00', '23:00', 'demo-sales', ?)", b, HOTEL, S['Grand Hall'], D(d), pick(['Wedding', 'Reception', 'Engagement', 'Birthday']) + ' party', 'Past customer', pick(['wedding', 'reception', 'engagement', 'birthday']), guests, guests - 12, plate * 100, pk['Royal Veg'], at(d - 25, '12:00'));
  q("INSERT INTO booking_slots (space_id, date, part, org_id, booking_id) VALUES (?, ?, 'evening', ?, ?)", S['Grand Hall'], D(d), HOTEL, b);
  q("INSERT INTO payments (id, org_id, booking_id, amount_paise, method, paid_on, created_by, created_at) VALUES (?, ?, ?, ?, 'bank', ?, 'demo-sales', ?)", id('pay', ++n), HOTEL, b, Math.round(guests * plate * 118), D(d), at(d, '18:00'));
  for (let k = 0; k < 6; k++) {
    const o = id('or', ++n), when = at(d + k, '20:15');
    q("INSERT INTO orders (id, org_id, table_id, status, gst_percent, pay_method, opened_by, opened_at, closed_at, outlet_id) VALUES (?, ?, ?, 'paid', 5, ?, 'demo-waiter', ?, ?, ?)", o, HOTEL, T.T7, pick(['upi', 'cash', 'card']), when, new Date(Date.parse(when) + 45 * 6e4).toISOString(), OUT['Shagun Restaurant']);
    for (const dish of ['Chicken Biryani', 'Paneer Tikka', 'Butter Naan']) q("INSERT INTO order_lines (id, order_id, menu_item_id, qty, price_paise, note, kot, created_at) VALUES (?, ?, ?, ?, ?, '', 'served', ?)", id('ol', ++n), o, M[dish], 6 + Math.floor(rnd() * 8), PRICE[M[dish]], when);
  }
}
for (let k = 0; k < 45; k++) {
  const from = -30 - k * 3, nights = 2 + (k % 2), suite = k % 3 === 0, room = suite ? '205' : pick(['101', '102', '103', '201']), rate = suite ? 800000 : 350000, gst = suite ? 18 : 5, s = id('sy', ++n);
  q("INSERT INTO stays (id, org_id, room_id, guest_name, guest_phone, check_in, check_out, rate_paise, gst_percent, status, created_by, created_at, adults, source, id_type, id_number, checked_in_at, checked_out_at, invoice_no) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'out', 'demo-frontdesk', ?, 2, ?, 'aadhaar', '000011112222', ?, ?, ?)", s, HOTEL, R[room], pick(past), `90000007${10 + k}`, D(from - nights), D(from), rate, gst, at(from - nights - 4, '11:00'), pick(['phone', 'walk_in', 'ota', 'website']), at(from - nights, '13:10'), at(from, '10:30'), `DEMO-P${k + 1}`);
  for (let x = from - nights; x < from; x++) q('INSERT OR IGNORE INTO room_nights (room_id, night, org_id, stay_id) VALUES (?, ?, ?, ?)', R[room], D(x), HOTEL, s);
  q("INSERT INTO folio_payments (id, org_id, stay_id, amount_paise, method, created_by, created_at) VALUES (?, ?, ?, ?, ?, 'demo-frontdesk', ?)", id('fp', ++n), HOTEL, s, Math.round(rate * nights * (1 + gst / 100)), pick(['upi', 'card', 'cash']), at(from, '10:25'));
}
// The advances of coming events were paid over the last two weeks, not all today
all("SELECT p.id, p.booking_id FROM payments p JOIN bookings b ON b.id = p.booking_id WHERE p.org_id = ? AND b.status = 'confirmed' AND b.date > ?", HOTEL, D(0)).forEach((p, i) => q('UPDATE payments SET paid_on = ?, created_at = ? WHERE id = ?', D(-1 - ((i * 3) % 14)), at(-1 - ((i * 3) % 14), '16:00'), p.id));
all('SELECT id FROM leads WHERE org_id = ? ORDER BY created_at', HOTEL).forEach((l, i) => i > 2 && q('UPDATE leads SET created_at = ? WHERE id = ?', at(-i * 2, '12:20'), l.id));
// Attendance: a month of it, a few late, a few on leave
for (const [i, sid] of Object.values(st).entries()) {
  for (let d = -27; d < 0; d++) {
    if ((d + 28 + i) % 7 === 0) continue;
    const r = rnd(), status = r < 0.03 ? 'absent' : r < 0.07 ? 'leave' : r < 0.1 ? 'half_day' : 'present', late = i % 3 === 2 ? 14 : 8, min = String(rnd() < 0.12 ? 35 : Math.floor(rnd() * 9)).padStart(2, '0');
    const inn = at(d, `${String(late).padStart(2, '0')}:${min}`), hours = status === 'half_day' ? 4 : 8.6;
    q('INSERT OR REPLACE INTO attendance (org_id, staff_id, date, check_in_at, check_out_at, method, status) VALUES (?, ?, ?, ?, ?, ?, ?)', HOTEL, sid, D(d), inn, status === 'absent' || status === 'leave' ? inn : new Date(Date.parse(inn) + hours * 36e5).toISOString(), 'kiosk', status);
  }
  if (i !== 13) q('INSERT OR REPLACE INTO attendance (org_id, staff_id, date, check_in_at, method, status) VALUES (?, ?, ?, ?, ?, ?)', HOTEL, sid, D(0), ago(170 - i * 4), 'kiosk', i === 14 ? 'leave' : 'present');
}
// Kitchen use of the last three weeks, bought back in so the shelf stays full
for (const [item, use] of [['Paneer', 5], ['Basmati rice', 9], ['Tomato', 8], ['Onion', 7], ['Milk', 14], ['Chicken', 9], ['Refined oil', 4], ['Wheat flour', 6], ['Butter', 1]]) for (let d = -21; d < 0; d += 3) {
  const used = Math.round(use * 3 * (0.8 + rnd() * 0.4)), c = all('SELECT cost_paise AS c FROM items WHERE id = ?', I[item])[0].c;
  for (const [type, qty, t] of [['purchase', used, '07:30'], ['issue', -used, '10:00']]) q("INSERT INTO stock_moves (id, org_id, item_id, type, qty, unit_cost_paise, note, by_uid, created_at) VALUES (?, ?, ?, ?, ?, ?, '', 'demo-store', ?)", id('mv', ++n), HOTEL, I[item], type, qty, c, at(d, t));
}
for (const [d, cat, amt, to] of [[-1, 'groceries', 1850, 'Local market'], [-2, 'cleaning', 900, 'Dry cleaner'], [-4, 'transport', 1200, 'Taxi'], [-6, 'repairs', 3400, 'Electric shop'], [-9, 'stationery', 650, 'Print shop'], [-12, 'staff_welfare', 2200, 'Staff tea and snacks'], [-15, 'utilities', 8600, 'Gas refill']]) q("INSERT INTO expenses (id, org_id, category, amount_paise, paid_to, method, status, spent_on, by_uid, created_at) VALUES (?, ?, ?, ?, ?, 'cash', 'approved', ?, 'demo-manager', ?)", id('ex', ++n), HOTEL, cat, amt * 100, to, D(d), at(d, '15:00'));
for (const [i, [d, rating, comment, about]] of [[-1, 5, 'Lovely room and very kind staff', 'stay'], [-1, 5, 'Best dal makhani in town', 'restaurant'], [-2, 4, 'Good food, a little slow', 'restaurant'], [-3, 5, 'The wedding was perfect. Thank you!', 'event'], [-5, 2, 'AC was noisy at night', 'stay'], [-6, 5, 'Great coffee', 'cafe'], [-9, 4, 'Clean and quiet', 'stay']].entries()) q('INSERT INTO feedback (id, org_id, rating, comment, phone, about, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', id('fb', ++n), HOTEL, rating, comment, i === 4 ? '9000000850' : null, about, at(d, '19:30'));
q("UPDATE staff SET joined_on = ? WHERE joined_on IS NULL AND org_id = ?", D(-200), HOTEL);
for (let d = -6; d < 0; d++) {
  const s = (await call('accounts', 'GET', `/v1/hotel/day-close?date=${D(d)}`)).summary;
  await post('accounts', `/v1/hotel/day-close?date=${D(d)}`, { cashCountedPaise: Math.max(0, s.cashExpectedPaise - (d === -3 ? 20000 : 0)), note: d === -3 ? 'Rs 200 short, checking the bills' : '', markNoShows: false });
}
for (let d = -6; d < 0; d++) q("UPDATE day_closes SET closed_at = ? WHERE org_id = ? AND date = ?", at(d, '23:40'), HOTEL, D(d));

// ── A small Airbnb business ──────────────────────────────────────────────
org = '';
await post('nina', '/v1/me/consent', consent);
org = (await post('nina', '/v1/orgs', { name: 'Lake Homes', venueType: 'airbnb', city: 'Udaipur', phone: '9000000002', gstPercent: 18, spaces: [] })).id;
const HOMES = org;
const home = async (b) => (await post('nina', '/v1/homes', b)).id;
const villa = await home({ name: 'Lake Villa', address: '2 Demo Lake Road', wifiName: 'LakeVilla', wifiPass: 'demo-wifi', entryNote: 'Key box is next to the door', rules: 'No loud music after 10 pm', units: [{ name: 'Whole home', sleeps: 6, ratePaise: 800000 }] });
const flat = await home({ name: 'City Flat', address: '3 Demo Street', wifiName: 'CityFlat', wifiPass: 'demo-wifi', units: [{ name: 'Room 1', sleeps: 2, ratePaise: 250000 }, { name: 'Room 2', sleeps: 3, ratePaise: 300000 }] });
const hill = await home({ name: 'Hill Cottage', address: '4 Demo Hill', units: [{ name: 'Whole home', sleeps: 4, ratePaise: 450000 }] });
{
  const { code } = await post('nina', '/v1/org/invites', { role: 'caretaker' }); org = '';
  await post('ravi', '/v1/me/consent', consent); await post('ravi', '/v1/orgs/join', { code }); org = HOMES;
  for (const h of [villa, flat]) await call('nina', 'PUT', `/v1/homes/${h}/caretakers`, { uids: ['demo-ravi'] });
}
const units = (await call('nina', 'GET', '/v1/homes')).homes.flatMap((h) => h.units.map((u) => ({ ...u, home: h.name })));
const U = { V: units.find((u) => u.home === 'Lake Villa').roomId, R1: units.find((u) => u.name === 'Room 1').roomId, R2: units.find((u) => u.name === 'Room 2').roomId, H: units.find((u) => u.home === 'Hill Cottage').roomId };
for (const x of [['Masala Chai', 40], ['Breakfast plate', 250], ['Veg thali', 300]]) await post('nina', '/v1/cafe/menu', { name: x[0], category: 'food', pricePaise: x[1] * 100 });
const hs = async (roomId, g, a, b, guests, site, inn) => {
  const s = (await post('nina', '/v1/homes/stays', { roomId, guestName: g, guestPhone: `90000005${gn++}`, checkIn: D(a), checkOut: D(b), guests, site, paidOnSite: site === 'airbnb' })).id;
  if (inn && s) { await post('ravi', `/v1/homes/stays/${s}/id`, { idType: 'passport', idNumber: 'X0000000' }).catch(() => 0); await post('nina', `/v1/homes/stays/${s}/in`); }
  return s;
};
await hs(U.V, 'Maria Lopez', 0, 3, 4, 'airbnb', 1); await hs(U.R1, 'Dev Mehra', 0, 2, 2, 'direct', 1); await hs(U.R2, 'Sara Khan', 0, 3, 2, 'booking', 0); await hs(U.H, 'John Smith', 2, 6, 3, 'airbnb', 0); await hs(U.V, 'Emma Wilson', 5, 9, 5, 'airbnb', 0); await hs(U.R1, 'Leo Martin', 4, 7, 2, 'booking', 0);
q("UPDATE rooms SET hk_status = 'dirty' WHERE id = ?", U.R2);
for (const [i, [roomId, h, g, a, b, rate, site]] of [[U.V, villa, 'Chris Evansdale', -9, -5, 800000, 'airbnb'], [U.R1, flat, 'Neha Bhatia', -7, -4, 250000, 'direct'], [U.R2, flat, 'Tom Baker', -6, -1, 300000, 'booking'], [U.H, hill, 'Anu Mathew', -12, -8, 450000, 'airbnb'], [U.V, villa, 'Hana Mori', -18, -14, 800000, 'airbnb']].entries()) {
  const s = id('sy', ++n);
  q("INSERT INTO stays (id, org_id, room_id, guest_name, guest_phone, check_in, check_out, rate_paise, gst_percent, status, created_by, created_at, adults, source, checked_in_at, checked_out_at, invoice_no) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'out', 'demo-nina', ?, 2, 'ota', ?, ?, ?)", s, HOMES, roomId, g, `900000095${i}`, D(a), D(b), rate, at(a - 5, '12:00'), at(a, '14:00'), at(b, '10:30'), `HOME-${i + 1}`);
  for (let x = a; x < b; x++) q('INSERT OR IGNORE INTO room_nights (room_id, night, org_id, stay_id) VALUES (?, ?, ?, ?)', roomId, D(x), HOMES, s);
  q('INSERT INTO home_stays (stay_id, org_id, room_id, site) VALUES (?, ?, ?, ?)', s, HOMES, roomId, site);
  q("INSERT INTO folio_payments (id, org_id, stay_id, amount_paise, method, created_by, created_at) VALUES (?, ?, ?, ?, 'bank', 'demo-nina', ?)", id('fp', ++n), HOMES, s, rate * (b - a), at(b, '10:20'));
  q("INSERT INTO home_cleanings (id, org_id, home_id, room_id, stay_id, condition, note, to_buy, left_behind, started_at, done_at, by_uid) VALUES (?, ?, ?, ?, ?, 'good', '', ?, ?, ?, ?, 'demo-ravi')", id('hc', ++n), HOMES, h, roomId, s, i === 1 ? 'Dish soap, bin bags' : '', i === 2 ? 'Phone charger' : '', at(b, '11:15'), at(b, '12:40'));
}
await post('ravi', `/v1/homes/units/${U.R1}/repairs`, { title: 'Bathroom light flickers' });
for (const [h, kind, amt, note, d] of [[villa, 'supplies', 850, 'Soap and gas', 0], [villa, 'site_fee', 9600, 'Airbnb fee', -2], [flat, 'supplies', 420, 'Tea and sugar', -3], [hill, 'site_fee', 5400, 'Airbnb fee', -8], [flat, 'site_fee', 2250, 'Booking site fee', -1]]) await post('nina', '/v1/homes/costs', { homeId: h, kind, amountPaise: amt * 100, note, spentOn: D(d) });
await post('nina', '/v1/leads', { name: 'Oliver Grant', phone: '9000000960', source: 'airbnb', eventType: 'stay', eventDate: D(14), guests: 4, notes: 'Asks for four nights at the villa' });

for (const [u, name] of Object.entries({ owner: 'Aarav', manager: 'Kiran', sales: 'Isha', frontdesk: 'Geeta', captain: 'Sunil', waiter: 'Imran', kitchen: 'Raju', store: 'Mohan', housekeeping: 'Kamla', maintenance: 'Vikas', hr: 'Pooja', accounts: 'Nitin', staff: 'Deepak', nina: 'Naina', ravi: 'Ravi', newperson: 'Arun' })) q('UPDATE users SET name = ? WHERE uid = ?', name, `demo-${u}`);
q("UPDATE join_requests SET name = 'Arun'");
q("UPDATE enquiries SET assigned_uid = 'demo-sales' WHERE purpose IN ('wedding', 'party', 'room')");

// ── Save the picture ─────────────────────────────────────────────────────
const now = new Date();
// The first property's birthday is the moment of this picture: the demo server moves every date by the time since then.
q('UPDATE orgs SET created_at = ? WHERE id = ?', now.toISOString(), HOTEL);
const SKIP = ['d1_migrations', 'invites', 'app_opens', 'export_tokens'];
const tables = [];
for (const { name } of all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf%' ESCAPE '\\' ORDER BY rowid")) {
  if (SKIP.includes(name)) continue;
  const rows = all(`SELECT * FROM ${name}`);
  if (rows.length) tables.push({ name, cols: Object.keys(rows[0]), rows: rows.map((r) => Object.values(r)) });
}
mkdirSync('apps/api/demo', { recursive: true });
writeFileSync('apps/api/demo/snapshot.json', JSON.stringify({ at: now.toISOString(), hotel: HOTEL, homes: HOMES, tables }));
console.log(bad, 'problems |', tables.map((t) => `${t.name}:${t.rows.length}`).join(' '), '| rows', tables.reduce((s, t) => s + t.rows.length, 0));
console.log(JSON.stringify({ hotel: HOTEL, homes: HOMES, wed, meera, t1, villa }));
