import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';
import {
  HomeBase, HomeCalendarInput, HomeCleanInput, HomeCostInput, HomeFoodInput, HomeGuestIdInput, HomeInput, HomeRepairInput, HomeStayDetails, HomeStayInput, HomeUnitInput, HOME_CHECKLIST, HOME_SITE_LABEL,
  addDays, calendarUrlOk, daysBetween, homeState, monthRange, readCalendar, todayIST, writeCalendar, type HomeSite,
} from '@atithi/shared';
import type { AppEnv } from '../env';
import { IN_LIST, all, audit, first, jsonArr, list, newId, nowIso, randomToken, setClause } from '../lib/db';
import { ApiError, notFound, parse, parsePatch, warnUnless } from '../lib/errors';
import { folio } from '../lib/folio';
import { bookHome, clashFor, moveStay, myHomes, settleOnSite } from '../lib/homes';
import { has, requireOrg, requirePerm } from '../middleware/auth';
import { takePayment } from './hotel';
import { stayAction } from './rooms';

/** Airbnb / homestay: the owner's homes, the caretakers who look after them, and every guest in between. */
export const homes = new Hono<AppEnv>();
homes.use('*', requireOrg);
homes.use('*', createMiddleware<AppEnv>(async (c, next) => {
  const o = await first<{ venue_type: string }>(c.env.DB, 'SELECT venue_type FROM orgs WHERE id = ?', c.get('orgId'));
  if (o?.venue_type !== 'airbnb') throw new ApiError(403, 'not_homes', 'This is only for Airbnb properties.');
  await next();
}));
const boss = requirePerm('org.manage');
type Ctx = Context<AppEnv>;
const isBoss = (c: Ctx) => has(c, 'org.manage');
const mine = (c: Ctx) => myHomes(c.env.DB, c.get('orgId'), c.get('caller').uid, isBoss(c));
const log = (c: Ctx, action: string, entity: string, entityId: string, summary: string) => audit(c.env.DB, { orgId: c.get('orgId'), uid: c.get('caller').uid, action, entity, entityId, summary });
const dayOr = (v: string | undefined, d: string) => {
  if (v === undefined) return d;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw new ApiError(400, 'invalid', 'Dates must be YYYY-MM-DD.');
  return v;
};

interface UnitRow { room_id: string; home_id: string; unit: string; sleeps: number; number: string; rate_paise: number; hk_status: string; hk_note: string; hk_updated_at: string | null; calendar_token: string }
const UNITS = 'SELECT u.room_id, u.home_id, u.name AS unit, u.sleeps, u.calendar_token, r.number, r.rate_paise, r.hk_status, r.hk_note, r.hk_updated_at FROM home_units u JOIN rooms r ON r.id = u.room_id JOIN homes h ON h.id = u.home_id WHERE u.org_id = ? AND r.active = 1 AND h.active = 1';

/** The unit, if this person may work on it. A home that is not theirs looks the same as one that does not exist. */
async function unitFor(c: Ctx, roomId: string): Promise<UnitRow> {
  const u = await first<UnitRow>(c.env.DB, `${UNITS} AND u.room_id = ?`, c.get('orgId'), roomId);
  const my = u ? await mine(c) : null;
  if (!u || (my && !my.has(u.home_id))) throw notFound('Home');
  return u;
}
async function stayFor(c: Ctx, id: string) {
  const s = await first<{ id: string; room_id: string; home_id: string; status: string; site: string | null; guest_name: string; check_in: string; check_out: string }>(c.env.DB,
    'SELECT s.id, s.room_id, s.status, s.guest_name, s.check_in, s.check_out, u.home_id, x.site FROM stays s JOIN home_units u ON u.room_id = s.room_id LEFT JOIN home_stays x ON x.stay_id = s.id WHERE s.id = ? AND s.org_id = ?', id, c.get('orgId'));
  const my = s ? await mine(c) : null;
  if (!s || (my && !my.has(s.home_id))) throw notFound('Booking');
  return s;
}
const nameOf = (home: string, unit: string, only: boolean) => (only ? home : `${home} · ${unit}`);

interface StayRow { id: string; room_id: string; guest_name: string; guest_phone: string | null; check_in: string; check_out: string; status: string; adults: number; site: string | null; external_id: string | null; rate_paise: number }
const guestOut = (s: StayRow, money: boolean) => ({
  id: s.id, roomId: s.room_id, guestName: s.guest_name, guestPhone: s.guest_phone ?? '', checkIn: s.check_in, checkOut: s.check_out, nights: daysBetween(s.check_in, s.check_out), status: s.status, guests: s.adults,
  site: s.site ?? 'direct', ...(money ? { totalPaise: s.rate_paise * daysBetween(s.check_in, s.check_out), needsDetails: !!s.external_id && s.rate_paise === 0 } : {}),
});
const STAYS = 'SELECT s.id, s.room_id, s.guest_name, s.guest_phone, s.check_in, s.check_out, s.status, s.adults, s.rate_paise, x.site, x.external_id FROM stays s LEFT JOIN home_stays x ON x.stay_id = s.id WHERE s.org_id = ?';

