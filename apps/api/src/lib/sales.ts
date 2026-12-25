import { gstBreakup } from '@atithi/shared';
import { all, jsonArr } from './db';

/** Every settled cafe or restaurant bill in a period: before GST, and what the guest paid. One query, however busy the day. */
export async function cafeSales(db: D1Database, orgId: string, start: string, end: string) {
  const rows = await all<{ outlet_id: string | null; pay_method: string | null; pays_json: string | null; closed_at: string; gst_percent: number; discount_paise: number; sub: number }>(
    db,
    `SELECT o.outlet_id, o.pay_method, o.pays_json, o.closed_at, o.gst_percent, o.discount_paise, COALESCE(SUM(l.qty * l.price_paise), 0) AS sub
     FROM orders o LEFT JOIN order_lines l ON l.order_id = o.id WHERE o.org_id = ? AND o.status = 'paid' AND o.closed_at >= ? AND o.closed_at < ? GROUP BY o.id`,
    orgId, start, end,
  );
  return rows.map((r) => {
    const net = Math.max(0, r.sub - r.discount_paise);
    const total = net + gstBreakup(net, r.gst_percent).total;
    const cash = r.pays_json ? jsonArr<{ method: string; amountPaise: number }>(r.pays_json).reduce((s, x) => s + (x.method === 'cash' ? x.amountPaise : 0), 0) : r.pay_method === 'cash' ? total : 0;
    return { outletId: r.outlet_id, method: r.pay_method ?? '', closedAt: r.closed_at, netPaise: net, totalPaise: total, cashPaise: cash };
  });
}
