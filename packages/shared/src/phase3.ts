import { z } from 'zod';
import { ROLES } from './rbac';

const id = z.string().min(3).max(64);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');
const time = z.string().regex(/^\d{2}:\d{2}$/, 'Time must be HH:MM');
const paise = z.number().int().min(0).max(1e12);
const phone = z.string().trim().regex(/^[6-9]\d{9}$/, '10-digit Indian mobile number');
const optPhone = phone.optional().or(z.literal(''));

// ── Property profile & setup ──────────────────────────────────────────────
export const ProfileInput = z.object({
  legalName: z.string().trim().max(160).optional(),
  address: z.string().trim().max(300).optional(),
  state: z.string().trim().max(60).optional(),
  pincode: z.string().trim().regex(/^\d{6}$/, 'PIN code has 6 digits').optional().or(z.literal('')),
  email: z.string().trim().email('Enter a valid email').max(160).optional().or(z.literal('')),
  starRating: z.number().int().min(0).max(7).optional(),
  checkInTime: time.optional(),
  checkOutTime: time.optional(),
  discountLimitPct: z.number().min(0).max(100).optional(),
  pettyCashLimitPaise: paise.optional(),
  revenueTargetPaise: paise.optional(),
  roomGstLowPct: z.number().min(0).max(28).optional(),
  roomGstHighPct: z.number().min(0).max(28).optional(),
  roomGstThresholdPaise: paise.optional(),
  mealCpPaise: paise.optional(),
  mealMapPaise: paise.optional(),
  mealApPaise: paise.optional(),
  reviewUrl: z.string().trim().url('Enter a full link starting with https://').max(300).optional().or(z.literal('')),
});
export const SETUP_STEPS = ['profile', 'outlets', 'room_types', 'rooms', 'halls', 'departments', 'stock', 'team'] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];
export const SetupStepInput = z.object({ step: z.enum(SETUP_STEPS), done: z.boolean() });

// ── Outlets ───────────────────────────────────────────────────────────────
export const OUTLET_TYPES = ['rooms', 'restaurant', 'cafe', 'banquet', 'bar', 'room_service', 'spa', 'laundry', 'housekeeping'] as const;
export type OutletType = (typeof OUTLET_TYPES)[number];
export const OutletInput = z.object({
  name: z.string().trim().min(2).max(60),
  type: z.enum(OUTLET_TYPES),
  /** Another outlet's id, or "#0", "#1"… for one created in the same request. */
  sharesWith: z.string().min(2).max(64).optional().nullable(),
  monthlyTargetPaise: paise.default(0),
});
export const OutletUpdate = OutletInput.partial().extend({ active: z.boolean().optional() });
/** Outlets that keep food/drink stock of their own. */
export const STOCK_OUTLETS: readonly OutletType[] = ['restaurant', 'cafe', 'banquet', 'bar', 'room_service', 'housekeeping', 'spa', 'laundry'];

// ── Room types & floors ───────────────────────────────────────────────────
export const MEAL_PLANS = ['EP', 'CP', 'MAP', 'AP'] as const;
export type MealPlan = (typeof MEAL_PLANS)[number];
export const RoomTypeInput = z.object({
  name: z.string().trim().min(2).max(40),
  beds: z.string().trim().max(40).default(''),
  maxAdults: z.number().int().min(1).max(12).default(2),
  maxChildren: z.number().int().min(0).max(12).default(1),
  baseRatePaise: paise,
  weekendRatePaise: paise.optional().nullable(),
  extraBedPaise: paise.default(0),
  amenities: z.array(z.string().trim().min(1).max(40)).max(30).default([]),
});
export const RoomTypeUpdate = RoomTypeInput.partial().extend({ active: z.boolean().optional() });

/** "5 floors, 10 rooms each" → the app sends one entry per floor. */
export const FloorPlanInput = z.object({
  floors: z
    .array(
      z.object({
        floor: z.string().trim().min(1).max(10), // "1", "G", "2"
        rooms: z.array(z.object({ number: z.string().trim().min(1).max(10), roomTypeId: id })).min(1).max(200),
      }),
    )
    .min(1)
    .max(60),
});
export const RoomUpdate = z.object({ number: z.string().trim().min(1).max(10).optional(), roomTypeId: id.optional(), floor: z.string().max(10).optional(), active: z.boolean().optional() });

