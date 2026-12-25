import { addDays, daysBetween, weekdayMon0, type IsoDate } from './dates';
import { gstBreakup, type Paise } from './money';
import type { MealPlan } from './phase3';

// ── GST on room tariff ────────────────────────────────────────────────────
/**
 * GST on a room depends on the tariff per night. The rates and threshold are property settings
 * (defaults 5% up to ₹7,500, 18% above) because they change with GST council decisions.
 */
export function roomGstPercent(ratePaise: Paise, s: { lowPct: number; highPct: number; thresholdPaise: Paise }): number {
  return ratePaise <= s.thresholdPaise ? s.lowPct : s.highPct;
}

// ── Nightly rates ─────────────────────────────────────────────────────────
export interface RoomTypeRate {
  id: string;
  baseRatePaise: Paise;
  weekendRatePaise?: Paise | null;
  extraBedPaise: Paise;
}
export interface Season {
  name: string;
  fromDate: IsoDate;
  toDate: IsoDate;
  roomTypeId?: string | null;
  adjustPct: number;
  fixedRatePaise?: Paise | null;
}

/** Fri and Sat nights are weekend nights (guests check out Sat/Sun). */
export const isWeekendNight = (d: IsoDate) => {
  const w = weekdayMon0(d);
  return w === 4 || w === 5;
};

/** The rate for one night: season (fixed, else % on base/weekend) → weekend rate → base. */
export function nightlyRate(t: RoomTypeRate, night: IsoDate, seasons: readonly Season[]): { ratePaise: Paise; why: string } {
  const base = isWeekendNight(night) && t.weekendRatePaise ? t.weekendRatePaise : t.baseRatePaise;
  const baseWhy = isWeekendNight(night) && t.weekendRatePaise ? 'Weekend rate' : 'Base rate';
  // A season for this exact room type beats one for all types.
  const s = seasons
    .filter((x) => night >= x.fromDate && night <= x.toDate && (!x.roomTypeId || x.roomTypeId === t.id))
    .sort((a, b) => Number(!!b.roomTypeId) - Number(!!a.roomTypeId))[0];
  if (!s) return { ratePaise: base, why: baseWhy };
  if (s.fixedRatePaise) return { ratePaise: s.fixedRatePaise, why: s.name };
  return { ratePaise: roundTo50(base * (1 + s.adjustPct / 100)), why: `${s.name} ${s.adjustPct >= 0 ? '+' : ''}${s.adjustPct}%` };
}

const roundTo50 = (p: number) => Math.round(p / 5000) * 5000;

export interface StayQuoteInput {
  type: RoomTypeRate;
  checkIn: IsoDate;
  checkOut: IsoDate;
  seasons: readonly Season[];
  mealPlan: MealPlan;
  adults: number;
  extraBeds: number;
  mealPaise: { CP: Paise; MAP: Paise; AP: Paise };
  accountDiscountPct?: number;
}

/** Night-by-night quote for a stay, with meal plan and extra beds, and a corporate/agent discount. */
export function quoteStay(q: StayQuoteInput) {
  const n = daysBetween(q.checkIn, q.checkOut);
  const nights = Array.from({ length: Math.max(0, n) }, (_, i) => {
    const night = addDays(q.checkIn, i);
    const r = nightlyRate(q.type, night, q.seasons);
    const room = Math.round(r.ratePaise * (1 - (q.accountDiscountPct ?? 0) / 100));
    return { night, ratePaise: room, why: r.why };
  });
  const roomTotal = nights.reduce((s, x) => s + x.ratePaise, 0);
  const mealPer = q.mealPlan === 'EP' ? 0 : q.mealPaise[q.mealPlan];
  const mealTotal = mealPer * q.adults * nights.length;
  const extraBedTotal = q.type.extraBedPaise * q.extraBeds * nights.length;
  const avgRate = nights.length ? Math.round(roomTotal / nights.length) : 0;
  return { nights, roomTotalPaise: roomTotal, mealTotalPaise: mealTotal, extraBedTotalPaise: extraBedTotal, avgRatePaise: avgRate, subtotalPaise: roomTotal + mealTotal + extraBedTotal };
}

