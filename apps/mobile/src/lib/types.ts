import type { Addon, Lead, ReorderLine, Role } from '@atithi/shared';

/** Response shapes of the Worker API (apps/api/src/routes). Money fields are absent for kitchen/staff. */
export interface EventCard {
  id: string; title: string; date: string; slot: string; status: string; guests: number; spaceName?: string; holdExpiresAt?: string; totalPaise?: number; duePaise?: number;
}
export interface Dashboard {
  today: string;
  role: Role;
  todayEvents: EventCard[];
  weekEvents: EventCard[];
  holdsExpiringSoon: number;
  leads?: { open: number; new: number; won30: number; lost30: number };
  money?: { collectedThisMonthPaise: number; dueThisWeekPaise: number; overdueBookings: number; overduePaise: number };
  stock?: { lowItems: number };
  waiting: Waiting[];
  rooms?: { total: number; inHouse: number; arrivals: number; departures: number };
}
/** One thing that needs this person; `path` is where to deal with it. */
export interface Waiting { key: string; icon: string; title: string; path: string; count: number; level: 'now' | 'today' }
export type LeadWithScore = Lead & { score: { score: number; tier: 'hot' | 'warm' | 'cold'; reasons: string[] } };

export interface Booking {
  id: string; leadId?: string; spaceId: string; spaceName?: string; date: string; slot: string; status: string; holdExpiresAt?: string;
  title: string; clientName: string; clientPhone: string; eventType: string; guests: number; actualGuests?: number;
  platePaise?: number; rentPaise?: number; packageId?: string; addons?: Addon[]; gstPercent: number; startTime?: string; endTime?: string;
  notes: string; beoNotes: string; cancelReason?: string; quote?: { plates: number; addons: number; rent: number; discount: number; taxable: number; gst: { cgst: number; sgst: number; igst: number; total: number }; total: number };
  paidPaise?: number; duePaise?: number; createdAt: string;
}
export interface MilestoneOut { id: string; seq: number; label: string; duePaise: number; dueDate?: string; paidPaise: number; upi?: string }
export interface PaymentOut { id: string; milestoneId?: string; amountPaise: number; method: string; reference: string; paidOn: string }
export interface BookingDetail {
  booking: Booking;
  milestones: MilestoneOut[];
  payments: PaymentOut[];
  guestSummary: { byDiet: Record<string, number>; confirmed: number; checkedIn: number; total: number };
  package: { name: string; kind: string } | null;
  balance?: { paid: number; due: number; overpaid: number };
}
export interface Guest { id: string; name: string; phone?: string; side: string; diet: string; partySize: number; table: string; vip: boolean; rsvp: string; checkedInAt?: string }

export interface Space { id: string; name: string; type: string; capacityMin: number; capacityMax: number; basePlatePaise: number; rentPaise: number; active: boolean }
export interface OrgDetail { id: string; name: string; venueType: string; city: string; phone?: string; gstin?: string; gstPercent: number; upiId?: string; holdHours: number }

export type StockRow = ReorderLine & { category?: string; shelfLifeDays?: number };
export interface MoveOut { id: string; type: string; qty: number; unitCostPaise?: number; bookingId?: string; reason?: string; expiresOn?: string; note: string; createdAt: string }
export interface MoverRow { itemId: string; name: string; usedQty: number; costPaise: number; onHand: number; unit: string; usedValuePaise: number; velocity: 'fast' | 'steady' | 'slow' | 'dead' }
export interface PackageOut { id: string; name: string; kind: string; platePaise: number; lines: { itemId: string; name: string; unit: string; qtyPerPlate: number; costPaise: number }[]; foodCostPaise: number; foodCostPct: number | null }
export interface Vendor { id: string; name: string; phone: string; gstin: string; categories: string[] }
export interface PoOut { id: string; vendorId: string; vendorName: string; vendorPhone: string; status: 'draft' | 'sent' | 'received' | 'cancelled'; expectedOn?: string; note: string; createdAt: string; receivedAt?: string; lines: { itemId: string; name: string; unit: string; qty: number; unitCostPaise: number }[]; totalPaise: number; paidPaise?: number; paidMethod?: string; paidAt?: string }
export interface Member { uid: string; role: Role; joinedAt: string; name?: string; email?: string }