/** Numbering rule: floor 1 → 101, 102…; ground "G" → G01, G02…; basement "B" → B01… */
export function roomNumbers(floor: string, count: number, start = 1): string[] {
  const f = floor.trim().toUpperCase();
  return Array.from({ length: count }, (_, i) => {
    const n = start + i;
    return /^\d+$/.test(f) ? `${Number(f)}${String(n).padStart(2, '0')}` : `${f}${String(n).padStart(2, '0')}`;
  });
}

export const HK_STATUSES = ['clean', 'dirty', 'cleaning', 'inspected', 'out_of_order'] as const;
export type HkStatus = (typeof HK_STATUSES)[number];
export const HkInput = z.object({ status: z.enum(HK_STATUSES), note: z.string().max(200).default('') });

export const RateSeasonInput = z
  .object({
    name: z.string().trim().min(2).max(60),
    fromDate: isoDate,
    toDate: isoDate,
    roomTypeId: id.optional().nullable(),
    adjustPct: z.number().min(-90).max(300).default(0),
    fixedRatePaise: paise.optional().nullable(),
  })
  .refine((s) => s.toDate >= s.fromDate, { message: 'End date must be on or after the start', path: ['toDate'] });

export const AccountInput = z.object({
  kind: z.enum(['corporate', 'agent']),
  name: z.string().trim().min(2).max(120),
  contact: z.string().trim().max(120).default(''),
  phone: optPhone,
  gstin: z.string().trim().toUpperCase().regex(/^[0-9]{2}[A-Z0-9]{13}$/, 'GSTIN is 15 characters').optional().or(z.literal('')),
  discountPct: z.number().min(0).max(90).default(0),
  commissionPct: z.number().min(0).max(50).default(0),
  creditLimitPaise: paise.default(0),
});

export const STAY_SOURCES = ['walk_in', 'phone', 'whatsapp', 'website', 'ota', 'corporate', 'agent', 'banquet', 'repeat'] as const;
export const ID_TYPES = ['aadhaar', 'passport', 'driving_licence', 'voter_id', 'pan', 'other'] as const;
/** Phase 3 stay fields; extends the Phase 2 StayInput. */
export const StayExtra = z.object({
  mealPlan: z.enum(MEAL_PLANS).default('EP'),
  adults: z.number().int().min(1).max(12).default(1),
  children: z.number().int().min(0).max(12).default(0),
  extraBeds: z.number().int().min(0).max(4).default(0),
  accountId: id.optional(),
  source: z.enum(STAY_SOURCES).default('walk_in'),
  nationality: z.string().trim().max(40).default('Indian'),
  idType: z.enum(ID_TYPES).optional(),
  idNumber: z.string().trim().max(40).optional(),
  address: z.string().trim().max(300).optional(),
});
export const GuestDetailsInput = StayExtra.partial().extend({ formCDone: z.boolean().optional() });

export const FOLIO_KINDS = ['restaurant', 'cafe', 'room_service', 'laundry', 'minibar', 'extra_bed', 'other', 'discount'] as const;
export const FolioChargeInput = z.object({
  kind: z.enum(FOLIO_KINDS),
  description: z.string().trim().min(2).max(120),
  amountPaise: z.number().int().min(-1e10).max(1e10).refine((n) => n !== 0, 'Amount cannot be 0'),
  gstPercent: z.number().min(0).max(28).default(5),
});
export const FolioPaymentInput = z.object({ amountPaise: z.number().int().min(1).max(1e11), method: z.enum(['cash', 'upi', 'card', 'bank', 'credit']), reference: z.string().max(80).default(''), /** Money given back to the guest. Needs a manager. */ refund: z.boolean().default(false) });
/** Extend, shorten or move a stay. Leave out what does not change. */
export const StayChangeInput = z.object({ roomId: id.optional(), checkIn: isoDate.optional(), checkOut: isoDate.optional(), ratePaise: paise.optional() });