/** Today: every home, what it is doing, who is in it and who comes next. */
homes.get('/', async (c) => {
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const today = todayIST();
  const my = await mine(c);
  const b = isBoss(c);
  const [hs, units, stays, care, buy, tickets, cals] = await Promise.all([
    all<{ id: string; name: string; address: string }>(db, 'SELECT id, name, address FROM homes WHERE org_id = ? AND active = 1 ORDER BY name', orgId),
    all<UnitRow>(db, `${UNITS} ORDER BY r.number`, orgId),
    all<StayRow>(db, `${STAYS} AND (s.status = 'in' OR (s.status = 'reserved' AND s.check_out > ?)) ORDER BY s.check_in`, orgId, today),
    all<{ home_id: string; name: string }>(db, 'SELECT k.home_id, COALESCE(u.name, u.email) AS name FROM home_caretakers k JOIN members m ON m.org_id = k.org_id AND m.uid = k.uid JOIN users u ON u.uid = k.uid WHERE k.org_id = ?', orgId),
    all<{ id: string; home_id: string; to_buy: string; done_at: string; name: string | null }>(db, "SELECT k.id, k.home_id, k.to_buy, k.done_at, u.name FROM home_cleanings k LEFT JOIN users u ON u.uid = k.by_uid WHERE k.org_id = ? AND k.to_buy != '' AND k.bought_at IS NULL ORDER BY k.done_at DESC LIMIT 30", orgId),
    all<{ id: string; title: string; room_id: string; priority: string }>(db, "SELECT t.id, t.title, t.room_id, t.priority FROM tickets t JOIN home_units u ON u.room_id = t.room_id WHERE t.org_id = ? AND t.status IN ('open', 'in_progress') ORDER BY t.created_at DESC LIMIT 100", orgId),
    b ? all<{ synced_at: string | null; problem: string; room_id: string; site: string }>(db, 'SELECT room_id, site, synced_at, problem FROM home_calendars WHERE org_id = ?', orgId) : [],
  ]);
  const seen = hs.filter((h) => !my || my.has(h.id));
  const old = new Date(Date.now() - 3_600_000).toISOString();
  const out = seen.map((h) => ({
    id: h.id, name: h.name, address: h.address, caretakers: care.filter((k) => k.home_id === h.id).map((k) => k.name),
    units: units.filter((u) => u.home_id === h.id).map((u) => {
      const inside = stays.find((s) => s.room_id === u.room_id && s.status === 'in');
      const next = stays.find((s) => s.room_id === u.room_id && s.status === 'reserved');
      const arrivingToday = !!next && next.check_in <= today;
      return {
        roomId: u.room_id, name: u.unit, sleeps: u.sleeps, ...(b ? { ratePaise: u.rate_paise } : {}),
        state: homeState({ hk: u.hk_status, today, inside: inside ? { checkOut: inside.check_out } : null, arrivingToday }), since: u.hk_updated_at ?? undefined,
        /** Not ready although a guest comes today. */
        hurry: !inside && arrivingToday && u.hk_status !== 'clean' && u.hk_status !== 'inspected',
        late: !!inside && inside.check_out < today, stay: inside ? guestOut(inside, b) : undefined, next: next ? guestOut(next, b) : undefined, repairs: tickets.filter((t) => t.room_id === u.room_id).length,
      };
    }),
  }));
  const shown = out.flatMap((h) => h.units);
  const count = (...s: string[]) => shown.filter((u) => s.includes(u.state)).length;
  return c.json({
    today, boss: b, homes: out,
    counts: { total: shown.length, free: count('ready'), staying: count('staying', 'leaving'), toClean: count('dirty', 'cleaning'), arriving: shown.filter((u) => u.next && u.next.checkIn <= today).length, leaving: count('leaving'), repair: count('repair') },
    toBuy: buy.filter((k) => !my || my.has(k.home_id)).map((k) => ({ id: k.id, home: hs.find((h) => h.id === k.home_id)?.name ?? '', what: k.to_buy, by: k.name ?? '', at: k.done_at })),
    syncDue: cals.some((k) => !k.synced_at || k.synced_at < old),
    calendarProblems: cals.filter((k) => k.problem).map((k) => ({ roomId: k.room_id, home: units.find((u) => u.room_id === k.room_id)?.number ?? '', site: k.site, problem: k.problem })),
  });
});

/** Free and taken nights for every home: what is vacant, and when. */
homes.get('/vacancy', async (c) => {
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const from = dayOr(c.req.query('from'), todayIST());
  const days = Math.min(62, Math.max(1, Number(c.req.query('days') ?? 14) || 14));
  const to = addDays(from, days);
  const my = await mine(c);
  const [units, taken, only] = await Promise.all([
    all<UnitRow & { home: string }>(db, UNITS.replace('SELECT ', 'SELECT h.name AS home, ') + ' ORDER BY r.number', orgId),
    all<{ room_id: string; night: string; stay_id: string; guest_name: string; status: string }>(db, 'SELECT n.room_id, n.night, n.stay_id, s.guest_name, s.status FROM room_nights n JOIN stays s ON s.id = n.stay_id WHERE n.org_id = ? AND n.night >= ? AND n.night < ?', orgId, from, to),
    all<{ home_id: string; n: number }>(db, 'SELECT home_id, COUNT(*) AS n FROM home_units u JOIN rooms r ON r.id = u.room_id WHERE u.org_id = ? AND r.active = 1 GROUP BY home_id', orgId),
  ]);
  const dates = Array.from({ length: days }, (_, i) => addDays(from, i));
  const rows = units.filter((u) => !my || my.has(u.home_id)).map((u) => {
    const nights = taken.filter((t) => t.room_id === u.room_id);
    return {
      roomId: u.room_id, homeId: u.home_id, name: nameOf(u.home, u.unit, only.find((o) => o.home_id === u.home_id)?.n === 1), sleeps: u.sleeps, closed: u.hk_status === 'out_of_order',
      ...(isBoss(c) ? { ratePaise: u.rate_paise } : {}), taken: nights.map((n) => ({ night: n.night, stayId: n.stay_id, guestName: n.guest_name, status: n.status })), freeNights: days - nights.length,
    };
  });
  return c.json({ from, dates, units: rows, free: dates.map((d) => ({ date: d, homes: rows.filter((r) => !(r.closed && d === todayIST()) && !r.taken.some((t) => t.night === d)).length })) });
});

/** People the owner can put in charge of a home. */
homes.get('/people', boss, async (c) => {
  const rows = await all<{ uid: string; name: string | null; email: string | null; role: string }>(c.env.DB, "SELECT m.uid, u.name, u.email, m.role FROM members m LEFT JOIN users u ON u.uid = m.uid WHERE m.org_id = ? AND m.role != 'owner' ORDER BY u.name", c.get('orgId'));
  return c.json({ people: rows.map((r) => ({ uid: r.uid, name: r.name ?? r.email ?? 'Someone', role: r.role })) });
});

const addUnits = (c: Ctx, homeId: string, home: string, units: z.infer<typeof HomeUnitInput>[], only: boolean) =>
  units.flatMap((u) => {
    const id = newId('rm');
    return [
      c.env.DB.prepare("INSERT INTO rooms (id, org_id, number, type, rate_paise, floor) VALUES (?, ?, ?, 'home', ?, '')").bind(id, c.get('orgId'), nameOf(home, u.name, only), u.ratePaise),
      c.env.DB.prepare('INSERT INTO home_units (room_id, org_id, home_id, name, sleeps, calendar_token) VALUES (?, ?, ?, ?, ?, ?)').bind(id, c.get('orgId'), homeId, u.name, u.sleeps, randomToken(18)),
    ];
  });
