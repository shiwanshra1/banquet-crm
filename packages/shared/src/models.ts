import { z } from 'zod';
import { ISO_DATE } from './dates';
import { ROLES } from './rbac';

const id = z.string().min(1).max(64);
const isoDate = z.string().regex(ISO_DATE, 'Use YYYY-MM-DD');
const paise = z.number().int().min(0).max(1e13);
const phone = z.string().trim().regex(/^\+?[0-9 -]{7,16}$/, 'Enter a valid phone number');

// ── Property / org ─────────────────────────────────────────────────────────
export const VENUE_TYPES = ['banquet', 'cafe', 'hotel', 'unified', 'airbnb'] as const;
export type VenueType = (typeof VENUE_TYPES)[number];

export const OrgInput = z.object({
  name: z.string().trim().min(2).max(120),
  venueType: z.enum(VENUE_TYPES),
  city: z.string().trim().min(2).max(80),
  phone: phone.optional(),
  gstin: z.string().trim().toUpperCase().regex(/^[0-9]{2}[A-Z0-9]{13}$/, 'GSTIN is 15 characters').optional().or(z.literal('')),
  gstPercent: z.number().min(0).max(28).default(18),
  upiId: z.string().trim().regex(/^[\w.-]{2,}@[a-zA-Z]{2,}$/, 'UPI ID looks like name@bank').optional().or(z.literal('')),
  holdHours: z.number().int().min(1).max(720).default(72),
});
export type OrgInput = z.infer<typeof OrgInput>;
export type Org = OrgInput & { id: string; createdAt: string };

export const RoleSchema = z.enum(ROLES);
export const InviteInput = z.object({ role: RoleSchema.exclude(['owner']) });
export const JoinInput = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6}$/, 'Code is 6 letters/numbers') });

export const ConsentInput = z.object({
  version: z.string().min(1).max(20),
  essential: z.literal(true),
  marketing: z.boolean(),
  analytics: z.boolean(),
});

// ── Spaces (halls, lawns, cafe zones, room blocks) ─────────────────────────
export const SPACE_TYPES = ['hall', 'lawn', 'terrace', 'cafe_zone', 'room_block'] as const;
export const SpaceBase = z.object({
    name: z.string().trim().min(2).max(80),
    type: z.enum(SPACE_TYPES),
    capacityMin: z.number().int().min(0).max(50000),
    capacityMax: z.number().int().min(1).max(50000),
    basePlatePaise: paise,
  rentPaise: paise.default(0),
});
export const SpaceInput = SpaceBase.refine((s) => s.capacityMax >= s.capacityMin, { message: 'Max capacity must be ≥ min', path: ['capacityMax'] });
export type SpaceInput = z.infer<typeof SpaceInput>;
export type Space = SpaceInput & { id: string; orgId: string; active: boolean };

// ── Leads ──────────────────────────────────────────────────────────────────
export const LEAD_SOURCES = ['walk_in', 'phone', 'whatsapp', 'instagram', 'website', 'wedmegood', 'justdial', 'corporate', 'referral'] as const;
export const EVENT_TYPES = ['wedding', 'reception', 'engagement', 'birthday', 'corporate', 'kitty_party', 'religious', 'other'] as const;
export const LEAD_STAGES = ['new', 'contacted', 'site_visit', 'tasting', 'hold', 'won', 'lost'] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];
export const SLOTS = ['morning', 'evening', 'full_day'] as const;
export type Slot = (typeof SLOTS)[number];

/** Airbnb properties: guests asking for a stay, and the sites they come from. Not offered to other properties. */
export const HOME_LEAD_SOURCES = ['airbnb', 'booking_com', 'whatsapp', 'phone', 'instagram', 'website', 'referral'] as const;

