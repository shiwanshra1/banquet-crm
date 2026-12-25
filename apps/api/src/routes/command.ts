import { Hono } from 'hono';
import {
  FeedbackInput, addDays, daysBetween, gstBreakup, isWeekendNight, monthRange, noShowRisk, occupancyForecast, roomRateSuggestion, salesAlert,
  staffingSuggestion, todayIST,
} from '@atithi/shared';
import type { AppEnv } from '../env';
import { IN_LIST, all, first, istDayRange, list, newId, nowIso, sha256 } from '../lib/db';
import { ApiError } from '../lib/errors';
import { has, requireAny, requireOrg, requirePerm } from '../middleware/auth';
import { daySummary } from './hotel';

/** The owner's command centre: the whole property on one screen, plus forecasts and reports. */
export const command = new Hono<AppEnv>();
command.use('*', requireOrg, requireAny('reports.view', 'approvals.manage'));

/** Revenue per IST day for the last `days` days, split by stream. */
async function dailySeries(db: D1Database, orgId: string, from: string, to: string) {
  const start = new Date(Date.parse(`${from}T00:00:00+05:30`)).toISOString();
  const end = new Date(Date.parse(`${to}T00:00:00+05:30`) + 86_400_000).toISOString();
  const [roomsRev, fnb, banquet, sold] = await Promise.all([
    all<{ d: string; v: number }>(db, "SELECT n.night AS d, SUM(s.rate_paise) AS v FROM room_nights n JOIN stays s ON s.id = n.stay_id WHERE n.org_id = ? AND n.night BETWEEN ? AND ? AND s.status IN ('in', 'out') GROUP BY n.night", orgId, from, to),
    all<{ d: string; outlet_id: string | null; v: number }>(db, `SELECT substr(datetime(o.closed_at, '+330 minutes'), 1, 10) AS d, o.outlet_id, SUM((SELECT COALESCE(SUM(l.qty * l.price_paise), 0) FROM order_lines l WHERE l.order_id = o.id) - o.discount_paise) AS v
      FROM orders o WHERE o.org_id = ? AND o.status = 'paid' AND o.closed_at >= ? AND o.closed_at < ? GROUP BY 1, 2`, orgId, start, end),
    all<{ d: string; v: number }>(db, 'SELECT paid_on AS d, SUM(amount_paise) AS v FROM payments WHERE org_id = ? AND paid_on BETWEEN ? AND ? GROUP BY paid_on', orgId, from, to),
    all<{ d: string; n: number }>(db, "SELECT n.night AS d, COUNT(*) AS n FROM room_nights n JOIN stays s ON s.id = n.stay_id WHERE n.org_id = ? AND n.night BETWEEN ? AND ? AND s.status IN ('in', 'out') GROUP BY n.night", orgId, from, to),
  ]);
  const dates = Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i));
  return dates.map((d) => ({
    date: d,
    roomsPaise: roomsRev.find((x) => x.d === d)?.v ?? 0,
    fnbPaise: Math.round(fnb.filter((x) => x.d === d).reduce((s, x) => s + (x.v ?? 0), 0)),
    banquetPaise: banquet.find((x) => x.d === d)?.v ?? 0,
    roomsSold: sold.find((x) => x.d === d)?.n ?? 0,
    byOutlet: Object.fromEntries(fnb.filter((x) => x.d === d).map((x) => [x.outlet_id ?? 'none', Math.round(x.v ?? 0)])),
  }));
}