const sameName = (e: unknown): never => {
  if (/UNIQUE|constraint/i.test(String(e))) throw new ApiError(409, 'duplicate', 'You already have a home or room with this name.', { fields: { name: 'Already used' } });
  throw e;
};
const homeCols = (b: Partial<z.infer<typeof HomeBase>>) => ({
  name: b.name, address: b.address, wifi_name: b.wifiName, wifi_pass: b.wifiPass, entry_note: b.entryNote, rules: b.rules, check_in_time: b.checkInTime, check_out_time: b.checkOutTime,
  cleaning_fee_paise: b.cleaningFeePaise, checklist_json: b.checklist === undefined ? undefined : JSON.stringify(b.checklist),
});

homes.post('/', boss, async (c) => {
  const b = parse(HomeInput, await c.req.json());
  const id = newId('hm');
  const cols = Object.entries(homeCols(b));
  await c.env.DB.batch([
    c.env.DB.prepare(`INSERT INTO homes (id, org_id, created_at, ${cols.map(([k]) => k).join(', ')}) VALUES (?, ?, ?, ${cols.map(() => '?').join(', ')})`).bind(id, c.get('orgId'), nowIso(), ...cols.map(([, v]) => v)),
    ...addUnits(c, id, b.name, b.units, b.units.length === 1),
    log(c, 'create', 'home', id, `Added the home ${b.name}`),
  ]).catch(sameName);
  return c.json({ id }, 201);
});

/** Bill names follow the home's name and whether it is let whole or by room. */
async function renameUnits(c: Ctx, homeId: string) {
  const db = c.env.DB;
  const h = await first<{ name: string }>(db, 'SELECT name FROM homes WHERE id = ?', homeId);
  const us = await all<{ room_id: string; name: string }>(db, 'SELECT u.room_id, u.name FROM home_units u JOIN rooms r ON r.id = u.room_id WHERE u.home_id = ? AND r.active = 1', homeId);
  if (h && us.length) await db.batch(us.map((u) => db.prepare('UPDATE rooms SET number = ? WHERE id = ?').bind(nameOf(h.name, u.name, us.length === 1), u.room_id))).catch(sameName);
}
async function ownHome(c: Ctx, id: string) {
  const h = await first<Record<string, unknown>>(c.env.DB, 'SELECT * FROM homes WHERE id = ? AND org_id = ? AND active = 1', id, c.get('orgId'));
  if (!h) throw notFound('Home');
  return h;
}

// ── Bookings ──────────────────────────────────────────────────────────────
homes.post('/stays', boss, async (c) => {
  const s = parse(HomeStayInput, await c.req.json());
  if (daysBetween(s.checkIn, s.checkOut) > 180) throw new ApiError(400, 'invalid', 'A stay can be at most 180 nights.', { fields: { checkOut: 'At most 180 nights' } });
  if (s.checkIn < addDays(todayIST(), -1)) throw new ApiError(400, 'invalid', 'That date has already passed.', { fields: { checkIn: 'In the past' } });
  const u = await unitFor(c, s.roomId);
  const p = { orgId: c.get('orgId'), uid: c.get('caller').uid };
  const id = await bookHome(c.env.DB, { ...p, roomId: s.roomId, guestName: s.guestName, guestPhone: s.guestPhone, from: s.checkIn, to: s.checkOut, guests: s.guests, ratePaise: s.ratePaise, site: s.site, cleaningFee: true });
  if (s.paidOnSite && s.site !== 'direct') await settleOnSite(c.env.DB, { ...p, stayId: id, site: s.site });
  if (s.leadId) await c.env.DB.prepare("UPDATE leads SET stage = 'won', updated_at = ? WHERE id = ? AND org_id = ?").bind(nowIso(), s.leadId, p.orgId).run();
  return c.json({ id, warnings: s.guests > u.sleeps ? [`${u.number} sleeps ${u.sleeps}, and ${s.guests} are coming.`] : [] }, 201);
});

/** One booking: the guest, food and extras, and what is still to be collected. Caretakers never see what the stay earns. */
homes.get('/stays/:id', async (c) => {
  const s = await stayFor(c, c.req.param('id'));
  const f = await folio(c.env.DB, c.get('orgId'), s.id);
  const h = (await first<{ name: string; address: string; wifi_name: string; wifi_pass: string; entry_note: string; rules: string; check_in_time: string; check_out_time: string }>(c.env.DB, 'SELECT * FROM homes WHERE id = ?', s.home_id))!;
  const st = f.stay;
  const food = f.lines.filter((l) => l.kind !== 'room' && l.description !== 'Cleaning fee');
  return c.json({
    stay: { id: st.id, roomId: st.roomId, homeId: s.home_id, place: st.roomNumber, guestName: st.guestName, guestPhone: st.guestPhone, checkIn: st.checkIn, checkOut: st.checkOut, nights: st.nights, guests: st.adults, status: st.status, site: s.site ?? 'direct', hasId: !!st.idNumber },
    home: { name: h.name, address: h.address, wifiName: h.wifi_name, wifiPass: h.wifi_pass, entryNote: h.entry_note, rules: h.rules, checkInTime: h.check_in_time, checkOutTime: h.check_out_time },
    extras: food.map((l) => ({ id: l.id, description: l.description, amountPaise: l.amountPaise })),
    collectPaise: Math.max(0, f.totals.balancePaise),
    ...(isBoss(c) ? { totalPaise: f.totals.totalPaise, paidPaise: f.totals.paidPaise, stayPaise: Number(st.ratePaise) * Number(st.nights) } : {}),
  });
});
homes.post('/stays/:id/in', async (c) => stayAction(c, (await stayFor(c, c.req.param('id'))).id, 'in'));
homes.post('/stays/:id/out', async (c) => {
  const s = await stayFor(c, c.req.param('id'));
  const h = await first<{ t: string }>(c.env.DB, 'SELECT check_out_time AS t FROM homes WHERE id = ?', s.home_id);
  const paid = await first(c.env.DB, "SELECT 1 AS x FROM folio_payments WHERE stay_id = ? AND reference LIKE 'Paid on %'", s.id);
  return stayAction(c, s.id, 'out', { outTime: h?.t ?? '11:00', sitePaid: !!paid });
});
homes.post('/stays/:id/id', async (c) => {
  const b = parse(HomeGuestIdInput, await c.req.json());
  const s = await stayFor(c, c.req.param('id'));
  if (s.status === 'out' || s.status === 'cancelled') throw new ApiError(409, 'closed', 'This booking is over. It cannot be changed.');
  await c.env.DB.prepare('UPDATE stays SET id_type = ?, id_number = ? WHERE id = ?').bind(b.idType, b.idNumber, s.id).run();
  return c.json({ ok: true });
});
homes.post('/stays/:id/cancelled', boss, async (c) => stayAction(c, (await stayFor(c, c.req.param('id'))).id, 'cancelled'));
homes.post('/stays/:id/payments', async (c) => takePayment(c, (await stayFor(c, c.req.param('id'))).id));

