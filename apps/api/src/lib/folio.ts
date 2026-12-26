import { daysBetween, folioTotals, gstBreakup, todayIST, type FolioLine, type MealPlan } from '@atithi/shared';
import { all, first } from './db';
import { notFound } from './errors';

type BillLine = FolioLine & { id?: string; at?: string };

export function stayOut(s: Record<string, unknown>) {
  const n = daysBetween(String(s.check_in), String(s.check_out));
  const taxable = n * Number(s.rate_paise);
  const gst = gstBreakup(taxable, Number(s.gst_percent));
  return {
    id: s.id, roomId: s.room_id, roomNumber: s.room_number, bookingId: s.booking_id ?? undefined, bookingTitle: s.booking_title ?? undefined,
    guestName: s.guest_name, guestPhone: s.guest_phone ?? '', checkIn: s.check_in, checkOut: s.check_out, nights: n,
    ratePaise: s.rate_paise, gstPercent: s.gst_percent, status: s.status, totalPaise: taxable + gst.total, gst,
    mealPlan: s.meal_plan ?? 'EP', adults: s.adults ?? 1, children: s.children ?? 0, extraBeds: s.extra_beds ?? 0, source: s.source ?? 'walk_in',
    nationality: s.nationality ?? 'Indian', idType: s.id_type ?? undefined, idNumber: s.id_number ?? undefined, address: s.address ?? undefined,
    formCDone: s.form_c_done === 1, accountId: s.account_id ?? undefined, accountName: s.account_name ?? undefined, roomType: s.room_type_name ?? s.room_type ?? undefined,
    overdue: s.status === 'in' && String(s.check_out) < todayIST(), leftOwingPaise: Number(s.left_owing_paise ?? 0),
    cancelReason: s.cancel_reason ?? undefined, invoiceNo: s.invoice_no ?? undefined, checkedInAt: s.checked_in_at ?? undefined, checkedOutAt: s.checked_out_at ?? undefined,
  };
}

export const STAY_SELECT = `SELECT s.*, r.number AS room_number, r.type AS room_type, t.name AS room_type_name, t.extra_bed_paise, a.name AS account_name, b.title AS booking_title FROM stays s JOIN rooms r ON r.id = s.room_id LEFT JOIN room_types t ON t.id = r.room_type_id LEFT JOIN accounts a ON a.id = s.account_id LEFT JOIN bookings b ON b.id = s.booking_id`;
/**
 * The room bill. `until` prices the stay as if the guest left on that date (used to check the balance before
 * check-out). After check-out the lines saved with the invoice are used, so a price change cannot rewrite it.
 */
export async function folio(db: D1Database, orgId: string, stayId: string, until?: string, ratePaise?: number) {
  const row = await first<Record<string, unknown>>(db, `${STAY_SELECT} WHERE s.id = ? AND s.org_id = ?`, stayId, orgId);
  if (!row) throw notFound('Stay');
  if (until) row.check_out = until;
  if (ratePaise !== undefined) row.rate_paise = ratePaise;
  const stay = stayOut(row);
  const org = await first<Record<string, unknown>>(db, 'SELECT name, legal_name, address, city, state, pincode, gstin, phone, email, meal_cp_paise, meal_map_paise, meal_ap_paise FROM orgs WHERE id = ?', orgId);
  const n = Number(stay.nights);
  const charges = await all<{ id: string; kind: string; description: string; amount_paise: number; gst_percent: number; created_at: string }>(db, 'SELECT id, kind, description, amount_paise, gst_percent, created_at FROM folio_charges WHERE stay_id = ? AND voided_reason IS NULL ORDER BY created_at', stayId);
  const saved = row.status === 'out' && row.bill_json ? (JSON.parse(String(row.bill_json)) as BillLine[]) : null;
  let lines: BillLine[] = [
    { kind: 'room', description: `Room ${String(stay.roomNumber)} · ${n} night${n > 1 ? 's' : ''} × ₹${Number(stay.ratePaise) / 100}`, amountPaise: n * Number(stay.ratePaise), gstPercent: Number(stay.gstPercent) },
  ];
  const plan = String(stay.mealPlan) as MealPlan;
  const meal = plan === 'EP' ? 0 : Number(org?.[`meal_${plan.toLowerCase()}_paise`] ?? 0);
  if (meal) lines.push({ kind: 'meals', description: `Meal plan ${plan} · ${String(stay.adults)} adult × ${n} night`, amountPaise: meal * Number(stay.adults) * n, gstPercent: 5 });
  // Extra beds are charged by themselves, unless the desk already added them by hand.
  const bed = Number(row.extra_bed_paise ?? 0);
  if (bed && Number(stay.extraBeds) && !charges.some((ch) => ch.kind === 'extra_bed')) lines.push({ kind: 'extra_bed', description: `Extra bed × ${String(stay.extraBeds)} · ${n} night${n > 1 ? 's' : ''}`, amountPaise: bed * Number(stay.extraBeds) * n, gstPercent: Number(stay.gstPercent) });
  for (const ch of charges) lines.push({ id: ch.id, kind: ch.kind, description: ch.description, amountPaise: ch.amount_paise, gstPercent: ch.gst_percent, at: ch.created_at });
  if (saved) lines = saved;
  const payments = await all<{ id: string; amount_paise: number; method: string; reference: string; created_at: string }>(db, 'SELECT id, amount_paise, method, reference, created_at FROM folio_payments WHERE stay_id = ? ORDER BY created_at', stayId);
  const totals = folioTotals(lines, payments.map((p) => ({ amountPaise: p.amount_paise })));
  return {
    stay, lines, totals,
    payments: payments.map((p) => ({ id: p.id, amountPaise: p.amount_paise, method: p.method, reference: p.reference, at: p.created_at })),
    property: { name: org?.name, legalName: org?.legal_name ?? '', address: [org?.address, org?.city, org?.state, org?.pincode].filter(Boolean).join(', '), gstin: org?.gstin ?? '', phone: org?.phone ?? '', email: org?.email ?? '' },
  };
}