command.get('/', async (c) => {
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const today = todayIST();
  const yesterday = addDays(today, -1);
  const month = today.slice(0, 7);
  const { from: monthStart } = monthRange(month);
  const [org, roomsList, stays, outlets, monthSeries, approvals, joins, tickets, enq, follow, staffToday, lowStock, stockValue, closedYesterday, events, feedback] = await Promise.all([
    first<{ revenue_target_paise: number; name: string }>(db, 'SELECT revenue_target_paise, name FROM orgs WHERE id = ?', orgId),
    all<{ id: string; number: string; floor: string; hk_status: string; type: string }>(db, 'SELECT r.id, r.number, r.floor, r.hk_status, COALESCE(t.name, r.type) AS type FROM rooms r LEFT JOIN room_types t ON t.id = r.room_type_id WHERE r.org_id = ? AND r.active = 1 ORDER BY CAST(r.floor AS INTEGER), r.floor, r.number', orgId),
    all<{ id: string; room_id: string; status: string; check_in: string; check_out: string; guest_name: string; source: string; created_at: string; guest_phone: string | null; paid: number }>(db,
      "SELECT s.id, s.room_id, s.status, s.check_in, s.check_out, s.guest_name, s.source, s.created_at, s.guest_phone, (SELECT COALESCE(SUM(amount_paise), 0) FROM folio_payments p WHERE p.stay_id = s.id) AS paid FROM stays s WHERE s.org_id = ? AND s.status IN ('reserved', 'in') AND s.check_in <= ? AND (s.status = 'in' OR s.check_out >= ?)", orgId, addDays(today, 1), today),
    all<{ id: string; name: string; type: string; monthly_target_paise: number }>(db, 'SELECT id, name, type, monthly_target_paise FROM outlets WHERE org_id = ? AND active = 1 ORDER BY created_at', orgId),
    dailySeries(db, orgId, addDays(today, -34), today),
    first<{ n: number }>(db, "SELECT COUNT(*) AS n FROM approvals WHERE org_id = ? AND status = 'pending'", orgId),
    first<{ n: number }>(db, "SELECT COUNT(*) AS n FROM join_requests WHERE org_id = ? AND status = 'pending'", orgId),
    first<{ n: number; urgent: number }>(db, "SELECT COUNT(*) AS n, SUM(CASE WHEN priority = 'urgent' THEN 1 ELSE 0 END) AS urgent FROM tickets WHERE org_id = ? AND status IN ('open', 'in_progress')", orgId),
    first<{ n: number; booked: number; lost: number }>(db, "SELECT COUNT(*) AS n, SUM(CASE WHEN outcome = 'booked' THEN 1 ELSE 0 END) AS booked, SUM(CASE WHEN outcome IN ('unavailable', 'too_expensive') THEN 1 ELSE 0 END) AS lost FROM enquiries WHERE org_id = ? AND created_at >= ? AND voided_reason IS NULL", orgId, istDayRange(today).start),
    first<{ n: number }>(db, "SELECT COUNT(*) AS n FROM enquiries WHERE org_id = ? AND status = 'open' AND follow_up_on <= ? AND voided_reason IS NULL", orgId, today),
    all<{ department: string; total: number; present: number }>(db, "SELECT CASE WHEN s.department = '' THEN 'other' ELSE s.department END AS department, COUNT(*) AS total, SUM(CASE WHEN EXISTS (SELECT 1 FROM attendance a WHERE a.staff_id = s.id AND a.status IN ('present', 'half_day') AND a.check_out_at IS NULL AND (a.date = ? OR (a.date = ? AND a.check_in_at >= ?))) THEN 1 ELSE 0 END) AS present FROM staff s WHERE s.org_id = ? AND s.active = 1 GROUP BY 1 ORDER BY 2 DESC", today, addDays(today, -1), new Date(Date.now() - 16 * 3_600_000).toISOString(), orgId),
    first<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM items i WHERE i.org_id = ? AND i.active = 1 AND i.reorder_level > 0 AND COALESCE((SELECT SUM(qty) FROM stock_moves m WHERE m.item_id = i.id), 0) <= i.reorder_level', orgId),
    all<{ loc: string | null; v: number }>(db, 'SELECT m.location_id AS loc, SUM(m.qty * i.cost_paise) AS v FROM stock_moves m JOIN items i ON i.id = m.item_id WHERE m.org_id = ? GROUP BY m.location_id', orgId),
    // A property that did no business yesterday has nothing to close.
    first(db, "SELECT 1 AS x WHERE EXISTS (SELECT 1 FROM day_closes WHERE org_id = ? AND date = ?) OR NOT (EXISTS (SELECT 1 FROM orders WHERE org_id = ? AND status = 'paid' AND closed_at >= ? AND closed_at < ?) OR EXISTS (SELECT 1 FROM room_nights WHERE org_id = ? AND night = ?))", orgId, yesterday, orgId, istDayRange(yesterday).start, istDayRange(yesterday).end, orgId, yesterday),
    all<{ title: string; slot: string; guests: number }>(db, "SELECT title, slot, guests FROM bookings WHERE org_id = ? AND date = ? AND status = 'confirmed'", orgId, today),
    first<{ n: number; avg: number | null }>(db, 'SELECT COUNT(*) AS n, AVG(rating) AS avg FROM feedback WHERE org_id = ? AND created_at >= ?', orgId, `${addDays(today, -30)}T00:00:00Z`),
  ]);

  // Rooms: floor map and today's movements.
  const inHouse = stays.filter((s) => s.status === 'in');
  const floorMap = roomsList.map((r) => {
    // The guest inside comes before the one arriving into the same room.
    const s = stays.find((x) => x.room_id === r.id && x.status === 'in') ?? stays.find((x) => x.room_id === r.id && x.check_in === today);
    const state = s?.status === 'in' ? (s.check_out < today ? 'overdue' : s.check_out === today ? 'departing' : 'occupied') : s && s.check_in === today ? 'arriving' : 'vacant';
    return { id: r.id, number: r.number, floor: r.floor || '—', type: r.type, hkStatus: r.hk_status, state, guest: s?.guest_name };
  });
  const overdue = inHouse.filter((s) => s.check_out < today).length;
  const occupied = inHouse.filter((s) => s.check_out !== today).length;
  const arrivals = stays.filter((s) => s.status === 'reserved' && s.check_in === today);
  const departures = inHouse.filter((s) => s.check_out === today);
  const sellable = roomsList.filter((r) => r.hk_status !== 'out_of_order').length;

  // Money: today, month to date, target.
  const todayRow = monthSeries[monthSeries.length - 1]!;
  const mtd = monthSeries.filter((d) => d.date >= monthStart);
  const total = (d: (typeof monthSeries)[number]) => d.roomsPaise + d.fnbPaise + d.banquetPaise;
  const mtdPaise = mtd.reduce((s, d) => s + total(d), 0);
  const dayOfMonth = Number(today.slice(8, 10));
  const daysInMonth = Number(monthRange(month).to.slice(8, 10));
  const target = org?.revenue_target_paise ?? 0;

  // Alerts: compare today with the same weekday in the previous 4 weeks.
  const sameWeekday = (fn: (d: (typeof monthSeries)[number]) => number) => [7, 14, 21, 28].map((k) => monthSeries.find((d) => d.date === addDays(today, -k))).filter(Boolean).map((d) => fn(d!));
  const alerts = [
    salesAlert(total(todayRow), sameWeekday(total), 'Total sales'),
    ...outlets.map((o) => salesAlert(todayRow.byOutlet[o.id] ?? 0, sameWeekday((d) => d.byOutlet[o.id] ?? 0), o.name)),
  ].filter(Boolean);

  // Staffing suggestion for today.
  const covers = Math.round(sameWeekday((d) => d.fnbPaise).reduce((s, x) => s + x, 0) / 4 / 30000); // ≈ ₹300 per cover
  const staffing = staffingSuggestion({ occupiedRooms: inHouse.length, departures: departures.length, eventGuests: events.reduce((s, e) => s + (e.guests ?? 0), 0), expectedCovers: covers });

  // No-show risk for today's and tomorrow's arrivals.
  const phones = stays.filter((s) => s.status === 'reserved' && s.guest_phone).map((s) => s.guest_phone!);
  const repeatPhones = new Set(phones.length ? (await all<{ guest_phone: string }>(db, `SELECT DISTINCT guest_phone FROM stays WHERE org_id = ? AND status = 'out' AND guest_phone IN ${IN_LIST}`, orgId, list(phones))).map((r) => r.guest_phone) : []);
  const risky = stays
    .filter((s) => s.status === 'reserved' && (s.check_in === today || s.check_in === addDays(today, 1)))
    .map((s) => ({ id: s.id, guestName: s.guest_name, checkIn: s.check_in, ...noShowRisk({ leadDays: daysBetween(s.created_at.slice(0, 10), s.check_in), advancePaid: s.paid > 0, source: s.source, repeatGuest: !!s.guest_phone && repeatPhones.has(s.guest_phone) }) }))
    .filter((r) => r.level !== 'low');

  // Someone may be allowed to approve things without being allowed to see money.
  const money = has(c, 'money.view');
  return c.json({
    today, name: org?.name, showMoney: money,
    rooms: { total: roomsList.length, sellable, occupied, occupancyPct: sellable ? Math.round((occupied / sellable) * 100) : 0, arrivals: arrivals.length, departures: departures.length, overdue, inHouse: inHouse.length, floorMap,
      hk: { dirty: roomsList.filter((r) => r.hk_status === 'dirty').length, outOfOrder: roomsList.length - sellable } },
    money: !money ? undefined : { todayPaise: total(todayRow), todayByStream: { rooms: todayRow.roomsPaise, fnb: todayRow.fnbPaise, banquet: todayRow.banquetPaise }, mtdPaise, targetPaise: target,
      targetPct: target ? Math.round((mtdPaise / target) * 100) : null, projectedPaise: dayOfMonth ? Math.round((mtdPaise / dayOfMonth) * daysInMonth) : 0,
      last14: monthSeries.slice(-14).map((d) => ({ date: d.date, totalPaise: total(d), roomsPaise: d.roomsPaise, fnbPaise: d.fnbPaise, banquetPaise: d.banquetPaise })) },
    outlets: (money ? outlets : []).map((o) => {
      const m = mtd.reduce((s, d) => s + (d.byOutlet[o.id] ?? 0), 0);
      return { id: o.id, name: o.name, type: o.type, todayPaise: todayRow.byOutlet[o.id] ?? 0, mtdPaise: m, targetPaise: o.monthly_target_paise, targetPct: o.monthly_target_paise ? Math.round((m / o.monthly_target_paise) * 100) : null };
    }),
    people: { byDept: staffToday, present: staffToday.reduce((s, d) => s + d.present, 0), total: staffToday.reduce((s, d) => s + d.total, 0), suggested: staffing },
    stock: { lowItems: lowStock?.n ?? 0, valueByPlace: (money ? stockValue : []).map((v) => ({ place: v.loc ?? 'main', name: v.loc ? outlets.find((o) => o.id === v.loc)?.name ?? 'Outlet' : 'Main store', valuePaise: Math.round(v.v) })) },
    inbox: { approvals: approvals?.n ?? 0, joinRequests: joins?.n ?? 0, openTickets: tickets?.n ?? 0, urgentTickets: tickets?.urgent ?? 0, followUpsDue: follow?.n ?? 0, dayNotClosed: !closedYesterday },
    enquiriesToday: { total: enq?.n ?? 0, booked: enq?.booked ?? 0, lost: enq?.lost ?? 0 },
    eventsToday: events,
    feedback30: { count: feedback?.n ?? 0, average: feedback?.avg ? Math.round(feedback.avg * 10) / 10 : null },
    alerts: money ? alerts : [], noShowRisk: risky,
  });
});