// ── Guest bill (folio) ────────────────────────────────────────────────────
export interface FolioLine {
  kind: string;
  description: string;
  amountPaise: Paise; // before GST; discounts are negative
  gstPercent: number;
}

/** Totals a folio: GST worked out per GST rate (as an invoice shows it), less payments. */
export function folioTotals(lines: readonly FolioLine[], payments: readonly { amountPaise: Paise }[]) {
  const byRate = new Map<number, number>();
  for (const l of lines) byRate.set(l.gstPercent, (byRate.get(l.gstPercent) ?? 0) + l.amountPaise);
  const taxes = [...byRate].filter(([, taxable]) => taxable > 0).map(([rate, taxable]) => ({ rate, taxablePaise: taxable, ...gstBreakup(taxable, rate) }));
  const taxable = lines.reduce((s, l) => s + l.amountPaise, 0);
  const gst = taxes.reduce((s, t) => s + t.total, 0);
  const paid = payments.reduce((s, p) => s + p.amountPaise, 0);
  return { taxablePaise: taxable, taxes, gstPaise: gst, totalPaise: taxable + gst, paidPaise: paid, balancePaise: taxable + gst - paid };
}

/** "INV/2026-27/0042" — Indian financial year runs April to March. */
export function invoiceNumber(seq: number, date: IsoDate, prefix = 'INV'): string {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const fy = m >= 4 ? y : y - 1;
  return `${prefix}/${fy}-${String((fy + 1) % 100).padStart(2, '0')}/${String(seq).padStart(4, '0')}`;
}

// ── Forecasts ─────────────────────────────────────────────────────────────
/**
 * Occupancy forecast per future night: rooms already booked, or the usual for that weekday
 * (mean of the last 8 same weekdays) blended with the same night last year — whichever is higher.
 */
export function occupancyForecast(p: {
  dates: readonly IsoDate[];
  onBooks: Record<IsoDate, number>;
  history: Record<IsoDate, number>; // rooms occupied on past nights
  rooms: number;
}) {
  return p.dates.map((d) => {
    const booked = p.onBooks[d] ?? 0;
    const same = Array.from({ length: 8 }, (_, i) => p.history[addDays(d, -7 * (i + 1))]).filter((x): x is number => x !== undefined);
    const usual = same.length ? same.reduce((s, x) => s + x, 0) / same.length : null;
    const lastYear = p.history[addDays(d, -364)];
    const pattern = usual === null ? (lastYear ?? null) : lastYear === undefined ? usual : 0.6 * usual + 0.4 * lastYear;
    const expected = Math.min(p.rooms, Math.max(booked, Math.round(pattern ?? 0)));
    const reasons = [`${booked} already booked`];
    if (usual !== null) reasons.push(`usually ${Math.round(usual)} on this weekday`);
    if (lastYear !== undefined) reasons.push(`${lastYear} same night last year`);
    return { date: d, booked, expected, rooms: p.rooms, occupancyPct: p.rooms ? Math.round((expected / p.rooms) * 100) : 0, reasons };
  });
}

/** Suggested room rate from forecast occupancy: busy nights up, quiet nights down, within 0.85×–1.3×, rounded to ₹50. */
export function roomRateSuggestion(baseRatePaise: Paise, occupancyPct: number, weekend: boolean) {
  let m = 1;
  const reasons: string[] = [];
  if (occupancyPct >= 90) { m += 0.15; reasons.push(`${occupancyPct}% full expected → +15%`); }
  else if (occupancyPct >= 75) { m += 0.08; reasons.push(`${occupancyPct}% full expected → +8%`); }
  else if (occupancyPct <= 35) { m -= 0.1; reasons.push(`only ${occupancyPct}% expected → −10% to fill rooms`); }
  if (weekend && occupancyPct >= 60) { m += 0.05; reasons.push('Weekend demand +5%'); }
  m = Math.min(1.3, Math.max(0.85, m));
  if (!reasons.length) reasons.push('Normal demand');
  return { multiplier: Math.round(m * 100) / 100, suggestedPaise: roundTo50(baseRatePaise * m), reasons };
}