homes.patch('/stays/:id', boss, async (c) => {
  const b = parsePatch(HomeStayDetails, await c.req.json());
  const s = await stayFor(c, c.req.param('id'));
  if (s.status === 'out' || s.status === 'cancelled') throw new ApiError(409, 'closed', 'This booking is over. It cannot be changed.');
  const n = daysBetween(s.check_in, s.check_out);
  const sc = setClause({ guest_name: b.guestName, guest_phone: b.guestPhone === undefined ? undefined : b.guestPhone || null, adults: b.guests, rate_paise: b.totalPaise === undefined ? undefined : Math.round(b.totalPaise / n) });
  if (sc) await c.env.DB.prepare(`UPDATE stays SET ${sc.sql} WHERE id = ?`).bind(...sc.args, s.id).run();
  const site = (s.site ?? 'direct') as HomeSite;
  const paid = site === 'direct' ? null : await first(c.env.DB, 'SELECT 1 AS x FROM folio_payments WHERE stay_id = ? AND reference = ?', s.id, `Paid on ${HOME_SITE_LABEL[site]}`);
  const synced = await first(c.env.DB, 'SELECT 1 AS x FROM home_stays WHERE stay_id = ? AND external_id IS NOT NULL', s.id);
  // Money a site collected follows the new total, so the caretaker is never told to collect it again.
  if (b.totalPaise !== undefined && site !== 'direct' && (paid || synced)) await settleOnSite(c.env.DB, { orgId: c.get('orgId'), uid: c.get('caller').uid, stayId: s.id, site });
  return c.json({ ok: true });
});

// ── Food ──────────────────────────────────────────────────────────────────
homes.get('/menu', async (c) => {
  const rows = await all<{ id: string; name: string; category: string; price_paise: number; diet: string }>(c.env.DB, 'SELECT id, name, category, price_paise, diet FROM menu_items WHERE org_id = ? AND active = 1 ORDER BY category, name', c.get('orgId'));
  return c.json({ menu: rows.map((r) => ({ id: r.id, name: r.name, category: r.category, pricePaise: r.price_paise, diet: r.diet })) });
});
homes.post('/stays/:id/food', async (c) => {
  const b = parse(HomeFoodInput, await c.req.json());
  const s = await stayFor(c, c.req.param('id'));
  if (s.status !== 'in') throw new ApiError(409, 'closed', 'Food can be added only while the guest is staying.');
  const db = c.env.DB;
  const org = await first<{ gstin: string | null }>(db, 'SELECT gstin FROM orgs WHERE id = ?', c.get('orgId'));
  const dishes = await all<{ id: string; name: string; price_paise: number }>(db, `SELECT id, name, price_paise FROM menu_items WHERE org_id = ? AND active = 1 AND id IN ${IN_LIST}`, c.get('orgId'), list(b.lines.map((l) => l.menuItemId)));
  const at = nowIso();
  const lines = b.lines.map((l) => {
    const d = dishes.find((x) => x.id === l.menuItemId);
    if (!d) throw notFound('Dish');
    return { text: `${l.qty} × ${d.name}`, amount: d.price_paise * l.qty };
  });
  await db.batch([
    ...lines.map((l) => db.prepare("INSERT INTO folio_charges (id, org_id, stay_id, kind, description, amount_paise, gst_percent, created_by, created_at) VALUES (?, ?, ?, 'restaurant', ?, ?, ?, ?, ?)").bind(newId('fc'), c.get('orgId'), s.id, l.text, l.amount, org?.gstin ? 5 : 0, c.get('caller').uid, at)),
    log(c, 'charge', 'stay', s.id, `Food for ${s.guest_name}: ${lines.map((l) => l.text).join(', ')}`),
  ]);
  return c.json({ ok: true, addedPaise: lines.reduce((t, l) => t + l.amount, 0) }, 201);
});

// ── Cleaning, condition and repairs ───────────────────────────────────────
homes.post('/units/:roomId/start', async (c) => {
  const u = await unitFor(c, c.req.param('roomId'));
  if (u.hk_status === 'out_of_order') throw new ApiError(409, 'out_of_order', `${u.number} is closed for a repair. Mark the repair as done first.`);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE rooms SET hk_status = 'cleaning', hk_updated_at = ?, hk_by = ? WHERE id = ?").bind(nowIso(), c.get('caller').uid, u.room_id),
    log(c, 'hk', 'home', u.home_id, `Started cleaning ${u.number}`),
  ]);
  return c.json({ ok: true });
});

const newTicket = (c: Ctx, id: string, roomId: string, title: string, detail: string, urgent: boolean, closeHome: boolean) =>
  c.env.DB.prepare("INSERT INTO tickets (id, org_id, kind, title, detail, room_id, priority, room_blocked, created_by, created_at) VALUES (?, ?, 'maintenance', ?, ?, ?, ?, ?, ?, ?)").bind(id, c.get('orgId'), title.slice(0, 120), detail, roomId, urgent ? 'urgent' : 'normal', closeHome ? 1 : 0, c.get('caller').uid, nowIso());