for (const p of ['/daily', '/forecast', '/gst', '/budget', '/day']) command.use(p, requirePerm('money.view'));

/** Revenue by day and stream, for charts. */
command.get('/daily', async (c) => {
  const days = Math.min(90, Math.max(7, Number(c.req.query('days') ?? 30) || 30));
  const today = todayIST();
  return c.json({ series: await dailySeries(c.env.DB, c.get('orgId'), addDays(today, -(days - 1)), today) });
});

/** Next 14 nights: expected occupancy and a suggested rate per room type. */
command.get('/forecast', async (c) => {
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const today = todayIST();
  const dates = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  const [roomCount, onBooks, history, types] = await Promise.all([
    first<{ n: number }>(db, "SELECT COUNT(*) AS n FROM rooms WHERE org_id = ? AND active = 1 AND hk_status != 'out_of_order'", orgId),
    all<{ d: string; n: number }>(db, "SELECT n.night AS d, COUNT(*) AS n FROM room_nights n JOIN stays s ON s.id = n.stay_id WHERE n.org_id = ? AND n.night BETWEEN ? AND ? AND s.status IN ('reserved', 'in') GROUP BY n.night", orgId, today, dates[13]),
    all<{ d: string; n: number }>(db, "SELECT n.night AS d, COUNT(*) AS n FROM room_nights n JOIN stays s ON s.id = n.stay_id WHERE n.org_id = ? AND n.night >= ? AND n.night < ? AND s.status IN ('in', 'out') GROUP BY n.night", orgId, addDays(today, -400), today),
    all<{ id: string; name: string; base_rate_paise: number }>(db, 'SELECT id, name, base_rate_paise FROM room_types WHERE org_id = ? AND active = 1 ORDER BY base_rate_paise', orgId),
  ]);
  const f = occupancyForecast({ dates, onBooks: Object.fromEntries(onBooks.map((x) => [x.d, x.n])), history: Object.fromEntries(history.map((x) => [x.d, x.n])), rooms: roomCount?.n ?? 0 });
  return c.json({
    nights: f.map((n) => ({ ...n, weekend: isWeekendNight(n.date), rates: types.map((t) => ({ roomTypeId: t.id, name: t.name, basePaise: t.base_rate_paise, ...roomRateSuggestion(t.base_rate_paise, n.occupancyPct, isWeekendNight(n.date)) })) })),
    historyNights: history.length,
  });
});

