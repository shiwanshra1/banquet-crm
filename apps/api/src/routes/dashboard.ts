import { Hono } from 'hono';
import { addDays, computeQuote, todayIST, type Addon } from '@atithi/shared';
import type { AppEnv } from '../env';
import { all, first, jsonArr, releaseExpiredHolds } from '../lib/db';
import { waitingFor } from '../lib/waiting';
import { requireOrg, has } from '../middleware/auth';

export const dashboard = new Hono<AppEnv>();
dashboard.use('*', requireOrg);

/** Home screen in one call: today's and this week's events, leads to chase, money due, stock alerts. Role-aware. */
dashboard.get('/', async (c) => {
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const role = c.get('role');
  const today = todayIST();
  const week = addDays(today, 7);
  await releaseExpiredHolds(db);

  const events = !has(c, 'events.view') ? [] : await all<Record<string, unknown>>(
    db,
    `SELECT b.id, b.title, b.date, b.slot, b.status, b.guests, b.plate_paise, b.rent_paise, b.addons_json, b.gst_percent, b.hold_expires_at, s.name AS space_name,
       (SELECT COALESCE(SUM(amount_paise), 0) FROM payments p WHERE p.booking_id = b.id) AS paid
     FROM bookings b LEFT JOIN spaces s ON s.id = b.space_id
     WHERE b.org_id = ? AND b.date BETWEEN ? AND ? AND b.status IN ('hold', 'confirmed') ORDER BY b.date, b.slot`,
    orgId, today, week,
  );
  const money = has(c, 'money.view');
  const upcoming = events.map((e) => {
    const total = computeQuote({ guests: Number(e.guests), platePaise: Number(e.plate_paise), rentPaise: Number(e.rent_paise), addons: jsonArr<Addon>(e.addons_json), gstPercent: Number(e.gst_percent) }).total;
    return {
      id: e.id, title: e.title, date: e.date, slot: e.slot, status: e.status, guests: e.guests, spaceName: e.space_name, holdExpiresAt: e.hold_expires_at ?? undefined,
      ...(money ? { totalPaise: total, duePaise: Math.max(0, total - Number(e.paid)) } : {}),
    };
  });

  const roomsNow = await first<{ total: number; taken: number; arrivals: number; departures: number }>(db,
    `SELECT (SELECT COUNT(*) FROM rooms WHERE org_id = ? AND active = 1) AS total, (SELECT COUNT(*) FROM stays WHERE org_id = ? AND status = 'in') AS taken,
      (SELECT COUNT(*) FROM stays WHERE org_id = ? AND status = 'reserved' AND check_in = ?) AS arrivals, (SELECT COUNT(*) FROM stays WHERE org_id = ? AND status = 'in' AND check_out <= ?) AS departures`,
    orgId, orgId, orgId, today, orgId, today);
  const out: Record<string, unknown> = {
    today,
    role,
    waiting: await waitingFor(c),
    // The building on Home: which share of the rooms is taken tonight, and whether the lawn is lit.
    rooms: roomsNow?.total ? { total: roomsNow.total, inHouse: roomsNow.taken, arrivals: roomsNow.arrivals, departures: roomsNow.departures } : undefined,
    todayEvents: upcoming.filter((e) => e.date === today),
    weekEvents: upcoming.filter((e) => e.date !== today),
    holdsExpiringSoon: upcoming.filter((e) => e.status === 'hold' && e.holdExpiresAt && Date.parse(String(e.holdExpiresAt)) - Date.now() < 24 * 3_600_000).length,
  };

  if (has(c, 'crm.manage')) {
    const leadStats = await first<{ open: number; fresh: number; won30: number; lost30: number }>(
      db,
      `SELECT SUM(CASE WHEN stage NOT IN ('won','lost') THEN 1 ELSE 0 END) AS open,
              SUM(CASE WHEN stage = 'new' THEN 1 ELSE 0 END) AS fresh,
              SUM(CASE WHEN stage = 'won' AND updated_at >= ? THEN 1 ELSE 0 END) AS won30,
              SUM(CASE WHEN stage = 'lost' AND updated_at >= ? THEN 1 ELSE 0 END) AS lost30
       FROM leads WHERE org_id = ?`,
      new Date(Date.now() - 30 * 86_400_000).toISOString(), new Date(Date.now() - 30 * 86_400_000).toISOString(), orgId,
    );
    out.leads = { open: leadStats?.open ?? 0, new: leadStats?.fresh ?? 0, won30: leadStats?.won30 ?? 0, lost30: leadStats?.lost30 ?? 0 };
  }
  if (money) {
    const month = today.slice(0, 7);
    const coll = await first<{ v: number }>(db, 'SELECT COALESCE(SUM(amount_paise), 0) AS v FROM payments WHERE org_id = ? AND substr(paid_on, 1, 7) = ?', orgId, month);
    // Overdue = milestones due before today minus everything paid so far, per booking.
    const overdue = await first<{ n: number; v: number }>(
      db,
      `SELECT COUNT(*) AS n, COALESCE(SUM(due_so_far - paid), 0) AS v FROM (
         SELECT (SELECT COALESCE(SUM(m.due_paise), 0) FROM milestones m WHERE m.booking_id = b.id AND m.due_date < ?) AS due_so_far,
                (SELECT COALESCE(SUM(p.amount_paise), 0) FROM payments p WHERE p.booking_id = b.id) AS paid
         FROM bookings b WHERE b.org_id = ? AND b.status IN ('hold', 'confirmed')
       ) WHERE due_so_far > paid`,
      today, orgId,
    );
    out.money = {
      collectedThisMonthPaise: coll?.v ?? 0,
      dueThisWeekPaise: upcoming.reduce((s, e) => s + Number((e as { duePaise?: number }).duePaise ?? 0), 0),
      overdueBookings: overdue?.n ?? 0,
      overduePaise: overdue?.v ?? 0,
    };
  }
  if (has(c, 'inventory.view')) {
    const low = await first<{ n: number }>(
      db,
      `SELECT COUNT(*) AS n FROM items i WHERE i.org_id = ? AND i.active = 1 AND i.reorder_level > 0
       AND COALESCE((SELECT SUM(qty) FROM stock_moves m WHERE m.item_id = i.id), 0) <= i.reorder_level`,
      orgId,
    );
    out.stock = { lowItems: low?.n ?? 0 };
  }
  return c.json(out);
});