// ── Team & joining ────────────────────────────────────────────────────────
export const JOINABLE_ROLES = ROLES.filter((r) => r !== 'owner');
export const JoinRequestInput = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6,8}$/, 'The property code has 6–8 letters/numbers'),
  role: z.enum(JOINABLE_ROLES as unknown as [string, ...string[]]),
  department: z.string().trim().max(40).optional(),
  note: z.string().trim().max(200).default(''),
});
export const DecideJoinInput = z.object({
  approve: z.boolean(),
  role: z.enum(ROLES).optional(),
  outlets: z.array(id).max(30).nullable().optional(),
  perms: z.array(z.string()).max(40).nullable().optional(),
  department: z.string().trim().max(40).optional(),
});
export const PreapproveInput = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  role: z.enum(JOINABLE_ROLES as unknown as [string, ...string[]]),
  department: z.string().trim().max(40).optional(),
  outlets: z.array(id).max(30).nullable().optional(),
});
export const MemberUpdate = z.object({
  role: z.enum(ROLES).optional(),
  outlets: z.array(id).max(30).nullable().optional(),
  perms: z.array(z.string()).max(40).nullable().optional(),
  department: z.string().trim().max(40).optional(),
});

export const DEPARTMENTS = ['front_desk', 'housekeeping', 'kitchen', 'service', 'banquet', 'maintenance', 'security', 'store', 'accounts', 'management', 'other'] as const;
export const StaffExtra = z.object({
  department: z.string().trim().max(40).optional(),
  outletId: id.optional().nullable(),
  assignment: z.string().trim().max(120).optional(),
});
export const PinInput = z.object({ pin: z.string().regex(/^\d{4}$/, 'PIN is 4 digits') });
export const LeaveInput = z
  .object({ staffId: id.optional(), fromDate: isoDate, toDate: isoDate, kind: z.enum(['casual', 'sick', 'unpaid', 'other']).default('casual'), reason: z.string().max(200).default('') })
  .refine((l) => l.toDate >= l.fromDate, { message: 'End date must be on or after the start', path: ['toDate'] });
export const AdvanceInput = z.object({ staffId: id, amountPaise: z.number().int().min(100).max(1e9), deductMonth: z.string().regex(/^\d{4}-\d{2}$/, 'Month is YYYY-MM'), note: z.string().max(200).default('') });
export const HandoverInput = z.object({ department: z.string().trim().max(40).default(''), note: z.string().trim().min(2).max(1000), cashPaise: paise.optional() });

// ── Enquiry & call log ────────────────────────────────────────────────────
export const ENQUIRY_CHANNELS = ['call_in', 'call_out', 'walk_in', 'whatsapp', 'instagram', 'website', 'google', 'justdial', 'ota', 'email', 'referral'] as const;
export const ENQUIRY_PURPOSES = ['room', 'wedding', 'party', 'corporate_event', 'restaurant', 'cafe', 'room_service', 'complaint', 'job', 'vendor', 'other'] as const;
export const ENQUIRY_OUTCOMES = ['booked', 'follow_up', 'price_check', 'unavailable', 'too_expensive', 'wrong_number', 'complaint', 'info_given', 'other'] as const;
export type EnquiryPurpose = (typeof ENQUIRY_PURPOSES)[number];
export type EnquiryOutcome = (typeof ENQUIRY_OUTCOMES)[number];
/** Purposes that are sales opportunities (count toward conversion). */
export const SALES_PURPOSES: readonly EnquiryPurpose[] = ['room', 'wedding', 'party', 'corporate_event', 'restaurant', 'cafe', 'room_service'];
/** Event enquiries go into the banquet lead pipeline. */
export const EVENT_PURPOSES: readonly EnquiryPurpose[] = ['wedding', 'party', 'corporate_event'];
export const EnquiryInput = z.object({
  channel: z.enum(ENQUIRY_CHANNELS),
  purpose: z.enum(ENQUIRY_PURPOSES),
  outcome: z.enum(ENQUIRY_OUTCOMES),
  name: z.string().trim().max(120).default(''),
  phone: optPhone,
  forDate: isoDate.optional(),
  forDateEnd: isoDate.optional(),
  partySize: z.number().int().min(1).max(10000).optional(),
  roomsWanted: z.number().int().min(1).max(500).optional(),
  budgetPaise: paise.optional(),
  competitorNote: z.string().trim().max(200).default(''),
  note: z.string().trim().max(1000).default(''),
  followUpOn: isoDate.optional(),
  assignedUid: z.string().max(128).optional(),
  /** Create a banquet lead right away for event enquiries. */
  makeLead: z.boolean().default(false),
});
export const EnquiryUpdate = z.object({
  outcome: z.enum(ENQUIRY_OUTCOMES).optional(),
  note: z.string().trim().max(1000).optional(),
  followUpOn: isoDate.nullable().optional(),
  assignedUid: z.string().max(128).nullable().optional(),
  status: z.enum(['open', 'closed']).optional(),
});
export const VoidInput = z.object({ reason: z.string().trim().min(3).max(200) });