const monthParam = (m = todayIST().slice(0, 7)) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) throw new ApiError(400, 'invalid', 'Month must be YYYY-MM.');
  return m;
};

const FOOD = new Set(['meals', 'restaurant', 'room_service', 'minibar', 'cafe']);

/** GST summary for a month: room invoices by slab, restaurant/cafe bills, banquet payments received. */
command.get('/gst', async (c) => {
  const month = monthParam(c.req.query('month'));
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const { from, to } = monthRange(month);
  const start = new Date(Date.parse(`${from}T00:00:00+05:30`)).toISOString();
  const end = new Date(Date.parse(`${to}T00:00:00+05:30`) + 86_400_000).toISOString();
  const [stays, charges, orders] = await Promise.all([
    all<{ id: string; invoice_no: string | null; guest_name: string; check_in: string; check_out: string; rate_paise: number; gst_percent: number; checked_out_at: string; bill_json: string | null; account_gstin: string | null }>(db,
      "SELECT s.id, s.invoice_no, s.guest_name, s.check_in, s.check_out, s.rate_paise, s.gst_percent, s.checked_out_at, s.bill_json, a.gstin AS account_gstin FROM stays s LEFT JOIN accounts a ON a.id = s.account_id WHERE s.org_id = ? AND s.status = 'out' AND s.checked_out_at >= ? AND s.checked_out_at < ? ORDER BY s.checked_out_at", orgId, start, end),
    all<{ stay_id: string; amount_paise: number; gst_percent: number; order_id: string | null }>(db, "SELECT c.stay_id, c.amount_paise, c.gst_percent, c.order_id FROM folio_charges c JOIN stays s ON s.id = c.stay_id WHERE c.org_id = ? AND c.voided_reason IS NULL AND s.status = 'out' AND s.checked_out_at >= ? AND s.checked_out_at < ?", orgId, start, end),
    all<{ v: number; gst_percent: number }>(db, "SELECT (SELECT COALESCE(SUM(l.qty * l.price_paise), 0) FROM order_lines l WHERE l.order_id = o.id) - o.discount_paise AS v, o.gst_percent FROM orders o WHERE o.org_id = ? AND o.status = 'paid' AND o.pay_method != 'room' AND o.closed_at >= ? AND o.closed_at < ?", orgId, start, end),
  ]);
  const buckets = new Map<string, { head: string; rate: number; taxablePaise: number }>();
  const add = (head: string, rate: number, v: number) => {
    const k = `${head}|${rate}`;
    const b = buckets.get(k) ?? { head, rate, taxablePaise: 0 };
    b.taxablePaise += v;
    buckets.set(k, b);
  };
  const invoices = stays.map((s) => {
    const day = new Date(Date.parse(s.checked_out_at) + 330 * 60_000).toISOString().slice(0, 10);
    const head = { invoiceNo: s.invoice_no, guest: s.guest_name, date: day, b2b: !!s.account_gstin, gstin: s.account_gstin ?? undefined };
    // The bill as it was printed: meals, extra beds and all.
    if (s.bill_json) {
      const lines = JSON.parse(s.bill_json) as { kind: string; amountPaise: number; gstPercent: number }[];
      for (const l of lines) {
        const v = l.kind === 'discount' ? -Math.abs(l.amountPaise) : l.amountPaise;
        add(l.kind === 'room' || l.kind === 'extra_bed' ? 'Rooms' : FOOD.has(l.kind) ? 'Food billed to rooms' : 'Other room charges', l.gstPercent, v);
      }
      return { ...head, taxablePaise: lines.reduce((t, l) => t + (l.kind === 'discount' ? -Math.abs(l.amountPaise) : l.amountPaise), 0) };
    }
    const room = daysBetween(s.check_in, s.check_out) * s.rate_paise;
    add('Rooms', s.gst_percent, room);
    const extra = charges.filter((x) => x.stay_id === s.id);
    for (const x of extra) add(x.order_id ? 'Food billed to rooms' : 'Other room charges', x.gst_percent, x.amount_paise);
    const taxable = room + extra.reduce((t, x) => t + x.amount_paise, 0);
    return { ...head, taxablePaise: taxable };
  });
  for (const o of orders) add('Restaurant & cafe', o.gst_percent, Math.round(o.v));
  const heads = [...buckets.values()].filter((b) => b.taxablePaise > 0).map((b) => ({ ...b, ...gstBreakup(b.taxablePaise, b.rate) }));
  return c.json({
    month, heads, invoices,
    totals: { taxablePaise: heads.reduce((s, h) => s + h.taxablePaise, 0), cgstPaise: heads.reduce((s, h) => s + h.cgst, 0), sgstPaise: heads.reduce((s, h) => s + h.sgst, 0), gstPaise: heads.reduce((s, h) => s + h.total, 0) },
    note: 'Banquet GST is on the event invoices (Bookings). Check figures with your CA before filing.',
  });
});