/** Cleaning finished: the condition the guest left it in, damage, things to buy. Then the home is ready for the next guest. */
homes.post('/units/:roomId/done', async (c) => {
  const raw: unknown = await c.req.json();
  const b = parse(HomeCleanInput, raw);
  const u = await unitFor(c, c.req.param('roomId'));
  if (u.hk_status === 'out_of_order') throw new ApiError(409, 'out_of_order', `${u.number} is closed for a repair. Mark the repair as done first.`);
  if (b.skipped.length) warnUnless(raw, 'not_all_done', `Not ticked yet: ${b.skipped.join(', ')}. Mark it ready anyway?`);
  const db = c.env.DB;
  const last = await first<{ id: string }>(db, "SELECT id FROM stays WHERE room_id = ? AND status = 'out' ORDER BY checked_out_at DESC LIMIT 1", u.room_id);
  const id = newId('hc');
  const at = nowIso();
  const ticket = b.condition === 'good' ? null : newId('tk');
  await db.batch([
    db.prepare('INSERT INTO home_cleanings (id, org_id, home_id, room_id, stay_id, condition, skipped_json, damage, left_behind, note, to_buy, ticket_id, started_at, done_at, by_uid) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, c.get('orgId'), u.home_id, u.room_id, last?.id ?? null, b.condition, JSON.stringify(b.skipped), b.damage, b.leftBehind, b.note, b.toBuy, ticket, u.hk_status === 'cleaning' ? u.hk_updated_at : null, at, c.get('caller').uid),
    ...(ticket ? [newTicket(c, ticket, u.room_id, b.damage, 'Found while cleaning after the guest', b.condition === 'big_damage', b.closeHome)] : []),
    db.prepare('UPDATE rooms SET hk_status = ?, hk_note = ?, hk_updated_at = ?, hk_by = ? WHERE id = ?').bind(ticket && b.closeHome ? 'out_of_order' : 'clean', b.damage || b.note, at, c.get('caller').uid, u.room_id),
    log(c, 'hk', 'home', u.home_id, `${u.number} is ${ticket && b.closeHome ? 'closed for a repair' : 'cleaned and ready'}${b.damage ? `. Damage: ${b.damage}` : ''}`),
  ]);
  return c.json({ id, ticketId: ticket ?? undefined }, 201);
});

homes.post('/units/:roomId/repairs', async (c) => {
  const raw: unknown = await c.req.json();
  const b = parse(HomeRepairInput, raw);
  const u = await unitFor(c, c.req.param('roomId'));
  const inside = b.closeHome ? await first<{ guest_name: string }>(c.env.DB, "SELECT guest_name FROM stays WHERE room_id = ? AND status = 'in'", u.room_id) : null;
  if (inside) throw new ApiError(409, 'room_occupied', `${inside.guest_name} is staying in ${u.number}. It can be closed after they leave.`);
  const id = newId('tk');
  await c.env.DB.batch([
    newTicket(c, id, u.room_id, b.title, '', b.urgent, b.closeHome),
    ...(b.closeHome ? [c.env.DB.prepare("UPDATE rooms SET hk_status = 'out_of_order', hk_note = ?, hk_updated_at = ?, hk_by = ? WHERE id = ?").bind(b.title, nowIso(), c.get('caller').uid, u.room_id)] : []),
    log(c, 'create', 'ticket', id, `Repair in ${u.number}: ${b.title}${b.closeHome ? ' (closed for guests)' : ''}`),
  ]);
  return c.json({ id }, 201);
});
homes.post('/repairs/:id/done', async (c) => {
  const t = await first<{ id: string; title: string; room_id: string; room_blocked: number; status: string }>(c.env.DB, 'SELECT id, title, room_id, room_blocked, status FROM tickets WHERE id = ? AND org_id = ?', c.req.param('id'), c.get('orgId'));
  if (!t?.room_id) throw notFound('Repair');
  const u = await unitFor(c, t.room_id);
  if (t.status === 'done' || t.status === 'cancelled') return c.json({ ok: true });
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE tickets SET status = 'done', done_at = ?, done_by = ? WHERE id = ?").bind(nowIso(), c.get('caller').uid, t.id),
    // A repaired home is cleaned again before a guest comes, unless another repair still keeps it closed.
    ...(t.room_blocked ? [c.env.DB.prepare("UPDATE rooms SET hk_status = 'dirty', hk_note = 'Clean after the repair', hk_updated_at = ? WHERE id = ? AND hk_status = 'out_of_order' AND NOT EXISTS (SELECT 1 FROM tickets x WHERE x.room_id = rooms.id AND x.room_blocked = 1 AND x.status IN ('open', 'in_progress') AND x.id != ?)").bind(nowIso(), u.room_id, t.id)] : []),
    log(c, 'ticket_done', 'ticket', t.id, `Repaired in ${u.number}: ${t.title}`),
  ]);
  return c.json({ ok: true });
});
homes.post('/bought/:id', async (c) => {
  const k = await first<{ home_id: string }>(c.env.DB, 'SELECT home_id FROM home_cleanings WHERE id = ? AND org_id = ?', c.req.param('id'), c.get('orgId'));
  const my = k ? await mine(c) : null;
  if (!k || (my && !my.has(k.home_id))) throw notFound('Shopping list');
  await c.env.DB.prepare('UPDATE home_cleanings SET bought_at = COALESCE(bought_at, ?) WHERE id = ?').bind(nowIso(), c.req.param('id')).run();
  return c.json({ ok: true });
});

