import { z } from "zod";

export const VenueModeSchema = z.enum(["banquet", "cafe", "hotel", "unified"]);
export type VenueMode = z.infer<typeof VenueModeSchema>;

export const UserRoleSchema = z.enum(["owner", "sales", "kitchen", "hr", "staff"]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const ShiftSlotSchema = z.enum(["morning", "evening", "full_day"]);
export type ShiftSlot = z.infer<typeof ShiftSlotSchema>;

export const SpaceTypeSchema = z.enum(["banquet_hall", "lawn", "cafe_zone", "hotel_room_block"]);
export type SpaceType = z.infer<typeof SpaceTypeSchema>;

export const SpaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: SpaceTypeSchema,
  capacityMin: z.number().int().nonnegative(),
  capacityMax: z.number().int().positive(),
  basePlateRateInr: z.number().nonnegative(),
  rentalFeeInr: z.number().nonnegative(),
  amenities: z.array(z.string()),
});
export type Space = z.infer<typeof SpaceSchema>;

export const LeadStageSchema = z.enum([
  "inquiry",
  "site_visit",
  "tasting",
  "tentative_hold",
  "confirmed",
  "lost",
]);
export type LeadStage = z.infer<typeof LeadStageSchema>;

export const LeadSchema = z.object({
  id: z.string(),
  clientName: z.string(),
  phone: z.string(),
  source: z.enum(["whatsapp", "instagram", "walk_in", "wedmegood", "justdial", "corporate", "website"]),
  eventType: z.enum(["wedding", "reception", "corporate", "birthday", "kitty_party", "room_group"]),
  preferredSpaceId: z.string(),
  preferredDate: z.string(),
  shift: ShiftSlotSchema,
  estimatedGuests: z.number().int().positive(),
  budgetInr: z.number().nonnegative(),
  stage: LeadStageSchema,
  responseMinutes: z.number().nonnegative(),
  siteVisitDone: z.boolean(),
  dateFlexible: z.boolean(),
  notes: z.string().default(""),
  createdAt: z.string(),
});
export type Lead = z.infer<typeof LeadSchema>;

export const QuoteAddonSchema = z.object({
  id: z.string(),
  label: z.string(),
  amountInr: z.number().nonnegative(),
});
export type QuoteAddon = z.infer<typeof QuoteAddonSchema>;

export const PaymentMilestoneSchema = z.object({
  id: z.string(),
  label: z.string(),
  dueDate: z.string(),
  amountInr: z.number().nonnegative(),
  paidInr: z.number().nonnegative(),
  status: z.enum(["paid", "pending", "overdue"]),
});
export type PaymentMilestone = z.infer<typeof PaymentMilestoneSchema>;

export const BookingStatusSchema = z.enum(["tentative_hold", "confirmed", "completed", "cancelled"]);
export type BookingStatus = z.infer<typeof BookingStatusSchema>;

export const BookingSchema = z.object({
  id: z.string(),
  leadId: z.string().optional(),
  clientName: z.string(),
  eventTitle: z.string(),
  spaceId: z.string(),
  date: z.string(),
  shift: ShiftSlotSchema,
  status: BookingStatusSchema,
  holdExpiresAt: z.string().optional(),
  guestCount: z.number().int().positive(),
  packageId: z.string(),
  perPlateInr: z.number().nonnegative(),
  gstPercent: z.number().min(0).max(28).default(18),
  addons: z.array(QuoteAddonSchema),
  milestones: z.array(PaymentMilestoneSchema),
  beoNotes: z.string().default(""),
  roomsBlocked: z.number().int().nonnegative().default(0),
});
export type Booking = z.infer<typeof BookingSchema>;

export const GuestProfileSchema = z.object({
  id: z.string(),
  name: z.string(),
  phone: z.string(),
  segment: z.enum(["cafe_regular", "corporate", "wedding_vip", "hotel_guest"]),
  favoriteItems: z.array(z.string()),
  allergies: z.array(z.string()),
  birthday: z.string().optional(),
  anniversary: z.string().optional(),
  visitsCount: z.number().int().nonnegative(),
  daysSinceLastVisit: z.number().int().nonnegative(),
  avgSpendInr: z.number().nonnegative(),
  lifetimeSpendInr: z.number().nonnegative(),
});
export type GuestProfile = z.infer<typeof GuestProfileSchema>;

export const EventAttendeeSchema = z.object({
  id: z.string(),
  bookingId: z.string(),
  guestName: z.string(),
  groupTag: z.enum(["bride_family", "groom_family", "vip", "corporate", "general"]),
  rsvpStatus: z.enum(["confirmed", "pending", "declined"]),
  dietaryPref: z.enum(["veg", "non_veg", "jain", "vegan"]),
  tableNumber: z.string().optional(),
  roomNumber: z.string().optional(),
  assignedHostStaffId: z.string().optional(),
  checkedIn: z.boolean().default(false),
});
export type EventAttendee = z.infer<typeof EventAttendeeSchema>;

export const ConsentRecordSchema = z.object({
  id: z.string(),
  subjectEmail: z.string(),
  essentialOperational: z.literal(true),
  biometricOrNfcAttendance: z.boolean(),
  guestRetentionTriggers: z.boolean(),
  analyticsAndMlTelemetry: z.boolean(),
  policyVersion: z.string().default("1.0-gdpr-dpdp"),
  acceptedAt: z.string(),
});
export type ConsentRecord = z.infer<typeof ConsentRecordSchema>;