/** Budget vs actual for a month: revenue target, each outlet's target, spending by category. */
command.get('/budget', async (c) => {
  const month = monthParam(c.req.query('month'));
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const { from, to } = monthRange(month);
  const series = await dailySeries(db, orgId, from, to < todayIST() ? to : todayIST());
  const [org, outlets, spend] = await Promise.all([
    first<{ revenue_target_paise: number }>(db, 'SELECT revenue_target_paise FROM orgs WHERE id = ?', orgId),
    all<{ id: string; name: string; monthly_target_paise: number }>(db, 'SELECT id, name, monthly_target_paise FROM outlets WHERE org_id = ? AND active = 1', orgId),
    all<{ category: string; v: number }>(db, "SELECT category, SUM(amount_paise) AS v FROM expenses WHERE org_id = ? AND spent_on BETWEEN ? AND ? AND status = 'approved' GROUP BY category ORDER BY v DESC", orgId, from, to),
  ]);
  const actual = series.reduce((s, d) => s + d.roomsPaise + d.fnbPaise + d.banquetPaise, 0);
  return c.json({
    month,
    revenue: { targetPaise: org?.revenue_target_paise ?? 0, actualPaise: actual, byStream: { rooms: series.reduce((s, d) => s + d.roomsPaise, 0), fnb: series.reduce((s, d) => s + d.fnbPaise, 0), banquet: series.reduce((s, d) => s + d.banquetPaise, 0) } },
    outlets: outlets.map((o) => ({ id: o.id, name: o.name, targetPaise: o.monthly_target_paise, actualPaise: series.reduce((s, d) => s + (d.byOutlet[o.id] ?? 0), 0) })),
    spending: spend.map((s) => ({ category: s.category, paise: s.v })),
  });
});

