import { daysBetween, formatINR, formatINRShort, todayIST, type IsoDate } from '@atithi/shared';

export { formatINR, formatINRShort };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Sat, 14 Feb" (+ year when not this year). */
export function dateLabel(d: IsoDate, withYear = false): string {
  const t = new Date(`${d}T00:00:00Z`);
  const y = t.getUTCFullYear();
  const showYear = withYear || String(y) !== todayIST().slice(0, 4);
  return `${DAYS[t.getUTCDay()]}, ${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}${showYear ? ` ${y}` : ''}`;
}

export const monthLabel = (year: number, month: number) => `${MONTHS[month - 1]} ${year}`;

/** Some lines from the server carry plain dates (2026-12-28) or months (2027-01). Show them the way the rest of the app does. */
export const readable = (text: string) => text.replace(/\d{4}-\d{2}-\d{2}/g, (d) => dateLabel(d as IsoDate)).replace(/\b(20\d{2})-(0[1-9]|1[0-2])\b/g, (_, y: string, m: string) => `${MONTHS[Number(m) - 1]} ${y}`);

/** "1 bill", "3 bills". */
export const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** "Today", "Tomorrow", "in 5 days", "3 days ago". */
export function relDay(d: IsoDate): string {
  const n = daysBetween(todayIST(), d);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

/** Time left on a hold: "18 h left", "2 days left", "expired". */
export function timeLeft(iso: string): string {
  const ms = Date.parse(iso) - Date.now();
  if (ms <= 0) return 'expired';
  const h = Math.floor(ms / 3_600_000);
  return h >= 48 ? `${Math.floor(h / 24)} days left` : h >= 1 ? `${h} h left` : `${Math.max(1, Math.floor(ms / 60_000))} min left`;
}

export const SLOT_LABEL: Record<string, string> = { morning: 'Morning', evening: 'Evening', full_day: 'Full day' };
export const STATUS_LABEL: Record<string, string> = { hold: 'On hold', confirmed: 'Confirmed', completed: 'Completed', cancelled: 'Cancelled', free: 'Free' };
export const EVENT_LABEL: Record<string, string> = { stay: 'Stay', wedding: 'Wedding', reception: 'Reception', engagement: 'Engagement', birthday: 'Birthday', corporate: 'Corporate', kitty_party: 'Kitty party', religious: 'Puja / religious', other: 'Other' };
export const SOURCE_LABEL: Record<string, string> = { airbnb: 'Airbnb', booking_com: 'Booking.com', walk_in: 'Walk-in', phone: 'Phone', whatsapp: 'WhatsApp', instagram: 'Instagram', website: 'Website', wedmegood: 'WedMeGood', justdial: 'Justdial', corporate: 'Corporate', referral: 'Referral' };
export const STAGE_LABEL: Record<string, string> = { new: 'New', contacted: 'Contacted', site_visit: 'Site visit', tasting: 'Tasting', hold: 'On hold', won: 'Won', lost: 'Lost' };
export const UNIT_LABEL: Record<string, string> = { kg: 'kg', g: 'g', l: 'L', ml: 'ml', pcs: 'pcs', packet: 'pkt', bottle: 'btl', box: 'box', dozen: 'dozen' };

/** "12.5 kg" with at most 2 decimals. */
export const qty = (n: number, unit: string) => `${Number(n.toFixed(2))} ${UNIT_LABEL[unit] ?? unit}`;

/** Rupees typed by a person ("1,20,000" or "1200.50") → paise, or undefined. */
export function rupeesToPaise(s: string): number | undefined {
  const n = Number(s.replace(/[,₹\s]/g, ''));
  return Number.isFinite(n) && s.trim() !== '' ? Math.round(n * 100) : undefined;
}
export const paiseToInput = (p?: number) => (p === undefined ? '' : String(p / 100));

export const greeting = () => {
  const h = new Date(Date.now() + 330 * 60_000).getUTCHours();
  return h < 12 ? 'greet.morning' : h < 17 ? 'greet.afternoon' : 'greet.evening';
};