// ── Money for each home ───────────────────────────────────────────────────
homes.post('/costs', async (c) => {
  const b = parse(HomeCostInput, await c.req.json());
  const h = await ownHome(c, b.homeId);
  const my = await mine(c);
  if (my && !my.has(b.homeId)) throw notFound('Home');
  if (b.spentOn > todayIST()) throw new ApiError(400, 'invalid', 'That date has not come yet.', { fields: { spentOn: 'In the future' } });
  const id = newId('hx');
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO home_costs (id, org_id, home_id, kind, amount_paise, note, spent_on, by_uid, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, c.get('orgId'), b.homeId, b.kind, b.amountPaise, b.note, b.spentOn, c.get('caller').uid, nowIso()),
    log(c, 'cost', 'home', b.homeId, `Spent ₹${b.amountPaise / 100} on ${b.kind.replace('_', ' ')} for ${String(h.name)}`),
  ]);
  return c.json({ id }, 201);
});
homes.delete('/costs/:id', boss, async (c) => {
  const r = await c.env.DB.prepare('DELETE FROM home_costs WHERE id = ? AND org_id = ?').bind(c.req.param('id'), c.get('orgId')).run();
  if (!r.meta.changes) throw notFound('Cost');
  return c.json({ ok: true });
});
/** Income (before GST) counts a stay in the nights it covers; the cleaning fee and food count with the arrival month. */
homes.get('/money', boss, async (c) => {
  const month = c.req.query('month') ?? todayIST().slice(0, 7);
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) throw new ApiError(400, 'invalid', 'Month is YYYY-MM.');
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const { from, to } = monthRange(month);
  const days = daysBetween(from, to) + 1;
  const [hs, units, nights, extra, costs] = await Promise.all([
    all<{ id: string; name: string; active: number }>(db, 'SELECT id, name, active FROM homes WHERE org_id = ? ORDER BY name', orgId),
    all<{ home_id: string; n: number }>(db, 'SELECT u.home_id, COUNT(*) AS n FROM home_units u JOIN rooms r ON r.id = u.room_id WHERE u.org_id = ? AND r.active = 1 GROUP BY u.home_id', orgId),
    all<{ home_id: string; n: number; v: number }>(db, 'SELECT u.home_id, COUNT(*) AS n, SUM(s.rate_paise) AS v FROM room_nights n JOIN stays s ON s.id = n.stay_id JOIN home_units u ON u.room_id = n.room_id WHERE n.org_id = ? AND n.night BETWEEN ? AND ? GROUP BY u.home_id', orgId, from, to),
    all<{ home_id: string; v: number }>(db, "SELECT u.home_id, SUM(f.amount_paise) AS v FROM folio_charges f JOIN stays s ON s.id = f.stay_id JOIN home_units u ON u.room_id = s.room_id WHERE f.org_id = ? AND f.voided_reason IS NULL AND s.status != 'cancelled' AND s.check_in BETWEEN ? AND ? GROUP BY u.home_id", orgId, from, to),
    all<{ id: string; home_id: string; kind: string; amount_paise: number; note: string; spent_on: string; name: string | null }>(db, 'SELECT k.id, k.home_id, k.kind, k.amount_paise, k.note, k.spent_on, u.name FROM home_costs k LEFT JOIN users u ON u.uid = k.by_uid WHERE k.org_id = ? AND k.spent_on BETWEEN ? AND ? ORDER BY k.spent_on DESC, k.created_at DESC', orgId, from, to),
  ]);
  const rows = hs.map((h) => {
    const n = nights.find((x) => x.home_id === h.id);
    const count = units.find((x) => x.home_id === h.id)?.n ?? 0;
    const stay = n?.v ?? 0;
    const ex = extra.find((x) => x.home_id === h.id)?.v ?? 0;
    const cost = costs.filter((x) => x.home_id === h.id).reduce((s, x) => s + x.amount_paise, 0);
    return { id: h.id, name: h.name, active: h.active === 1, nights: n?.n ?? 0, possible: count * days, stayPaise: stay, extraPaise: ex, costPaise: cost, profitPaise: stay + ex - cost };
  }).filter((r) => r.active || r.nights || r.costPaise || r.extraPaise);
  const sum = (k: 'stayPaise' | 'extraPaise' | 'costPaise' | 'profitPaise' | 'nights' | 'possible') => rows.reduce((s, r) => s + r[k], 0);
  return c.json({
    month, homes: rows, totals: { stayPaise: sum('stayPaise'), extraPaise: sum('extraPaise'), costPaise: sum('costPaise'), profitPaise: sum('profitPaise'), nights: sum('nights'), possible: sum('possible') },
    costs: costs.map((k) => ({ id: k.id, home: hs.find((h) => h.id === k.home_id)?.name ?? '', kind: k.kind, amountPaise: k.amount_paise, note: k.note, spentOn: k.spent_on, by: k.name ?? '' })),
  });
});

// ── Calendar links ────────────────────────────────────────────────────────
homes.put('/units/:roomId/calendar', boss, async (c) => {
  const b = parse(HomeCalendarInput, await c.req.json());
  const u = await unitFor(c, c.req.param('roomId'));
  if (!b.url) {
    await c.env.DB.prepare('DELETE FROM home_calendars WHERE room_id = ? AND site = ? AND org_id = ?').bind(u.room_id, b.site, c.get('orgId')).run();
    return c.json({ ok: true });
  }
  if (!calendarUrlOk(b.url)) throw new ApiError(400, 'invalid', 'This is not a calendar link from a booking site.', { fields: { url: 'Copy the calendar link from Airbnb or Booking.com' } });
  await c.env.DB.prepare("INSERT INTO home_calendars (room_id, site, org_id, url) VALUES (?, ?, ?, ?) ON CONFLICT(room_id, site) DO UPDATE SET url = excluded.url, synced_at = NULL, problem = ''").bind(u.room_id, b.site, c.get('orgId'), b.url).run();
  return c.json({ ok: true });
});

/**
 * Reads ONE calendar, the one that has waited longest, and says how many are left; the app calls again until none are.
 * (The free plan has no timer and allows 50 database calls per request.)
 */
homes.post('/sync', boss, async (c) => {
  const db = c.env.DB;
  const p = { orgId: c.get('orgId'), uid: c.get('caller').uid };
  const fresh = new Date(Date.now() - 60_000).toISOString();
  const due = await all<{ room_id: string; site: 'airbnb' | 'booking' | 'other'; url: string; number: string }>(db, 'SELECT k.room_id, k.site, k.url, r.number FROM home_calendars k JOIN rooms r ON r.id = k.room_id WHERE k.org_id = ? AND r.active = 1 AND (k.synced_at IS NULL OR k.synced_at < ?) ORDER BY k.synced_at', p.orgId, fresh);
  const cal = due[0];
  if (!cal) return c.json({ added: 0, changed: 0, cancelled: 0, left: 0 });
  const label = HOME_SITE_LABEL[cal.site];
  let added = 0, changed = 0, cancelled = 0, more = false, problem = '';
  try {
    const body = await openCalendar(cal.url);
    const today = todayIST();
    const events = readCalendar(body).filter((e) => e.to > today && daysBetween(e.from, e.to) <= 365);
    const known = await all<{ stay_id: string; external_id: string; check_in: string; check_out: string; status: string; guest_name: string }>(db, 'SELECT x.stay_id, x.external_id, s.check_in, s.check_out, s.status, s.guest_name FROM home_stays x JOIN stays s ON s.id = x.stay_id WHERE x.room_id = ? AND x.site = ? AND x.external_id IS NOT NULL', cal.room_id, cal.site);
    let work = 0;
    for (const e of events) {
      const k = known.find((x) => x.external_id === e.id);
      if (k && (k.status === 'out' || (k.check_in === e.from && k.check_out === e.to && k.status !== 'cancelled'))) continue;
      if (work >= 5) { more = true; break; }
      work += 1;
      if (k && k.status !== 'cancelled') {
        // A guest who already arrived keeps the arrival date.
        const ok = await moveStay(db, { orgId: p.orgId, stayId: k.stay_id, roomId: cal.room_id, from: k.status === 'in' ? k.check_in : e.from, to: e.to });
        if (ok) changed += 1; else problem = `${label} moved a booking to ${e.from}, but those nights are taken here.`;
        continue;
      }
      const clash = await clashFor(db, cal.room_id, e.from, e.to);
      if (clash) {
        // The owner had already typed this booking in by hand: join the two instead of complaining.
        if (clash.site === cal.site && !clash.external_id && clash.check_in === e.from && clash.check_out === e.to) await db.prepare('UPDATE home_stays SET external_id = ? WHERE stay_id = ?').bind(e.id, clash.id).run();
        else problem = `${label} has a booking from ${e.from}, but ${clash.guest_name} already has those nights.`;
        continue;
      }
      if (k) await db.prepare('UPDATE home_stays SET external_id = NULL WHERE stay_id = ?').bind(k.stay_id).run();
      const guestName = /^(reserved|booked|closed)?$/i.test(e.title.trim()) || /closed/i.test(e.title) ? `${label} guest` : e.title.slice(0, 120).padEnd(2, '.');
      await bookHome(db, { ...p, roomId: cal.room_id, guestName, from: e.from, to: e.to, guests: 1, ratePaise: 0, site: cal.site, externalId: e.id, cleaningFee: false });
      added += 1;
    }
    // Gone from the site before the guest arrived = cancelled there.
    const gone = more ? [] : known.filter((k) => k.status === 'reserved' && k.check_in > today && !events.some((e) => e.id === k.external_id)).slice(0, 5);
    if (gone.length) await db.batch(gone.flatMap((k) => [
      db.prepare("UPDATE stays SET status = 'cancelled', cancel_reason = ? WHERE id = ? AND status = 'reserved'").bind(`Cancelled on ${label}`, k.stay_id),
      db.prepare('DELETE FROM room_nights WHERE stay_id = ?').bind(k.stay_id),
      log(c, 'stay_cancelled', 'stay', k.stay_id, `${k.guest_name} cancelled on ${label} (${cal.number}, ${k.check_in})`),
    ]));
    cancelled = gone.length;
  } catch (e) {
    problem = e instanceof ApiError ? e.message : `The ${label} calendar could not be read. Check the link, or try again later.`;
  }
  await db.prepare('UPDATE home_calendars SET synced_at = ?, problem = ? WHERE room_id = ? AND site = ?').bind(more ? null : nowIso(), problem, cal.room_id, cal.site).run();
  return c.json({ added, changed, cancelled, left: due.length - (more ? 0 : 1), problem: problem || undefined });
});