/** Today's close summary (also what the old "11 pm message" would have said). */
command.get('/day', async (c) => c.json(await daySummary(c.env.DB, c.get('orgId'), c.req.query('date') ?? todayIST())));

// ── Group view: every property this person owns or manages ────────────────
export const group = new Hono<AppEnv>();
group.get('/', async (c) => {
  const db = c.env.DB;
  const today = todayIST();
  const orgs = await all<{ id: string; name: string; city: string; role: string }>(db, "SELECT o.id, o.name, o.city, m.role FROM members m JOIN orgs o ON o.id = m.org_id WHERE m.uid = ? AND m.role IN ('owner', 'manager', 'accounts')", c.get('caller').uid);
  const out = await Promise.all(orgs.map(async (o) => {
    const series = await dailySeries(db, o.id, `${today.slice(0, 7)}-01`, today);
    const rooms = await first<{ n: number }>(db, "SELECT COUNT(*) AS n FROM rooms WHERE org_id = ? AND active = 1 AND hk_status != 'out_of_order'", o.id);
    const last = series[series.length - 1]!;
    return {
      id: o.id, name: o.name, city: o.city, role: o.role,
      todayPaise: last.roomsPaise + last.fnbPaise + last.banquetPaise,
      mtdPaise: series.reduce((s, d) => s + d.roomsPaise + d.fnbPaise + d.banquetPaise, 0),
      occupancyPct: rooms?.n ? Math.round((last.roomsSold / rooms.n) * 100) : null,
    };
  }));
  return c.json({ properties: out, totals: { todayPaise: out.reduce((s, p) => s + p.todayPaise, 0), mtdPaise: out.reduce((s, p) => s + p.mtdPaise, 0) } });
});

