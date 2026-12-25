import { z } from 'zod';
import { DIETS } from './models';

const id = z.string().min(3).max(64);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');
const time = z.string().regex(/^\d{2}:\d{2}$/, 'Time must be HH:MM');
const paise = z.number().int().min(0).max(1e12);
const phone = z.string().trim().regex(/^[6-9]\d{9}$/, '10-digit Indian mobile number');

// ── HRMS ──────────────────────────────────────────────────────────────────
export const PAY_TYPES = ['monthly', 'daily', 'hourly'] as const;
export const StaffInput = z.object({
  name: z.string().trim().min(2).max(120),
  phone: phone.optional().or(z.literal('')),
  title: z.string().trim().max(60).default(''),
  payType: z.enum(PAY_TYPES),
  ratePaise: paise,
  joinedOn: isoDate.optional(),
  uid: z.string().max(128).optional(),
});
export const StaffUpdate = StaffInput.partial().extend({ active: z.boolean().optional() });
export const ShiftInput = z.object({ staffId: id, date: isoDate, startTime: time, endTime: time, bookingId: id.optional(), roleNote: z.string().max(80).default('') });
export const ATTENDANCE_STATUSES = ['present', 'half_day', 'leave', 'absent'] as const;
/** `inTime`/`outTime` (IST) correct a missed check-in or check-out. An out time earlier than the in time means the next morning. */
export const MarkInput = z.object({ staffId: id, date: isoDate, status: z.enum(ATTENDANCE_STATUSES), note: z.string().max(200).default(''), inTime: time.optional(), outTime: time.optional() });
/** `want` says what the person meant to do, so a second tap can never check them out by accident. */
export const CheckInInput = z.object({ code: z.string().regex(/^\d{6}$/, 'The code has 6 digits'), want: z.enum(['in', 'out']).optional() });
/** A staff QR code read by the camera at the entrance. */
export const ScanInput = z.object({ code: z.string().trim().min(5).max(200) });
export const TaskInput = z.object({ title: z.string().trim().min(2).max(200), bookingId: id.optional(), staffId: id.optional(), dueDate: isoDate.optional() });

// ── Cafe ──────────────────────────────────────────────────────────────────
export const TableInput = z.object({ name: z.string().trim().min(1).max(30), seats: z.number().int().min(1).max(50).default(4), zone: z.string().max(40).default(''), outletId: id.optional() });
export const MenuItemInput = z.object({
  name: z.string().trim().min(2).max(80),
  category: z.string().trim().min(2).max(40).default('other'),
  pricePaise: paise,
  diet: z.enum(DIETS).default('veg'),
  /** Sold only at this outlet; leave out to sell everywhere. */
  outletId: id.optional().nullable(),
  lines: z.array(z.object({ itemId: id, qty: z.number().positive().max(100) })).max(50).default([]),
});
export const OpenOrderInput = z.object({ tableId: id.optional(), outletId: id.optional(), stayId: id.optional(), guestName: z.string().max(120).default(''), guestPhone: phone.optional().or(z.literal('')) });
export const OrderLinesInput = z.object({ lines: z.array(z.object({ menuItemId: id, qty: z.number().int().min(1).max(100), note: z.string().max(120).default('') })).min(1).max(100) });
/** `expectedSubtotalPaise` is the subtotal the cashier was shown. */
export const PayOrderInput = z.object({
  /** The guest paid in parts, e.g. half cash and half UPI. Must add up to the bill. */
  split: z.array(z.object({ method: z.enum(['upi', 'cash', 'card']), amountPaise: paise })).min(2).max(6).optional(),
  expectedSubtotalPaise: z.number().int().optional(), method: z.enum(['upi', 'cash', 'card']), discountPaise: paise.default(0), guestPhone: phone.optional().or(z.literal('')) });

// ── Hotel ─────────────────────────────────────────────────────────────────
export const RoomInput = z.object({ number: z.string().trim().min(1).max(10), type: z.string().trim().max(30).default('standard'), ratePaise: paise, floor: z.string().max(10).default('') });
export const StayInput = z
  .object({
    roomId: id,
    bookingId: id.optional(),
    guestName: z.string().trim().min(2).max(120),
    guestPhone: phone.optional().or(z.literal('')),
    checkIn: isoDate,
    checkOut: isoDate,
    ratePaise: paise.optional(),
    /** Leave out to use the property's room GST slab for the nightly rate. */
    gstPercent: z.number().min(0).max(28).optional(),
  })
  .refine((s) => s.checkOut > s.checkIn, { message: 'Check-out must be after check-in', path: ['checkOut'] });