// ── Phase 2 ──────────────────────────────────────────────────────────────
export interface StaffOut { id: string; uid?: string; name: string; phone: string; title: string; payType: 'monthly' | 'daily' | 'hourly'; ratePaise?: number; joinedOn?: string; active: boolean }
export interface RegisterRow { staffId: string; name: string; title: string; status?: 'present' | 'half_day' | 'leave' | 'absent'; checkInAt?: string; checkOutAt?: string; method?: string; note?: string; breakMinutes?: number; lateMinutes?: number }
export interface ShiftOut { id: string; staffId: string; staffName: string; date: string; startTime: string; endTime: string; bookingId?: string; bookingTitle?: string; roleNote: string }
export interface TaskOut { id: string; title: string; bookingId?: string; bookingTitle?: string; staffId?: string; staffName?: string; dueDate?: string; status: 'open' | 'done' }
export interface MyDay { staff: { id: string; name: string; title: string } | null; today: { status: string; checkInAt: string; checkOutAt?: string } | null; next: 'in' | 'out' | 'done'; leave?: boolean | string | null; shifts: { id: string; date: string; startTime: string; endTime: string; bookingTitle?: string; roleNote: string }[]; tasks: { id: string; title: string; dueDate?: string }[] }
export interface PayrollRow { staffId: string; name: string; title: string; payType: string; ratePaise: number; present: number; halfDays: number; leave: number; paidDays: number; hours: number; missingOut: number; lateDays: number; extraHours: number; payPaise: number; advancePaise: number; netPaise: number; carryPaise: number }

export interface CafeTable { id: string; name: string; seats: number; zone: string; order: { id: string; openedAt: string; guestName: string; subtotalPaise: number; unsent: number } | null }
export interface MenuItemOut { id: string; name: string; category: string; pricePaise: number; diet: string; active: boolean; lines: { itemId: string; name: string; unit: string; qty: number }[]; costPaise?: number; foodCostPct?: number | null }
export interface OrderOut {
  id: string; tableId?: string; tableName?: string; status: string; guestName: string; guestPhone?: string; openedAt: string; closedAt?: string; payMethod?: string; pays?: { method: string; amountPaise: number }[]; gstPercent: number;
  lines: { id: string; menuItemId: string; name: string; diet: string; qty: number; pricePaise: number; note: string; kot: 'new' | 'sent' | 'served' }[];
  subtotalPaise: number; discountPaise: number; gst: { cgst: number; sgst: number; igst: number; total: number }; totalPaise: number;
  /** The last discount asked for on this order. Missing on an older server. */
  discountAsk?: { status: 'pending' | 'approved' | 'rejected'; amountPaise: number; note: string };
}

export interface Room { id: string; number: string; type: string; ratePaise: number; floor: string }
export interface StayOut { id: string; roomId: string; roomNumber: string; bookingId?: string; bookingTitle?: string; guestName: string; guestPhone: string; checkIn: string; checkOut: string; nights: number; ratePaise: number; gstPercent: number; status: 'reserved' | 'in' | 'out' | 'cancelled'; totalPaise: number; overdue?: boolean; roomType?: string }

export interface MonthReport {
  month: string; events: number; eventRevenuePaise: number; collectedPaise: number; cafeSalesPaise: number; cafeOrders: number; roomRevenuePaise: number;
  roomOccupancyPct: number | null; hallOccupancyPct: number | null; kitchenSpendPaise: number; wastagePaise: number; foodCostPct: number | null;
}
export interface SourceReport { source: string; leads: number; won: number; lost: number; avgResponseMin: number | null; conversionPct: number | null }
export interface PlatesInsight { expectedGuests: number; plates: number; ratio: number; basedOn: number; reasons: string[] }
export interface PriceInsight { multiplier: number; suggestedPlatePaise: number; basePlatePaise: number; reasons: string[] }
