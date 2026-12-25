import { Hono } from 'hono';
import { addDays, computeQuote, itemDemand, predictPlates, priceSuggestion, todayIST, turnoutModel, type Addon } from '@atithi/shared';
import type { AppEnv } from '../env';
import { all, first, jsonArr } from '../lib/db';
import { ApiError, notFound } from '../lib/errors';
import { requireOrg, requirePerm } from '../middleware/auth';

// ── Reports (owner) ───────────────────────────────────────────────────────
export const reports = new Hono<AppEnv>();
reports.use('*', requireOrg, requirePerm('reports.view'));

const monthsBack = (n: number) => {
  const t = todayIST();
  const out: string[] = [];
  let y = Number(t.slice(0, 4));
  let m = Number(t.slice(5, 7));
  for (let i = 0; i < n; i++) {
    out.unshift(`${y}-${String(m).padStart(2, '0')}`);
    m -= 1;
    if (m === 0) { m = 12; y -= 1; }
  }
  return out;
};

/**
 * Month by month: event revenue (by event date), money collected, cafe and room sales, hall occupancy,
 * kitchen spend and wastage; plus lead conversion by source. A handful of aggregate queries, cheap on D1.
 */
reports.get('/', async (c) => {
  const n = Math.min(12, Math.max(1, Number(c.req.query('months') ?? 6)));
  const months = monthsBack(n);
  const from = `${months[0]}-01`;
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const [bookings, payments, cafe, stays, slots, spaces, moves, leads] = await Promise.all([
    all<{ date: string; status: string; guests: number; plate_paise: number; rent_paise: number; addons_json: string; gst_percent: number; event_type: string }>(db, "SELECT date, status, guests, plate_paise, rent_paise, addons_json, gst_percent, event_type FROM bookings WHERE org_id = ? AND date >= ? AND status IN ('confirmed', 'completed')", orgId, from),
    all<{ m: string; v: number }>(db, 'SELECT substr(paid_on, 1, 7) AS m, SUM(amount_paise) AS v FROM payments WHERE org_id = ? AND paid_on >= ? GROUP BY m', orgId, from),
    all<{ m: string; v: number; n: number }>(db, `SELECT substr(datetime(o.closed_at, '+330 minutes'), 1, 7) AS m, SUM((SELECT COALESCE(SUM(l.qty * l.price_paise), 0) FROM order_lines l WHERE l.order_id = o.id) - o.discount_paise) AS v, COUNT(*) AS n FROM orders o WHERE o.org_id = ? AND o.status = 'paid' AND o.closed_at >= ? GROUP BY m`, orgId, from),
    all<{ m: string; v: number; n: number }>(db, "SELECT substr(n.night, 1, 7) AS m, SUM(s.rate_paise) AS v, COUNT(*) AS n FROM room_nights n JOIN stays s ON s.id = n.stay_id WHERE n.org_id = ? AND n.night >= ? AND s.status != 'cancelled' GROUP BY m", orgId, from),
    all<{ m: string; n: number }>(db, 'SELECT substr(date, 1, 7) AS m, COUNT(*) AS n FROM booking_slots WHERE org_id = ? AND date >= ? GROUP BY m', orgId, from),
    first<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM spaces WHERE org_id = ? AND active = 1', orgId),
    all<{ m: string; type: string; v: number }>(db, "SELECT substr(m.created_at, 1, 7) AS m, m.type, SUM(-m.qty * i.cost_paise) AS v FROM stock_moves m JOIN items i ON i.id = m.item_id WHERE m.org_id = ? AND m.created_at >= ? AND m.type IN ('issue', 'wastage') GROUP BY 1, 2", orgId, from),
    all<{ source: string; stage: string; n: number; resp: number | null; answered: number }>(db, 'SELECT source, stage, COUNT(*) AS n, SUM(first_response_minutes) AS resp, COUNT(first_response_minutes) AS answered FROM leads WHERE org_id = ? AND created_at >= ? GROUP BY source, stage', orgId, from),
  ]);
  const roomNightsAvailable = (await first<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM rooms WHERE org_id = ? AND active = 1', orgId))?.n ?? 0;
  const byM = <T extends { m: string }>(rows: T[], m: string) => rows.find((r) => r.m === m);
  const daysIn = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();

  const monthly = months.map((m) => {
    const evs = bookings.filter((b) => b.date.startsWith(m));
    let eventRevenue = 0;
    let foodRevenue = 0;
    for (const b of evs) {
      const q = computeQuote({ guests: b.guests, platePaise: b.plate_paise, rentPaise: b.rent_paise, addons: jsonArr<Addon>(b.addons_json), gstPercent: b.gst_percent });
      eventRevenue += q.taxable;
      foodRevenue += q.plates;
    }
    const cafeV = byM(cafe, m)?.v ?? 0;
    const issued = moves.filter((x) => x.m === m && x.type === 'issue').reduce((s, x) => s + x.v, 0);
    const wasted = moves.filter((x) => x.m === m && x.type === 'wastage').reduce((s, x) => s + x.v, 0);
    const slotCap = (spaces?.n ?? 0) * daysIn(m) * 2;
    const roomCap = roomNightsAvailable * daysIn(m);
    return {
      month: m,
      events: evs.length,
      eventRevenuePaise: eventRevenue,
      collectedPaise: byM(payments, m)?.v ?? 0,
      cafeSalesPaise: cafeV,
      cafeOrders: byM(cafe, m)?.n ?? 0,
      roomRevenuePaise: byM(stays, m)?.v ?? 0,
      roomOccupancyPct: roomCap ? Math.round(((byM(stays, m)?.n ?? 0) / roomCap) * 1000) / 10 : null,
      hallOccupancyPct: slotCap ? Math.round(((byM(slots, m)?.n ?? 0) / slotCap) * 1000) / 10 : null,
      kitchenSpendPaise: Math.round(issued),
      wastagePaise: Math.round(wasted),
      foodCostPct: foodRevenue + cafeV ? Math.round(((issued + wasted) / (foodRevenue + cafeV)) * 1000) / 10 : null,
    };
  });

  const sources: Record<string, { leads: number; won: number; lost: number; avgResponseMin: number | null }> = {};
  const waits: Record<string, { min: number; n: number }> = {};
  for (const l of leads) {
    const s = (sources[l.source] ??= { leads: 0, won: 0, lost: 0, avgResponseMin: null });
    s.leads += l.n;
    if (l.stage === 'won') s.won += l.n;
    if (l.stage === 'lost') s.lost += l.n;
    if (l.resp !== null) {
      const w = (waits[l.source] ??= { min: 0, n: 0 });
      w.min += l.resp;
      w.n += l.answered;
      s.avgResponseMin = Math.round(w.min / w.n);
    }
  }
  const bySource = Object.entries(sources)
    .map(([source, s]) => ({ source, ...s, conversionPct: s.won + s.lost ? Math.round((s.won / (s.won + s.lost)) * 1000) / 10 : null }))
    .sort((a, b) => b.leads - a.leads);

  return c.json({ months: monthly, bySource });
});

// ── Forecasts ─────────────────────────────────────────────────────────────
export const insights = new Hono<AppEnv>();
insights.use('*', requireOrg);

/** Plates to cook for one event, learned from this venue's past turnout. Kitchen can see it (no money). */
insights.get('/plates/:bookingId', requirePerm('events.view'), async (c) => {
  const db = c.env.DB;
  const b = await first<{ guests: number; event_type: string; title: string }>(db, 'SELECT guests, event_type, title FROM bookings WHERE id = ? AND org_id = ?', c.req.param('bookingId'), c.get('orgId'));
  if (!b) throw notFound('Booking');
  const hist = await all<{ event_type: string; guests: number; actual_guests: number | null }>(db, "SELECT event_type, guests, actual_guests FROM bookings WHERE org_id = ? AND status = 'completed' AND actual_guests IS NOT NULL ORDER BY date DESC LIMIT 300", c.get('orgId'));
  const model = turnoutModel(hist.map((h) => ({ eventType: h.event_type, guests: h.guests, actualGuests: h.actual_guests })));
  return c.json({ booking: { title: b.title, guests: b.guests }, ...predictPlates(b.guests, b.event_type, model) });
});

/** Suggested plate rate for a hall on a date, with the reasons. */
insights.get('/price', requirePerm('crm.manage'), async (c) => {
  const date = c.req.query('date');
  const spaceId = c.req.query('spaceId');
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !spaceId) throw new ApiError(400, 'invalid', 'Give a date and a hall.');
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const space = await first<{ base_plate_paise: number }>(db, 'SELECT base_plate_paise FROM spaces WHERE id = ? AND org_id = ?', spaceId, orgId);
  if (!space) throw notFound('Hall');
  const [hist, fill, spaces, leads] = await Promise.all([
    all<{ m: number; n: number }>(db, "SELECT CAST(substr(date, 6, 2) AS INTEGER) AS m, COUNT(*) AS n FROM bookings WHERE org_id = ? AND status IN ('confirmed', 'completed') AND date >= ? GROUP BY m", orgId, addDays(todayIST(), -730)),
    first<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM booking_slots WHERE org_id = ? AND date = ?', orgId, date),
    first<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM spaces WHERE org_id = ? AND active = 1', orgId),
    first<{ n: number }>(db, "SELECT COUNT(*) AS n FROM leads WHERE org_id = ? AND event_date = ? AND stage NOT IN ('won', 'lost')", orgId, date),
  ]);
  return c.json({
    date,
    basePlatePaise: space.base_plate_paise,
    ...priceSuggestion({
      date, basePlatePaise: space.base_plate_paise,
      bookingsByMonth: Object.fromEntries(hist.map((h) => [h.m, h.n])),
      dayFill: spaces?.n ? (fill?.n ?? 0) / (spaces.n * 2) : 0,
      leadsForDate: leads?.n ?? 0,
    }),
  });
});

