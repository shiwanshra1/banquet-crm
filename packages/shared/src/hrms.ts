import { monthDays } from './dates';

export type PayType = 'monthly' | 'daily' | 'hourly';
export interface AttendanceDay {
  date: string;
  checkInAt: string;
  checkOutAt?: string;
  /** Minutes away between a morning and an evening shift. */
  breakMinutes?: number;
  status: 'present' | 'half_day' | 'leave' | 'absent';
  /** Approved paid leave (casual or sick). Only monthly staff are paid for it. */
  paidLeave?: boolean;
}

/** Leave kinds that keep a monthly salary whole. */
export const PAID_LEAVE: readonly string[] = ['casual', 'sick'];

/** Is this the same QR code still in front of the camera? `last.at` is when it was last seen, not when it first appeared. */
export const sameScan = (last: { code: string; at: number }, code: string, now: number, goneMs = 4000) => code === last.code && now - last.at < goneMs;

/** Hours between check-in and check-out (0 when not checked out), rounded to 0.1 h. */
export function hoursWorked(a: Pick<AttendanceDay, 'checkInAt' | 'checkOutAt' | 'breakMinutes'>): number {
  if (!a.checkOutAt) return 0;
  const h = (Date.parse(a.checkOutAt) - Date.parse(a.checkInAt)) / 3_600_000 - (a.breakMinutes ?? 0) / 60;
  return h > 0 ? Math.round(h * 10) / 10 : 0;
}

/**
 * One person's pay for a month. Monthly staff are paid for paid days out of `workDays` (default 26, the usual
 * Indian practice); a half day counts 0.5, and approved paid leave counts as a paid day. Daily staff get rate × days worked, hourly staff
 * rate × hours. `missingOut` counts days worked with no check-out, which pay an hourly worker nothing until HR fixes them.
 */
export function payFor(p: { payType: PayType; ratePaise: number; days: readonly AttendanceDay[]; workDays?: number }) {
  const workDays = p.workDays ?? 26;
  let paidDays = 0;
  let hours = 0;
  let present = 0;
  let half = 0;
  let leave = 0;
  let missingOut = 0;
  for (const d of p.days) {
    if (d.status === 'present') { paidDays += 1; present++; }
    else if (d.status === 'half_day') { paidDays += 0.5; half++; }
    else if (d.status === 'leave') { leave++; paidDays += d.paidLeave && p.payType === 'monthly' ? 1 : 0; }
    // Hours count only for days worked: a leave or absent mark carries no real times.
    if (d.status === 'present' || d.status === 'half_day') {
      hours += hoursWorked(d);
      if (!d.checkOutAt) missingOut++;
    }
  }
  hours = Math.round(hours * 10) / 10;
  const pay =
    p.payType === 'monthly' ? Math.round((p.ratePaise * Math.min(paidDays, workDays)) / workDays)
    : p.payType === 'daily' ? Math.round(p.ratePaise * paidDays)
    : Math.round(p.ratePaise * hours);
  return { present, halfDays: half, leave, paidDays, hours, missingOut, payPaise: pay };
}

/** Minutes after this much grace count as late. */
export const LATE_GRACE = 10;
const mins = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
/** How late someone came for a shift start ("09:00", India time). 0 when on time or within the grace. */
export function lateMinutes(checkInAt: string, shiftStart?: string | null): number {
  if (!shiftStart || !checkInAt) return 0;
  const ist = new Date(Date.parse(checkInAt) + 330 * 60_000);
  const late = ist.getUTCHours() * 60 + ist.getUTCMinutes() - mins(shiftStart);
  return late > LATE_GRACE ? late : 0;
}
/** Planned hours of a shift; an end at or before the start is the next morning. */
export function shiftHours(start: string, end: string): number {
  const m = mins(end) - mins(start);
  return (m <= 0 ? m + 1440 : m) / 60;
}

/** Month as YYYY-MM → its first and last date. */
export function monthRange(ym: string): { from: string; to: string } {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const d = monthDays(y, m);
  return { from: d[0]!, to: d[d.length - 1]! };
}

/** CSV with quoting, for payroll export (opens in Excel / Google Sheets). */
export function toCsv(rows: readonly (readonly (string | number)[])[]): string {
  const cell = (c: string | number) => {
    let s = String(c);
    // Text a guest typed must never run as a formula when the owner opens the file in Excel.
    if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(',')).join('\n');
}