/** People needed on a day from rooms, events and covers. Rules of thumb an owner can read. */
export function staffingSuggestion(p: { occupiedRooms: number; departures: number; eventGuests: number; expectedCovers: number }) {
  const housekeeping = p.occupiedRooms || p.departures ? Math.ceil((p.occupiedRooms + p.departures * 0.5) / 12) : 0;
  const service = Math.ceil(p.eventGuests / 15) + Math.ceil(p.expectedCovers / 40);
  const kitchen = p.eventGuests || p.expectedCovers ? Math.max(1, Math.ceil(p.eventGuests / 60) + Math.ceil(p.expectedCovers / 80)) : 0;
  const frontDesk = p.occupiedRooms ? (p.occupiedRooms > 40 ? 3 : 2) : 0;
  return {
    housekeeping, service, kitchen, frontDesk,
    reasons: [
      `Housekeeping: about 12 rooms per person (${p.occupiedRooms} occupied, ${p.departures} check-outs)`,
      `Service: 1 per 15 event guests + 1 per 40 restaurant covers`,
      `Kitchen: 1 per 60 event guests + 1 per 80 covers`,
      `Front desk: 2 per day, 3 when over 40 rooms are occupied`,
    ],
  };
}

/** No-show risk 0–100 from things known at booking time. */
export function noShowRisk(p: { leadDays: number; advancePaid: boolean; source: string; repeatGuest: boolean }) {
  let r = 15;
  const why: string[] = [];
  if (!p.advancePaid) { r += 30; why.push('No advance paid'); }
  if (p.leadDays > 30) { r += 10; why.push('Booked over a month ago'); }
  if (['ota', 'phone', 'whatsapp'].includes(p.source)) { r += 10; why.push(`Came by ${p.source}`); }
  if (p.repeatGuest) { r -= 15; why.push('Has stayed before'); }
  r = Math.max(0, Math.min(100, r));
  return { risk: r, level: r >= 50 ? 'high' : r >= 30 ? 'medium' : 'low', why };
}

/** "Sales down 18% vs the usual Tuesday" — compares today with the same weekday in the last 4 weeks. */
export function salesAlert(todayPaise: Paise, sameWeekdayPaise: readonly Paise[], label: string) {
  const usual = sameWeekdayPaise.filter((x) => x > 0);
  if (usual.length < 2) return null;
  const avg = usual.reduce((s, x) => s + x, 0) / usual.length;
  if (!avg) return null;
  const pct = Math.round(((todayPaise - avg) / avg) * 100);
  if (Math.abs(pct) < 15) return null;
  return { label, pct, usualPaise: Math.round(avg), tone: pct < 0 ? 'down' : 'up' } as const;
}

// ── Paste from Excel / Google Sheets ──────────────────────────────────────
/**
 * Cells copied from Excel or Sheets paste as tab-separated lines; a .csv opened as text is
 * comma-separated. Handles both, with quoted cells ("a, b") and doubled quotes.
 */
export function parseTable(text: string): string[][] {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim().length);
  if (!lines.length) return [];
  // Excel saves CSV with semicolons on some computers.
  const head = lines[0]!;
  const sep = head.includes('\t') ? '\t' : head.split(';').length > head.split(',').length ? ';' : ',';
  return lines.map((line) => {
    const out: string[] = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (q) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') q = false;
        else cur += ch;
      } else if (ch === '"' && cur === '') q = true;
      else if (ch === sep) { out.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    out.push(cur.trim());
    return out;
  });
}

/** Header names → column index, forgiving case, spaces and punctuation ("Room No." = "room_no"). */
export function headerIndex(header: readonly string[]): Record<string, number> {
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return Object.fromEntries(header.map((h, i) => [key(h), i]));
}

/** A date typed in Excel → YYYY-MM-DD. Reads 2025-04-01 and the Indian 01/04/2025, 1-4-25. Empty when it is no real date. */
export function readDate(v: string): string {
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(v.trim());
  const ind = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/.exec(v.trim());
  const [y, m, d] = iso ? [iso[1]!, iso[2]!, iso[3]!] : ind ? [ind[3]!.length === 2 ? `20${ind[3]}` : ind[3]!, ind[2]!, ind[1]!] : ['', '', ''];
  const out = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  const t = new Date(`${out}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === out ? out : '';
}