// ── One home (keep these last: `/:id` matches anything) ───────────────────
homes.get('/:id', async (c) => {
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const h = await ownHome(c, c.req.param('id'));
  const my = await mine(c);
  if (my && !my.has(String(h.id))) throw notFound('Home');
  const b = isBoss(c);
  const today = todayIST();
  const units = await all<UnitRow>(db, `${UNITS} AND u.home_id = ? ORDER BY r.number`, orgId, h.id);
  const ids = list(units.map((u) => u.room_id));
  const [stays, cleanings, repairs, care, cals] = await Promise.all([
    all<StayRow>(db, `${STAYS} AND s.room_id IN ${IN_LIST} AND s.status IN ('reserved', 'in') ORDER BY s.check_in LIMIT 50`, orgId, ids),
    all<{ id: string; room_id: string; condition: string; skipped_json: string; damage: string; left_behind: string; note: string; to_buy: string; bought_at: string | null; started_at: string | null; done_at: string; name: string | null; guest: string | null }>(db, 'SELECT k.*, u.name, s.guest_name AS guest FROM home_cleanings k LEFT JOIN users u ON u.uid = k.by_uid LEFT JOIN stays s ON s.id = k.stay_id WHERE k.home_id = ? ORDER BY k.done_at DESC LIMIT 20', h.id),
    all<{ id: string; title: string; room_id: string; priority: string; room_blocked: number; created_at: string }>(db, `SELECT id, title, room_id, priority, room_blocked, created_at FROM tickets WHERE org_id = ? AND room_id IN ${IN_LIST} AND status IN ('open', 'in_progress') ORDER BY created_at DESC`, orgId, ids),
    all<{ uid: string; name: string }>(db, 'SELECT k.uid, COALESCE(u.name, u.email) AS name FROM home_caretakers k JOIN members m ON m.org_id = k.org_id AND m.uid = k.uid JOIN users u ON u.uid = k.uid WHERE k.home_id = ?', h.id),
    b ? all<{ room_id: string; site: string; url: string; synced_at: string | null; problem: string }>(db, 'SELECT room_id, site, url, synced_at, problem FROM home_calendars WHERE org_id = ?', orgId) : [],
  ]);
  const own = jsonArr<string>(h.checklist_json);
  const base = new URL(c.req.url).origin;
  return c.json({
    home: {
      id: h.id, name: h.name, address: h.address, wifiName: h.wifi_name, wifiPass: h.wifi_pass, entryNote: h.entry_note, rules: h.rules, checkInTime: h.check_in_time, checkOutTime: h.check_out_time,
      checklist: own.length ? own : HOME_CHECKLIST, ...(b ? { cleaningFeePaise: h.cleaning_fee_paise } : {}),
    },
    units: units.map((u) => {
      const inside = stays.find((s) => s.room_id === u.room_id && s.status === 'in');
      return {
        roomId: u.room_id, name: u.unit, sleeps: u.sleeps, since: u.hk_updated_at ?? undefined,
        state: homeState({ hk: u.hk_status, today, inside: inside ? { checkOut: inside.check_out } : null, arrivingToday: stays.some((s) => s.room_id === u.room_id && s.status === 'reserved' && s.check_in <= today) }),
        ...(b ? { ratePaise: u.rate_paise, share: `${base}/h/${u.calendar_token}`, calendars: cals.filter((k) => k.room_id === u.room_id).map((k) => ({ site: k.site, url: k.url, syncedAt: k.synced_at ?? undefined, problem: k.problem })) } : {}),
      };
    }),
    stays: stays.map((s) => guestOut(s, b)), caretakers: care,
    cleanings: cleanings.map((k) => ({ id: k.id, roomId: k.room_id, condition: k.condition, skipped: jsonArr<string>(k.skipped_json), damage: k.damage, leftBehind: k.left_behind, note: k.note, toBuy: k.to_buy, bought: !!k.bought_at, startedAt: k.started_at ?? undefined, doneAt: k.done_at, by: k.name ?? '', after: k.guest ?? undefined })),
    repairs: repairs.map((t) => ({ id: t.id, title: t.title, roomId: t.room_id, urgent: t.priority === 'urgent', closed: t.room_blocked === 1, at: t.created_at })),
  });
});

homes.patch('/:id', boss, async (c) => {
  const b = parsePatch(HomeBase.partial(), await c.req.json());
  const h = await ownHome(c, c.req.param('id'));
  const sc = setClause(homeCols(b));
  if (sc) await c.env.DB.prepare(`UPDATE homes SET ${sc.sql} WHERE id = ?`).bind(...sc.args, h.id).run();
  if (b.name && b.name !== h.name) {
    try {
      await renameUnits(c, String(h.id));
    } catch (e) {
      await c.env.DB.prepare('UPDATE homes SET name = ? WHERE id = ?').bind(h.name, h.id).run();
      throw e;
    }
  }
  return c.json({ ok: true });
});

