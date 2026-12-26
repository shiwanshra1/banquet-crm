import type { Context } from 'hono';
import { addDays, todayIST } from '@atithi/shared';
import type { AppEnv } from '../env';
import { has } from '../middleware/auth';
import { first, istDayRange } from './db';

/** One line of "what needs you today". `path` is the page in the app where it is dealt with. */
export interface Waiting {
  key: string;
  icon: string;
  title: string;
  path: string;
  count: number;
  /** `now` = late or blocking someone, `today` = part of today's work. */
  level: 'now' | 'today';
}

const s = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * What waits for this person today, by what they are allowed to do. All counts come from ONE query
 * (the free plan allows 50 database calls per request).
 */
export async function waitingFor(c: Context<AppEnv>): Promise<Waiting[]> {
  const orgId = c.get('orgId');
  const uid = c.get('caller').uid;
  const today = todayIST();
  const now = new Date();
  const rows: (Omit<Waiting, 'count' | 'title'> & { show: boolean; sql: string; args: unknown[]; say: (n: number) => string })[] = [
    { key: 'approvals', show: has(c, 'approvals.manage'), level: 'now', icon: 'check-decagram-outline', path: '/approvals', say: (n) => `${s(n, 'approval')} waiting for you`,
      sql: "SELECT COUNT(*) FROM approvals WHERE org_id = ? AND status = 'pending'", args: [orgId] },
    { key: 'joins', show: has(c, 'approvals.manage'), level: 'now', icon: 'account-plus-outline', path: '/approvals', say: (n) => `${s(n, 'person', 'people')} asking to join`,
      sql: "SELECT COUNT(*) FROM join_requests WHERE org_id = ? AND status = 'pending'", args: [orgId] },
    { key: 'overstays', show: has(c, 'rooms.manage'), level: 'now', icon: 'clock-alert-outline', path: '/rooms', say: (n) => `${s(n, 'guest')} past check-out date`,
      sql: "SELECT COUNT(*) FROM stays WHERE org_id = ? AND status = 'in' AND check_out < ?", args: [orgId, today] },
    { key: 'holds', show: has(c, 'crm.manage'), level: 'now', icon: 'timer-sand', path: '/calendar', say: (n) => `${s(n, 'hold')} running out in 24 hours`,
      sql: "SELECT COUNT(*) FROM bookings WHERE org_id = ? AND status = 'hold' AND hold_expires_at > ? AND hold_expires_at <= ?", args: [orgId, now.toISOString(), new Date(now.getTime() + 86_400_000).toISOString()] },
    { key: 'arrivals', show: has(c, 'rooms.manage'), level: 'today', icon: 'login-variant', path: '/rooms', say: (n) => `${s(n, 'guest')} arriving today`,
      sql: "SELECT COUNT(*) FROM stays WHERE org_id = ? AND status = 'reserved' AND check_in = ?", args: [orgId, today] },
    { key: 'departures', show: has(c, 'rooms.manage'), level: 'today', icon: 'logout-variant', path: '/rooms', say: (n) => `${s(n, 'guest')} leaving today`,
      sql: "SELECT COUNT(*) FROM stays WHERE org_id = ? AND status = 'in' AND check_out = ?", args: [orgId, today] },
    { key: 'dirty', show: has(c, 'housekeeping.use'), level: 'today', icon: 'broom', path: '/housekeeping', say: (n) => `${s(n, 'room')} to clean`,
      sql: "SELECT COUNT(*) FROM rooms WHERE org_id = ? AND active = 1 AND hk_status IN ('dirty', 'cleaning')", args: [orgId] },
    { key: 'urgent', show: has(c, 'maintenance.use'), level: 'now', icon: 'alert-octagon-outline', path: '/tickets', say: (n) => `${s(n, 'urgent repair')}`,
      sql: "SELECT COUNT(*) FROM tickets WHERE org_id = ? AND status IN ('open', 'in_progress') AND priority = 'urgent'", args: [orgId] },
    { key: 'tickets', show: has(c, 'maintenance.use') && (c.get('role') === 'maintenance' || has(c, 'approvals.manage')), level: 'today', icon: 'wrench-outline', path: '/tickets', say: (n) => `${s(n, 'open repair')}`,
      sql: "SELECT COUNT(*) FROM tickets WHERE org_id = ? AND status IN ('open', 'in_progress') AND priority != 'urgent'", args: [orgId] },
    { key: 'leads', show: has(c, 'crm.manage'), level: 'today', icon: 'phone-outgoing', path: '/leads', say: (n) => `${s(n, 'new lead')} to call`,
      sql: "SELECT COUNT(*) FROM leads WHERE org_id = ? AND stage = 'new'", args: [orgId] },
    { key: 'followups', show: has(c, 'enquiry.log'), level: 'today', icon: 'phone-return-outline', path: '/enquiries', say: (n) => `${s(n, 'follow-up')} due`,
      sql: `SELECT COUNT(*) FROM enquiries WHERE org_id = ? AND status = 'open' AND follow_up_on <= ? AND voided_reason IS NULL${has(c, 'enquiry.manage') ? '' : ' AND (by_uid = ? OR assigned_uid = ?)'}`, args: [orgId, today, ...(has(c, 'enquiry.manage') ? [] : [uid, uid])] },
    { key: 'kitchen', show: has(c, 'pos.use') && c.get('role') === 'kitchen', level: 'now', icon: 'chef-hat', path: '/cafe/kitchen', say: (n) => `${s(n, 'dish', 'dishes')} to cook`,
      sql: "SELECT COUNT(*) FROM order_lines l JOIN orders o ON o.id = l.order_id WHERE o.org_id = ? AND o.status = 'open' AND l.kot = 'sent'", args: [orgId] },
    { key: 'bills', show: has(c, 'pos.use') && c.get('role') !== 'kitchen', level: 'today', icon: 'receipt', path: '/cafe', say: (n) => `${s(n, 'open cafe bill')}`,
      sql: "SELECT COUNT(*) FROM orders WHERE org_id = ? AND status = 'open'", args: [orgId] },
    { key: 'discounts', show: has(c, 'pos.use') && !has(c, 'approvals.manage'), level: 'now', icon: 'sale-outline', path: '/cafe', say: (n) => `${s(n, 'discount answer')} for you`,
      sql: "SELECT COUNT(DISTINCT o.id) FROM approvals a JOIN orders o ON o.id = a.ref_id WHERE a.org_id = ? AND a.kind = 'discount' AND a.status != 'pending' AND a.requested_by = ? AND o.status = 'open'", args: [orgId, uid] },
    { key: 'pos', show: has(c, 'inventory.manage'), level: 'today', icon: 'truck-delivery-outline', path: '/stock/pos', say: (n) => `${s(n, 'delivery', 'deliveries')} due`,
      sql: "SELECT COUNT(*) FROM purchase_orders WHERE org_id = ? AND status = 'sent' AND expected_on <= ?", args: [orgId, today] },
    { key: 'low', show: has(c, 'inventory.manage'), level: 'today', icon: 'package-variant', path: '/stock', say: (n) => `${s(n, 'item')} running low`,
      sql: 'SELECT COUNT(*) FROM items i WHERE i.org_id = ? AND i.active = 1 AND i.reorder_level > 0 AND COALESCE((SELECT SUM(qty) FROM stock_moves m WHERE m.item_id = i.id), 0) <= i.reorder_level', args: [orgId] },
    { key: 'tasks', show: has(c, 'self.service'), level: 'today', icon: 'checkbox-marked-outline', path: '/tasks', say: (n) => `${s(n, 'task')} for you`,
      sql: "SELECT COUNT(*) FROM tasks t JOIN staff f ON f.id = t.staff_id WHERE t.org_id = ? AND t.status = 'open' AND f.uid = ? AND (t.due_date IS NULL OR t.due_date <= ?)", args: [orgId, uid, addDays(today, 1)] },
    // Only once the property has done business on that day: a new property has nothing to close.
    { key: 'dayclose', show: has(c, 'approvals.manage') && has(c, 'money.view'), level: 'today', icon: 'weather-night', path: '/night-audit', say: () => 'Yesterday is not closed yet',
      sql: `SELECT CASE WHEN EXISTS (SELECT 1 FROM day_closes WHERE org_id = ? AND date = ?) THEN 0
              WHEN EXISTS (SELECT 1 FROM orders WHERE org_id = ? AND status = 'paid' AND closed_at >= ? AND closed_at < ?) OR EXISTS (SELECT 1 FROM room_nights WHERE org_id = ? AND night = ?) THEN 1 ELSE 0 END`,
      args: (() => { const y = addDays(today, -1); const r = istDayRange(y); return [orgId, y, orgId, r.start, r.end, orgId, y]; })() },
  ];
  const on = rows.filter((r) => r.show);
  if (!on.length) return [];
  const got = await first<Record<string, number>>(c.env.DB, `SELECT ${on.map((r) => `(${r.sql}) AS ${r.key}`).join(', ')}`, ...on.flatMap((r) => r.args));
  return on
    .map((r) => ({ key: r.key, icon: r.icon, path: r.path, level: r.level, count: got?.[r.key] ?? 0, title: r.say(got?.[r.key] ?? 0) }))
    .filter((r) => r.count > 0)
    .sort((a, b) => (a.level === b.level ? 0 : a.level === 'now' ? -1 : 1));
}
