/** Dates are ISO `YYYY-MM-DD` strings in IST; timestamps are ISO strings in UTC. */
export type IsoDate = string;

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function addDays(d: IsoDate, n: number): IsoDate {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** Today's date in India (UTC+5:30). */
export function todayIST(now: Date = new Date()): IsoDate {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

export function daysBetween(a: IsoDate, b: IsoDate): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** All dates of a month, for calendar grids. `month` is 1–12. */
export function monthDays(year: number, month: number): IsoDate[] {
  const n = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${year}-${String(month).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`);
}

/** 0 = Monday … 6 = Sunday (Indian calendars start on Monday). */
export function weekdayMon0(d: IsoDate): number {
  return (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7;
}