export const LeadInput = z.object({
  name: z.string().trim().min(2).max(120),
  phone,
  source: z.enum([...LEAD_SOURCES, 'airbnb', 'booking_com']),
  eventType: z.enum([...EVENT_TYPES, 'stay']),
  eventDate: isoDate.optional(),
  slot: z.enum(SLOTS).optional(),
  spaceId: id.optional(),
  guests: z.number().int().min(1).max(50000).optional(),
  budgetPaise: paise.optional(),
  dateFlexible: z.boolean().default(false),
  notes: z.string().max(2000).default(''),
});
export type LeadInput = z.infer<typeof LeadInput>;

export const LeadUpdate = LeadInput.partial().extend({
  stage: z.enum(LEAD_STAGES).optional(),
  lostReason: z.string().max(200).optional(),
});
export type Lead = LeadInput & {
  id: string;
  orgId: string;
  stage: LeadStage;
  lostReason?: string;
  firstResponseMinutes?: number;
  siteVisitDone: boolean;
  createdAt: string;
  updatedAt: string;
};

// ── Bookings ───────────────────────────────────────────────────────────────
export const BOOKING_STATUSES = ['hold', 'confirmed', 'completed', 'cancelled'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const AddonInput = z.object({ label: z.string().trim().min(1).max(80), amountPaise: paise });
export type Addon = z.infer<typeof AddonInput>;

export const BookingInput = z.object({
  leadId: id.optional(),
  spaceId: id,
  date: isoDate,
  slot: z.enum(SLOTS),
  status: z.enum(['hold', 'confirmed']),
  title: z.string().trim().min(2).max(120),
  clientName: z.string().trim().min(2).max(120),
  clientPhone: phone,
  eventType: z.enum(EVENT_TYPES),
  guests: z.number().int().min(1).max(50000),
  platePaise: paise,
  packageId: id.optional(),
  addons: z.array(AddonInput).max(20).default([]),
  gstPercent: z.number().min(0).max(28),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  notes: z.string().max(4000).default(''),
});
export type BookingInput = z.infer<typeof BookingInput>;

export const BookingUpdate = z.object({
  status: z.enum(BOOKING_STATUSES).optional(),
  guests: z.number().int().min(1).max(50000).optional(),
  actualGuests: z.number().int().min(0).max(50000).optional(),
  platePaise: paise.optional(),
  packageId: id.nullable().optional(),
  addons: z.array(AddonInput).max(20).optional(),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  notes: z.string().max(4000).optional(),
  beoNotes: z.string().max(4000).optional(),
  cancelReason: z.string().trim().max(200).optional(),
});

export type Booking = Omit<BookingInput, 'status'> & {
  id: string;
  orgId: string;
  status: BookingStatus;
  holdExpiresAt?: string;
  actualGuests?: number;
  beoNotes: string;
  createdAt: string;
};

export const MilestoneInput = z.object({
  label: z.string().trim().min(1).max(60),
  duePaise: paise,
  dueDate: isoDate.optional(),
});
export const PaymentInput = z.object({
  milestoneId: id.optional(),
  amountPaise: paise.refine((n) => n > 0, 'Amount must be more than 0'),
  method: z.enum(['upi', 'cash', 'card', 'bank', 'cheque']),
  reference: z.string().max(80).default(''),
  paidOn: isoDate,
  /** Money given back to the client. Needs a manager. */
  refund: z.boolean().default(false),
});
/** Move an event to another date, time or hall. */
export const BookingMoveInput = z.object({ date: isoDate.optional(), slot: z.enum(SLOTS).optional(), spaceId: id.optional() });
export type Milestone = z.infer<typeof MilestoneInput> & { id: string; bookingId: string; paidPaise: number };

// ── Event guests ───────────────────────────────────────────────────────────
export const DIETS = ['veg', 'non_veg', 'jain', 'vegan'] as const;
export const GuestInput = z.object({
  name: z.string().trim().min(1).max(120),
  phone: phone.optional().or(z.literal('')),
  side: z.enum(['host', 'bride', 'groom', 'company', 'other']).default('host'),
  diet: z.enum(DIETS).default('veg'),
  partySize: z.number().int().min(1).max(50).default(1),
  table: z.string().max(20).default(''),
  vip: z.boolean().default(false),
  rsvp: z.enum(['pending', 'yes', 'no']).default('pending'),
});
export type GuestInput = z.infer<typeof GuestInput>;
export type EventGuest = GuestInput & { id: string; bookingId: string; checkedInAt?: string };

// ── Inventory ──────────────────────────────────────────────────────────────
export const UNITS = ['kg', 'g', 'l', 'ml', 'pcs', 'packet', 'bottle', 'box', 'dozen'] as const;
export type Unit = (typeof UNITS)[number];
export const ITEM_CATEGORIES = ['vegetables', 'dairy', 'meat', 'grocery', 'spices', 'oil', 'beverages', 'bakery', 'disposables', 'cleaning', 'other'] as const;

export const ItemInput = z.object({
  name: z.string().trim().min(2).max(80),
  category: z.enum(ITEM_CATEGORIES),
  unit: z.enum(UNITS),
  reorderLevel: z.number().min(0).max(1e7),
  costPaise: paise,
  shelfLifeDays: z.number().int().min(0).max(3650).default(0),
});
export type ItemInput = z.infer<typeof ItemInput>;
export type Item = ItemInput & { id: string; orgId: string; active: boolean };

export const MOVE_TYPES = ['purchase', 'issue', 'wastage', 'return', 'adjust'] as const;
export type MoveType = (typeof MOVE_TYPES)[number];
export const WASTAGE_REASONS = ['spoiled', 'expired', 'overcooked', 'spilled', 'leftover', 'other'] as const;

export const MoveInput = z
  .object({
    itemId: id,
    type: z.enum(MOVE_TYPES),
    /** Always positive in the request; the sign comes from `type` (adjust may be ±). */
    qty: z.number().refine((n) => n !== 0, 'Quantity cannot be 0'),
    unitCostPaise: paise.optional(),
    bookingId: id.optional(),
    reason: z.string().max(80).optional(),
    expiresOn: isoDate.optional(),
    note: z.string().max(300).default(''),
  })
  .refine((m) => m.type === 'adjust' || m.qty > 0, { message: 'Quantity must be positive', path: ['qty'] });
export type MoveInput = z.infer<typeof MoveInput>;
export type StockMove = MoveInput & { id: string; orgId: string; signedQty: number; createdAt: string; byUid: string };

/** Physical count: the API turns differences into `adjust` moves. */
export const CountInput = z.object({ counts: z.array(z.object({ itemId: id, counted: z.number().min(0) })).min(1).max(500) });

export const RecipeLine = z.object({ itemId: id, qtyPerPlate: z.number().positive().max(100) });
export const PackageInput = z.object({
  name: z.string().trim().min(2).max(80),
  kind: z.enum(['veg', 'non_veg', 'jain', 'mixed']),
  platePaise: paise,
  lines: z.array(RecipeLine).max(200),
});
export type PackageInput = z.infer<typeof PackageInput>;
export type MenuPackage = PackageInput & { id: string; orgId: string };

export const VendorInput = z.object({
  name: z.string().trim().min(2).max(120),
  phone: phone.optional().or(z.literal('')),
  categories: z.array(z.enum(ITEM_CATEGORIES)).max(11).default([]),
  gstin: z.string().max(15).optional().or(z.literal('')),
});
export type Vendor = z.infer<typeof VendorInput> & { id: string; orgId: string };

export const PoInput = z.object({
  vendorId: id,
  lines: z.array(z.object({ itemId: id, qty: z.number().positive(), unitCostPaise: paise })).min(1).max(200),
  expectedOn: isoDate.optional(),
  note: z.string().max(500).default(''),
});
export type PurchaseOrder = z.infer<typeof PoInput> & { id: string; orgId: string; status: 'draft' | 'sent' | 'received' | 'cancelled'; createdAt: string };
