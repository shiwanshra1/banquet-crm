/**
 * Small, explainable forecasting that runs inside the Worker (no paid ML service, no Python at runtime).
 * Every result carries plain-language reasons so an owner can trust or ignore it.
 */

/** Holt's linear exponential smoothing: level + trend. Returns the next `horizon` values (never below 0). */
export function holt(series: readonly number[], horizon: number, alpha = 0.4, beta = 0.2): number[] {
  if (!series.length) return Array(horizon).fill(0);
  let level = series[0]!;
  let trend = series.length > 1 ? series[1]! - series[0]! : 0;
  for (let i = 1; i < series.length; i++) {
    const prev = level;
    level = alpha * series[i]! + (1 - alpha) * (level + trend);
    trend = beta * (level - prev) + (1 - beta) * trend;
  }
  return Array.from({ length: horizon }, (_, h) => Math.max(0, Math.round((level + trend * (h + 1)) * 1000) / 1000));
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/**
 * Turnout: how many of the booked guests really come, learned per event type from past events that recorded
 * actual guests. Falls back to all events, then to 0.92 (typical Indian wedding no-show) when history is thin.
 */
export function turnoutModel(history: readonly { eventType: string; guests: number; actualGuests?: number | null }[]) {
  const done = history.filter((h) => h.guests > 0 && typeof h.actualGuests === 'number' && h.actualGuests >= 0);
  const all = done.map((h) => h.actualGuests! / h.guests);
  const byType: Record<string, { ratio: number; n: number }> = {};
  for (const t of new Set(done.map((h) => h.eventType))) {
    const r = done.filter((h) => h.eventType === t).map((h) => h.actualGuests! / h.guests);
    byType[t] = { ratio: median(r), n: r.length };
  }
  const overall = all.length ? { ratio: median(all), n: all.length } : { ratio: 0.92, n: 0 };
  return { byType, overall };
}

/** Plates to prepare: booked × learned ratio + a 3% safety margin, never above booked + 5%. */
export function predictPlates(guests: number, eventType: string, model: ReturnType<typeof turnoutModel>) {
  const t = model.byType[eventType];
  const use = t && t.n >= 3 ? t : model.overall;
  const expected = Math.round(guests * use.ratio);
  const plates = Math.min(Math.ceil(guests * 1.05), Math.ceil(expected * 1.03));
  const reasons = [
    use.n ? `${Math.round(use.ratio * 100)}% turned up at ${use.n} past ${t && use === t ? eventType : ''} events`.replace('  ', ' ') : 'No past events with actual counts yet — using 92%',
    'Plus 3% safety margin',
  ];
  return { expectedGuests: expected, plates, ratio: use.ratio, basedOn: use.n, reasons };
}

const WEEKEND = new Set([5, 6, 0]); // Fri, Sat, Sun

/**
 * Plate-rate suggestion for a date: base rate × demand. Demand comes from the venue's own history
 * (how busy that month usually is), the weekday, how full that date already is, and open enquiries for it.
 * Bounded to −10% … +25% so it never suggests anything wild.
 */
export function priceSuggestion(p: {
  date: string;
  basePlatePaise: number;
  /** Bookings per calendar month (1..12) over history. */
  bookingsByMonth: Record<number, number>;
  /** Share of slots already taken that day across halls, 0..1. */
  dayFill: number;
  /** Open leads asking for this date. */
  leadsForDate: number;
}) {
  const d = new Date(`${p.date}T00:00:00Z`);
  const month = d.getUTCMonth() + 1;
  const counts = Object.values(p.bookingsByMonth);
  const avg = counts.length ? counts.reduce((s, n) => s + n, 0) / 12 : 0;
  const reasons: string[] = [];
  let m = 1;
  if (avg > 0) {
    const idx = (p.bookingsByMonth[month] ?? 0) / avg;
    const adj = Math.max(-0.08, Math.min(0.12, (idx - 1) * 0.1));
    if (Math.abs(adj) >= 0.01) reasons.push(`${adj > 0 ? 'Busy' : 'Quiet'} month for you (${Math.round(idx * 100)}% of average)`);
    m += adj;
  }
  if (WEEKEND.has(d.getUTCDay())) { m += 0.05; reasons.push('Weekend'); }
  if (p.dayFill >= 0.5) { m += 0.05; reasons.push('Other halls already booked that day'); }
  if (p.leadsForDate >= 2) { m += 0.05; reasons.push(`${p.leadsForDate} families asking for this date`); }
  m = Math.max(0.9, Math.min(1.25, m));
  if (!reasons.length) reasons.push('Normal demand');
  const suggested = Math.round((p.basePlatePaise * m) / 5000) * 5000; // round to ₹50
  return { multiplier: Math.round(m * 100) / 100, suggestedPlatePaise: suggested, reasons };
}

/** Item demand for the next `days`: usual daily use (Holt over the last weeks) + what booked events need. */
export function itemDemand(dailyUse: readonly number[], reservedForEvents: number, days: number) {
  const f = holt(dailyUse, days);
  const usual = Math.round(f.reduce((s, x) => s + x, 0) * 1000) / 1000;
  return { usual, events: reservedForEvents, total: Math.round((usual + reservedForEvents) * 1000) / 1000 };
}
