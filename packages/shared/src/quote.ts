import { gstBreakup, type Paise } from './money';
import type { Addon } from './models';

export interface QuoteInput {
  guests: number;
  platePaise: Paise;
  rentPaise?: Paise;
  addons: readonly Addon[];
  gstPercent: number;
  discountPaise?: Paise;
  interState?: boolean;
}

export function computeQuote(q: QuoteInput) {
  const plates = q.guests * q.platePaise;
  const addons = q.addons.reduce((s, a) => s + a.amountPaise, 0);
  const rent = q.rentPaise ?? 0;
  const discount = Math.min(q.discountPaise ?? 0, plates + addons + rent);
  const taxable = plates + addons + rent - discount;
  const gst = gstBreakup(taxable, q.gstPercent, q.interState);
  return { plates, addons, rent, discount, taxable, gst, total: taxable + gst.total };
}

/** Default schedule: 25% token on booking, 50% a week before, rest on the day. Sums exactly to total. */
export function defaultMilestones(total: Paise, eventDate: string, today: string) {
  const token = Math.round(total * 0.25);
  const pre = Math.round(total * 0.5);
  const week = new Date(`${eventDate}T00:00:00Z`);
  week.setUTCDate(week.getUTCDate() - 7);
  const preDate = week.toISOString().slice(0, 10);
  return [
    { label: 'Token advance', duePaise: token, dueDate: today },
    { label: 'Pre-event (50%)', duePaise: pre, dueDate: preDate < today ? today : preDate },
    { label: 'Final settlement', duePaise: total - token - pre, dueDate: eventDate },
  ];
}

export function balance(total: Paise, payments: readonly { amountPaise: Paise }[]) {
  const paid = payments.reduce((s, p) => s + p.amountPaise, 0);
  return { paid, due: Math.max(0, total - paid), overpaid: Math.max(0, paid - total) };
}
