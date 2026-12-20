import type { MoveType, Unit } from './models';
import { addDays, daysBetween, type IsoDate } from './dates';

/** Sign of a move in the ledger. `adjust` keeps the sign the user gave. */
export function signedQty(type: MoveType, qty: number): number {
  if (type === 'purchase' || type === 'return') return Math.abs(qty);
  if (type === 'issue' || type === 'wastage') return -Math.abs(qty);
  return qty;
}

const BASE: Partial<Record<Unit, { base: Unit; factor: number }>> = {
  g: { base: 'kg', factor: 0.001 },
  ml: { base: 'l', factor: 0.001 },
  dozen: { base: 'pcs', factor: 12 },
};

/** Converts a quantity to the item's unit (e.g. recipe in g, item in kg). Throws on incompatible units. */
export function convert(qty: number, from: Unit, to: Unit): number {
  if (from === to) return qty;
  const f = BASE[from] ?? { base: from, factor: 1 };
  const t = BASE[to] ?? { base: to, factor: 1 };
  if (f.base !== t.base) throw new Error(`Cannot convert ${from} to ${to}`);
  return (qty * f.factor) / t.factor;
}

export const round3 = (n: number) => Math.round(n * 1000) / 1000;

export interface ReservingBooking {
  id: string;
  date: IsoDate;
  status: 'hold' | 'confirmed' | 'completed' | 'cancelled';
  guests: number;
  packageId?: string;
  holdExpiresAt?: string;
}
export interface RecipePackage {
  id: string;
  lines: readonly { itemId: string; qtyPerPlate: number }[];
}

/** Stock needed by upcoming held/confirmed events between `from` and `from + days`, per item. */
export function reservations(bookings: readonly ReservingBooking[], packages: readonly RecipePackage[], from: IsoDate, days: number, now: Date = new Date()): Record<string, number> {
  const pk = new Map(packages.map((p) => [p.id, p]));
  const to = addDays(from, days);
  const out: Record<string, number> = {};
  for (const b of bookings) {
    if (b.status !== 'confirmed' && b.status !== 'hold') continue;
    if (b.status === 'hold' && b.holdExpiresAt && Date.parse(b.holdExpiresAt) <= now.getTime()) continue;
    if (b.date < from || b.date > to || !b.packageId) continue;
    const p = pk.get(b.packageId);
    if (!p) continue;
    for (const l of p.lines) out[l.itemId] = round3((out[l.itemId] ?? 0) + l.qtyPerPlate * b.guests);
  }
  return out;
}

export interface StockLine {
  itemId: string;
  name: string;
  unit: Unit;
  onHand: number;
  reorderLevel: number;
  /** Average daily outflow (issue + wastage) over the look-back window. */
  avgDailyUse: number;
  costPaise: number;
}

export interface ReorderLine extends StockLine {
  reserved: number;
  free: number;
  need: number;
  suggestQty: number;
  daysOfCover: number | null;
  status: 'short' | 'low' | 'ok';
}

/**
 * What to buy for the next `days` days: event reservations + usual daily use + reorder buffer − on hand.
 * `short` = cannot cover booked events; `low` = falls under reorder level within the window.
 */
export function reorderPlan(lines: readonly StockLine[], reserved: Record<string, number>, days: number): ReorderLine[] {
  return lines
    .map((l) => {
      const r = reserved[l.itemId] ?? 0;
      const free = round3(l.onHand - r);
      const need = round3(r + l.avgDailyUse * days);
      const suggestQty = Math.max(0, Math.ceil((need + l.reorderLevel - l.onHand) * 100) / 100);
      const daysOfCover = l.avgDailyUse > 0 ? Math.round((Math.max(0, free) / l.avgDailyUse) * 10) / 10 : null;
      const afterUse = free - l.avgDailyUse * days;
      const status: ReorderLine['status'] = free < 0 ? 'short' : afterUse <= l.reorderLevel ? 'low' : 'ok';
      return { ...l, reserved: r, free, need, suggestQty, daysOfCover, status };
    })
    .sort((a, b) => ({ short: 0, low: 1, ok: 2 })[a.status] - ({ short: 0, low: 1, ok: 2 })[b.status] || b.suggestQty * b.costPaise - a.suggestQty * a.costPaise);
}

export type Velocity = 'fast' | 'steady' | 'slow' | 'dead';

/** Ranks items by value consumed; top 20% of value = fast, no use in the window = dead. */
export function movers(lines: readonly { itemId: string; name: string; usedQty: number; costPaise: number; onHand: number }[]) {
  const withValue = lines.map((l) => ({ ...l, usedValuePaise: Math.round(l.usedQty * l.costPaise) }));
  const sorted = [...withValue].sort((a, b) => b.usedValuePaise - a.usedValuePaise);
  const total = sorted.reduce((s, l) => s + l.usedValuePaise, 0);
  let run = 0;
  return sorted.map((l) => {
    run += l.usedValuePaise;
    const share = total ? run / total : 1;
    const velocity: Velocity = l.usedQty <= 0 ? 'dead' : share <= 0.8 || sorted.indexOf(l) === 0 ? 'fast' : share <= 0.95 ? 'steady' : 'slow';
    return { ...l, velocity };
  });
}

/** Recipe-expected use for an event vs what was actually issued against it. */
export function expectedVsActual(
  expected: Record<string, number>,
  issued: Record<string, number>,
  items: ReadonlyMap<string, { name: string; unit: Unit; costPaise: number }>,
) {
  const ids = new Set([...Object.keys(expected), ...Object.keys(issued)]);
  const rows = [...ids].map((itemId) => {
    const e = expected[itemId] ?? 0;
    const a = issued[itemId] ?? 0;
    const it = items.get(itemId);
    const diff = round3(a - e);
    return {
      itemId,
      name: it?.name ?? itemId,
      unit: it?.unit ?? ('pcs' as Unit),
      expected: round3(e),
      actual: round3(a),
      diff,
      diffPct: e > 0 ? Math.round((diff / e) * 1000) / 10 : null,
      diffValuePaise: Math.round(diff * (it?.costPaise ?? 0)),
    };
  });
  rows.sort((x, y) => y.diffValuePaise - x.diffValuePaise);
  const leakagePaise = rows.reduce((s, r) => s + Math.max(0, r.diffValuePaise), 0);
  return { rows, leakagePaise };
}

/** Batches expiring within `withinDays` (from purchase moves with `expiresOn`). */
export function expiringSoon<T extends { expiresOn?: string }>(batches: readonly T[], today: IsoDate, withinDays = 3): Array<T & { daysLeft: number }> {
  return batches
    .filter((b): b is T & { expiresOn: string } => !!b.expiresOn)
    .map((b) => ({ ...b, daysLeft: daysBetween(today, b.expiresOn) }))
    .filter((b) => b.daysLeft <= withinDays)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}