homes.post('/:id/units', boss, async (c) => {
  const b = parse(HomeUnitInput, await c.req.json());
  const h = await ownHome(c, c.req.param('id'));
  await c.env.DB.batch(addUnits(c, String(h.id), String(h.name), [b], false)).catch(sameName);
  await renameUnits(c, String(h.id));
  return c.json({ ok: true }, 201);
});
homes.patch('/units/:roomId', boss, async (c) => {
  const b = parsePatch(HomeUnitInput.partial(), await c.req.json());
  const u = await unitFor(c, c.req.param('roomId'));
  const db = c.env.DB;
  const su = setClause({ name: b.name, sleeps: b.sleeps });
  if (su) await db.prepare(`UPDATE home_units SET ${su.sql} WHERE room_id = ?`).bind(...su.args, u.room_id).run();
  if (b.ratePaise !== undefined) await db.prepare('UPDATE rooms SET rate_paise = ? WHERE id = ?').bind(b.ratePaise, u.room_id).run();
  if (b.name) await renameUnits(c, u.home_id);
  return c.json({ ok: true });
});

const nobodyComing = async (c: Ctx, roomIds: string[]) => {
  const s = await first<{ guest_name: string; check_in: string }>(c.env.DB, `SELECT guest_name, check_in FROM stays WHERE org_id = ? AND room_id IN ${IN_LIST} AND status IN ('reserved', 'in') ORDER BY check_in LIMIT 1`, c.get('orgId'), list(roomIds));
  if (s) throw new ApiError(409, 'has_guests', `${s.guest_name} is booked from ${s.check_in}. Cancel that booking first.`);
};
/** Taken off the list, never erased: past guests, bills and earnings stay. The freed name can be used again. */
const retire = (c: Ctx, u: UnitRow) => c.env.DB.prepare('UPDATE rooms SET active = 0, number = ? WHERE id = ?').bind(`${u.number} (closed ${u.room_id.slice(-6)})`, u.room_id);
homes.delete('/units/:roomId', boss, async (c) => {
  const u = await unitFor(c, c.req.param('roomId'));
  const n = await first<{ n: number }>(c.env.DB, 'SELECT COUNT(*) AS n FROM home_units u JOIN rooms r ON r.id = u.room_id WHERE u.home_id = ? AND r.active = 1', u.home_id);
  if (n?.n === 1) throw new ApiError(409, 'last_unit', 'A home needs at least one room. Remove the whole home instead.');
  await nobodyComing(c, [u.room_id]);
  await c.env.DB.batch([retire(c, u), log(c, 'remove', 'home', u.home_id, `Removed ${u.number}`)]);
  await renameUnits(c, u.home_id);
  return c.json({ ok: true });
});
homes.delete('/:id', boss, async (c) => {
  const h = await ownHome(c, c.req.param('id'));
  const us = await all<UnitRow>(c.env.DB, `${UNITS} AND u.home_id = ?`, c.get('orgId'), h.id);
  await nobodyComing(c, us.map((u) => u.room_id));
  await c.env.DB.batch([...us.map((u) => retire(c, u)), c.env.DB.prepare('UPDATE homes SET active = 0 WHERE id = ?').bind(h.id), log(c, 'remove', 'home', String(h.id), `Removed the home ${String(h.name)}`)]);
  return c.json({ ok: true });
});

homes.put('/:id/caretakers', boss, async (c) => {
  const { uids } = parse(z.object({ uids: z.array(z.string().max(128)).max(30) }), await c.req.json());
  const h = await ownHome(c, c.req.param('id'));
  const db = c.env.DB;
  const known = await all<{ uid: string; name: string | null }>(db, `SELECT m.uid, u.name FROM members m LEFT JOIN users u ON u.uid = m.uid WHERE m.org_id = ? AND m.uid IN ${IN_LIST}`, c.get('orgId'), list(uids));
  if (known.length !== new Set(uids).size) throw notFound('Caretaker');
  await db.batch([
    db.prepare('DELETE FROM home_caretakers WHERE home_id = ?').bind(h.id),
    ...known.map((k) => db.prepare('INSERT INTO home_caretakers (home_id, uid, org_id) VALUES (?, ?, ?)').bind(h.id, k.uid, c.get('orgId'))),
    log(c, 'caretakers', 'home', String(h.id), known.length ? `${known.map((k) => k.name ?? 'Someone').join(', ')} now look${known.length === 1 ? 's' : ''} after ${String(h.name)}` : `Nobody looks after ${String(h.name)} now`),
  ]);
  return c.json({ ok: true });
});

/** Opens a calendar link. Every address it is sent on to must be a booking site too. */
async function openCalendar(url: string): Promise<string> {
  let at = url;
  for (let hop = 0; hop < 4 && calendarUrlOk(at); hop += 1) {
    const res = await fetch(at, { headers: { accept: 'text/calendar' }, redirect: 'manual', signal: AbortSignal.timeout(10_000) });
    const to = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && to) { at = new URL(to, at).href; continue; }
    const body = res.ok ? await res.text() : '';
    if (body.includes('BEGIN:VCALENDAR') && body.length <= 2_000_000) return body;
    break;
  }
  throw new Error('bad calendar');
}

/** Public calendar of one home for Airbnb, Booking.com and others. `/h/<secret>/airbnb.ics` leaves out what came from Airbnb itself. */
export const homesPublic = new Hono<AppEnv>();
homesPublic.get('/:token/:file{[a-z]+\\.ics}', async (c) => {
  const u = await first<{ room_id: string }>(c.env.DB, 'SELECT u.room_id FROM home_units u JOIN rooms r ON r.id = u.room_id WHERE u.calendar_token = ? AND r.active = 1', c.req.param('token'));
  if (!u) return c.text('Not found', 404);
  const rows = await all<{ id: string; from: string; to: string }>(c.env.DB, `SELECT s.id, s.check_in AS "from", s.check_out AS "to" FROM stays s LEFT JOIN home_stays x ON x.stay_id = s.id WHERE s.room_id = ? AND s.status IN ('reserved', 'in') AND s.check_out > ? AND COALESCE(x.site, 'direct') != ? ORDER BY s.check_in LIMIT 500`, u.room_id, todayIST(), c.req.param('file').replace('.ics', ''));
  return c.body(writeCalendar(rows, nowIso()), 200, { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'public, max-age=300' });
});