/** Stock demand for the next `days`: usual daily use (trend from the last 4 weeks) + booked events' recipes. */
insights.get('/demand', requirePerm('inventory.view'), async (c) => {
  const days = Math.min(30, Math.max(1, Number(c.req.query('days') ?? 14)));
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const today = todayIST();
  const since = addDays(today, -28);
  const [items, use, booked] = await Promise.all([
    all<{ id: string; name: string; unit: string; on_hand: number }>(db, 'SELECT i.id, i.name, i.unit, COALESCE((SELECT SUM(qty) FROM stock_moves m WHERE m.item_id = i.id), 0) AS on_hand FROM items i WHERE i.org_id = ? AND i.active = 1 ORDER BY i.name', orgId),
    // Usual use excludes event issues (those are planned separately from recipes).
    all<{ item_id: string; d: string; q: number }>(db, "SELECT item_id, substr(created_at, 1, 10) AS d, -SUM(qty) AS q FROM stock_moves WHERE org_id = ? AND type IN ('issue', 'wastage') AND booking_id IS NULL AND created_at >= ? GROUP BY item_id, d", orgId, since),
    all<{ item_id: string; q: number }>(db, "SELECT l.item_id, SUM(l.qty_per_plate * b.guests) AS q FROM bookings b JOIN package_lines l ON l.package_id = b.package_id WHERE b.org_id = ? AND b.status IN ('hold', 'confirmed') AND b.date BETWEEN ? AND ? GROUP BY l.item_id", orgId, today, addDays(today, days)),
  ]);
  const series = (id: string) => Array.from({ length: 28 }, (_, i) => use.find((u) => u.item_id === id && u.d === addDays(since, i))?.q ?? 0);
  return c.json({
    days,
    items: items
      .map((i) => {
        const d = itemDemand(series(i.id), booked.find((b) => b.item_id === i.id)?.q ?? 0, days);
        return { itemId: i.id, name: i.name, unit: i.unit, onHand: Math.round(i.on_hand * 1000) / 1000, ...d, gap: Math.round(Math.max(0, d.total - i.on_hand) * 1000) / 1000 };
      })
      .sort((a, b) => b.gap - a.gap),
  });
});
