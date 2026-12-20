import { monthDays } from './dates';

export type PayType = 'monthly' | 'daily' | 'hourly';
export interface AttendanceDay {
  date: string;
  checkInAt: string;
  checkOutAt?: string;
  status: 'present' | 'half_day' | 'leave' | 'absent';
}

/** Hours between check-in and check-out (0 when not checked out), rounded to 0.1 h. */
export function hoursWorked(a: Pick<AttendanceDay, 'checkInAt' | 'checkOutAt'>): number {
  if (!a.checkOutAt) return 0;
  const h = (Date.parse(a.checkOutAt) - Date.parse(a.checkInAt)) / 3_600_000;
  return h > 0 ? Math.round(h * 10) / 10 : 0;
}

/**
 * One person's pay for a month. Monthly staff are paid for paid days out of `workDays` (default 26, the usual
 * Indian practice); a half day counts 0.5, leave counts as paid only when `paidLeave` is true. Daily staff get
 * rate × paid days, hourly staff rate × hours.
 */
export function payFor(p: { payType: PayType; ratePaise: number; days: readonly AttendanceDay[]; workDays?: number; paidLeave?: boolean }) {
  const workDays = p.workDays ?? 26;
  let paidDays = 0;
  let hours = 0;
  let present = 0;
  let half = 0;
  let leave = 0;
  for (const d of p.days) {
    if (d.status === 'present') { paidDays += 1; present++; }
    else if (d.status === 'half_day') { paidDays += 0.5; half++; }
    else if (d.status === 'leave') { leave++; paidDays += p.paidLeave ? 1 : 0; }
    hours += hoursWorked(d);
  }
  hours = Math.round(hours * 10) / 10;
  const pay =
    p.payType === 'monthly' ? Math.round((p.ratePaise * Math.min(paidDays, workDays)) / workDays)
    : p.payType === 'daily' ? Math.round(p.ratePaise * paidDays)
    : Math.round(p.ratePaise * hours);
  return { present, halfDays: half, leave, paidDays, hours, payPaise: pay };
}

/** Month as YYYY-MM → its first and last date. */
export function monthRange(ym: string): { from: string; to: string } {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const d = monthDays(y, m);
  return { from: d[0]!, to: d[d.length - 1]! };
}

/** CSV with quoting, for payroll export (opens in Excel / Google Sheets). */
export function toCsv(rows: readonly (readonly (string | number)[])[]): string {
  return rows.map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c))).join(',')).join('\n');
}