// ── Public pages (no login): QR menu and guest feedback ───────────────────
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
const page = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>:root{--bg:#F2F7FC;--card:#fff;--ink:#101828;--muted:#526174;--brand:#0755A6;--soft:#DCEBFA;--mint:#DDF3E6;--line:#C9D9EA}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:560px;margin:0 auto;padding:24px 16px 48px}h1{font-size:24px;margin:0 0 4px}h2{font-size:15px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:28px 0 8px}
.card{background:var(--card);border-radius:20px;padding:14px 16px;margin:8px 0;border:1px solid var(--line);box-shadow:0 4px 16px rgba(6,54,109,.08);display:flex;justify-content:space-between;gap:12px}
.dot{display:inline-block;width:10px;height:10px;border:1.5px solid #198754;border-radius:2px;margin-right:8px;position:relative;top:1px}.dot.nv{border-color:#B42F2F}
.price{font-weight:600;white-space:nowrap}.muted{color:var(--muted);font-size:14px}
.stars{display:flex;gap:8px;margin:16px 0}.stars label{flex:1}.stars input{display:none}.stars span{display:block;text-align:center;padding:14px 0;border-radius:14px;background:var(--soft);font-size:22px;cursor:pointer}
.stars input:checked+span{background:var(--brand);color:#fff}textarea,input[type=tel],select{width:100%;padding:12px;border-radius:14px;border:1px solid var(--line);font:inherit;background:#fff;margin:6px 0}
button{width:100%;padding:14px;border:0;border-radius:16px;background:var(--brand);color:#fff;font:600 16px system-ui;margin-top:12px}.ok{background:var(--mint);padding:16px;border-radius:18px}</style></head><body><main>${body}</main></body></html>`;

export const pub = new Hono<AppEnv>();

pub.get('/:orgId/menu', async (c) => {
  const db = c.env.DB;
  const org = await first<{ name: string; city: string }>(db, 'SELECT name, city FROM orgs WHERE id = ?', c.req.param('orgId'));
  if (!org) return c.html(page('Not found', '<h1>Menu not found</h1>'), 404);
  const outletId = c.req.query('outlet') ?? null;
  const items = await all<{ name: string; category: string; price_paise: number; diet: string }>(db, 'SELECT name, category, price_paise, diet FROM menu_items WHERE org_id = ? AND active = 1 AND (? IS NULL OR outlet_id IS NULL OR outlet_id = ?) ORDER BY category, name', c.req.param('orgId'), outletId, outletId);
  const cats = [...new Set(items.map((i) => i.category))];
  const body = `<h1>${esc(org.name)}</h1><div class="muted">${esc(org.city)} · Menu · Prices before GST</div>${cats
    .map((cat) => `<h2>${esc(cat)}</h2>${items.filter((i) => i.category === cat).map((i) => `<div class="card"><div><span class="dot ${i.diet === 'non_veg' || i.diet === 'egg' ? 'nv' : ''}"></span>${esc(i.name)}</div><div class="price">₹${(i.price_paise / 100).toLocaleString('en-IN')}</div></div>`).join('')}`)
    .join('') || '<p class="muted">The menu will be here soon.</p>'}`;
  c.header('cache-control', 'public, max-age=300');
  return c.html(page(`${org.name} · Menu`, body));
});

pub.get('/:orgId/feedback', async (c) => {
  const org = await first<{ name: string }>(c.env.DB, 'SELECT name FROM orgs WHERE id = ?', c.req.param('orgId'));
  if (!org) return c.html(page('Not found', '<h1>Not found</h1>'), 404);
  const body = `<h1>How was your visit?</h1><div class="muted">${esc(org.name)}</div>
<form method="post"><div class="stars">${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="rating" value="${n}" ${n === 5 ? 'checked' : ''}><span>${n}★</span></label>`).join('')}</div>
<select name="about"><option value="stay">Room stay</option><option value="restaurant">Restaurant</option><option value="cafe">Cafe</option><option value="event">Event / wedding</option><option value="other">Other</option></select>
<textarea name="comment" rows="4" placeholder="Tell us what you liked, or what we can do better"></textarea>
<input type="tel" name="phone" placeholder="Phone (optional, if you want us to call back)" maxlength="10"><button>Send</button></form>`;
  return c.html(page(`Feedback · ${org.name}`, body));
});

pub.post('/:orgId/feedback', async (c) => {
  const db = c.env.DB;
  const orgId = c.req.param('orgId');
  const org = await first<{ name: string; review_url: string | null }>(db, 'SELECT name, review_url FROM orgs WHERE id = ?', orgId);
  if (!org) return c.html(page('Not found', '<h1>Not found</h1>'), 404);
  const form = await c.req.parseBody();
  const r = FeedbackInput.safeParse({ rating: Number(form.rating), comment: String(form.comment ?? ''), phone: String(form.phone ?? ''), about: String(form.about ?? 'other') });
  if (!r.success) return c.html(page('Feedback', '<h1>Please pick a rating</h1><p><a href="">Go back</a></p>'), 400);
  // Free-tier friendly throttle: at most 5 per network per property per day, counted in D1.
  const ipHash = (await sha256(`fb:${orgId}:${c.req.header('cf-connecting-ip') ?? 'x'}:${todayIST()}`)).slice(0, 32);
  const n = await first<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM feedback WHERE org_id = ? AND ip_hash = ?', orgId, ipHash);
  if ((n?.n ?? 0) >= 5) return c.html(page('Thank you', '<div class="ok"><h1>Thank you!</h1><p>We already have your feedback for today.</p></div>'), 429);
  await db.prepare('INSERT INTO feedback (id, org_id, rating, comment, phone, about, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(newId('fb'), orgId, r.data.rating, r.data.comment, r.data.phone || null, r.data.about, ipHash, nowIso()).run();
  const happy = r.data.rating >= 4 && org.review_url;
  return c.html(page('Thank you', `<div class="ok"><h1>Thank you!</h1><p>${r.data.rating >= 4 ? 'We are so glad you enjoyed it.' : 'We are sorry it was not perfect. The manager will read this today.'}</p></div>${happy ? `<p>Would you share it on Google? It helps us a lot.</p><a href="${esc(org.review_url)}"><button>Write a Google review</button></a>` : ''}`));
});