// ── Outlet stock ──────────────────────────────────────────────────────────
/** Main store is `null`; anything else is an outlet id. */
export const TransferInput = z
  .object({
    from: id.nullable(),
    to: id.nullable(),
    lines: z.array(z.object({ itemId: id, qty: z.number().positive().max(1e6) })).min(1).max(100),
    note: z.string().max(200).default(''),
  })
  .refine((t) => t.from !== t.to, { message: 'Pick two different places', path: ['to'] });

// ── Tickets, approvals, expenses, gate, feedback ──────────────────────────
export const TICKET_KINDS = ['maintenance', 'complaint', 'incident', 'lost_found'] as const;
export const TicketInput = z.object({
  kind: z.enum(TICKET_KINDS),
  title: z.string().trim().min(3).max(120),
  detail: z.string().trim().max(1000).default(''),
  roomId: id.optional(),
  outletId: id.optional(),
  location: z.string().trim().max(80).default(''),
  priority: z.enum(['low', 'normal', 'urgent']).default('normal'),
  assignedStaffId: id.optional(),
  blockRoom: z.boolean().default(false),
});
export const TicketUpdate = z.object({
  status: z.enum(['open', 'in_progress', 'done', 'cancelled']).optional(),
  assignedStaffId: id.nullable().optional(),
  resolution: z.string().trim().max(500).optional(),
  priority: z.enum(['low', 'normal', 'urgent']).optional(),
});
export const DecideInput = z.object({ approve: z.boolean(), note: z.string().trim().max(200).default('') });
export const EXPENSE_CATEGORIES = ['groceries', 'repairs', 'transport', 'cleaning', 'stationery', 'utilities', 'staff_welfare', 'marketing', 'other'] as const;
export const ExpenseInput = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  amountPaise: z.number().int().min(100).max(1e10),
  paidTo: z.string().trim().max(120).default(''),
  note: z.string().trim().max(300).default(''),
  method: z.enum(['cash', 'upi', 'card', 'bank']).default('cash'),
  outletId: id.optional(),
  spentOn: isoDate.optional(),
});
export const GATE_KINDS = ['visitor', 'vendor', 'delivery', 'contractor', 'interview', 'other'] as const;
export const GateInput = z.object({ kind: z.enum(GATE_KINDS), name: z.string().trim().min(2).max(120), phone: optPhone, purpose: z.string().trim().max(200).default(''), meeting: z.string().trim().max(120).default('') });
export const FeedbackInput = z.object({ rating: z.number().int().min(1).max(5), comment: z.string().trim().max(1000).default(''), phone: optPhone, about: z.enum(['stay', 'restaurant', 'cafe', 'event', 'other']).default('other') });
export const DayCloseInput = z.object({ cashCountedPaise: paise.optional(), note: z.string().trim().max(500).default(''), markNoShows: z.boolean().default(true) });

// ── AI connector ──────────────────────────────────────────────────────────
export const AiSettingsInput = z.object({ enabled: z.boolean().optional(), sharePersonal: z.boolean().optional() });
export const AiKeyInput = z.object({ name: z.string().trim().min(2).max(40).default('Claude / ChatGPT') });
