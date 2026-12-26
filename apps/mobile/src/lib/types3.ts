import type { Permission, Role } from '@atithi/shared';

/** Phase 3 API response shapes (apps/api/src/routes: orgs, team, enquiries, stock, hotel, command, io, ai). */
export interface Outlet { id: string; name: string; type: string; sharesWith: string | null; monthlyTargetPaise: number; active: boolean }
export interface OrgFull {
  org: Record<string, unknown> & { id: string; name: string; legalName: string; address: string; state: string; pincode: string; email: string; phone: string; gstin: string; city: string; starRating?: number; checkInTime: string; checkOutTime: string;
    discountLimitPct: number; pettyCashLimitPaise: number; revenueTargetPaise: number; roomGstLowPct: number; roomGstHighPct: number; roomGstThresholdPaise: number; mealCpPaise: number; mealMapPaise: number; mealApPaise: number; reviewUrl: string; aiAccess: boolean };
  role: Role; perms: Permission[]; outlets: string[] | null;
  setup: { steps: { step: string; done: boolean }[]; pct: number };
}
export interface Member3 { uid: string; role: Role; joinedAt: string; name: string | null; email: string | null; department: string; outlets: string[] | null; customPerms: boolean; perms: Permission[] }
export interface JoinReq { id: string; uid: string; name: string | null; email: string | null; role: Role; department: string | null; note: string; status: string; createdAt: string }
export interface Approval { id: string; kind: string; title: string; amountPaise: number | null; refId: string | null; status: string; requestedAt: string; requestedBy: string | null; decisionNote: string }

export interface Enquiry {
  id: string; channel: string; purpose: string; outcome: string; name: string; phone?: string; forDate?: string; forDateEnd?: string; partySize?: number; roomsWanted?: number;
  budgetPaise?: number; competitorNote: string; note: string; followUpOn?: string; assignedUid?: string; assignedName?: string; status: 'open' | 'closed'; leadId?: string; stayId?: string;
  byName: string; createdAt: string; closedAt?: string; voided: boolean;
}
export interface Returning { enquiries: number; leads: number; stays: number; orders: number; lastEnquiryAt?: string; name?: string }
export interface EnquiryStats {
  from: string; to: string; total: number; salesEnquiries: number; booked: number; conversionPct: number;
  byPurpose: { purpose: string; n: number; booked: number; lost: number; conversionPct: number }[];
  byChannel: { key: string; n: number }[]; byOutcome: { key: string; n: number }[]; people: { name: string; n: number; booked: number }[];
  lostDemand: { count: number; roomNights: number; byPurpose: { key: string; n: number }[]; topDates: { date: string; n: number }[] };
  lostReasons: { tooExpensive: number; unavailable: number; competitorNotes: string[] };
  heatmap: number[][]; followUps: { total: number; onTime: number; overdue: number; onTimePct: number };
}

export interface FloorRoom { id: string; number: string; floor: string; type: string; hkStatus: string; state: 'occupied' | 'overdue' | 'arriving' | 'departing' | 'vacant'; guest?: string }
export interface Command {
  today: string; name?: string;
  rooms: { total: number; sellable: number; occupied: number; occupancyPct: number; arrivals: number; departures: number; overdue: number; inHouse: number; floorMap: FloorRoom[]; hk: { dirty: number; outOfOrder: number } };
  showMoney: boolean;
  money?: { todayPaise: number; todayByStream: { rooms: number; fnb: number; banquet: number }; mtdPaise: number; targetPaise: number; targetPct: number | null; projectedPaise: number;
    last14: { date: string; totalPaise: number; roomsPaise: number; fnbPaise: number; banquetPaise: number }[] };
  outlets: { id: string; name: string; type: string; todayPaise: number; mtdPaise: number; targetPaise: number; targetPct: number | null }[];
  people: { byDept: { department: string; total: number; present: number }[]; present: number; total: number; suggested: { housekeeping: number; service: number; kitchen: number; frontDesk: number; reasons: string[] } };
  stock: { lowItems: number; valueByPlace: { place: string; name: string; valuePaise: number }[] };
  inbox: { approvals: number; joinRequests: number; openTickets: number; urgentTickets: number; followUpsDue: number; dayNotClosed: boolean };
  enquiriesToday: { total: number; booked: number; lost: number };
  eventsToday: { title: string; slot: string; guests: number }[];
  feedback30: { count: number; average: number | null };
  alerts: { label: string; pct: number; usualPaise: number; tone: 'up' | 'down' }[];
  noShowRisk: { id: string; guestName: string; checkIn: string; risk: number; level: string; why: string[] }[];
}
export interface Forecast { nights: { date: string; booked: number; expected: number; rooms: number; occupancyPct: number; reasons: string[]; weekend: boolean; rates: { roomTypeId: string; name: string; basePaise: number; suggestedPaise: number; multiplier: number; reasons: string[] }[] }[]; historyNights: number }

export interface HkRoom { id: string; number: string; floor: string; type: string; hkStatus: string; hkNote: string; updatedAt?: string; updatedBy?: string; occupancy: 'occupied' | 'overdue' | 'arriving' | 'departing' | 'vacant'; guests?: number }
export interface Ticket { id: string; kind: string; title: string; detail: string; roomId?: string; roomNumber?: string; location: string; priority: string; status: string; assignedStaffId?: string; assignedName?: string; roomBlocked: boolean; createdAt: string; byName: string; doneAt?: string; resolution: string }
export interface RoomType { id: string; name: string; beds: string; maxAdults: number; maxChildren: number; baseRatePaise: number; weekendRatePaise?: number; extraBedPaise: number; amenities: string[]; active: boolean; rooms: number }
export interface Stay3 {
  id: string; roomId: string; roomNumber: string; guestName: string; guestPhone: string; checkIn: string; checkOut: string; nights: number; ratePaise: number; gstPercent: number; status: string; totalPaise: number;
  mealPlan: string; adults: number; children: number; extraBeds: number; source: string; nationality: string; idType?: string; idNumber?: string; address?: string; formCDone: boolean; accountName?: string; roomType?: string; invoiceNo?: string; overdue?: boolean; leftOwingPaise?: number;
}
export interface Folio {
  stay: Stay3;
  lines: { id?: string; kind: string; description: string; amountPaise: number; gstPercent: number; at?: string }[];
  totals: { taxablePaise: number; taxes: { rate: number; taxablePaise: number; cgst: number; sgst: number; total: number }[]; gstPaise: number; totalPaise: number; paidPaise: number; balancePaise: number };
  payments: { id: string; amountPaise: number; method: string; reference: string; at: string }[];
  property: { name: string; legalName: string; address: string; gstin: string; phone: string; email: string };
}
export interface DaySummary {
  date: string;
  rooms: { available: number; sold: number; occupancyPct: number; revenuePaise: number; adrPaise: number; revparPaise: number };
  outlets: { outletId: string | null; name: string; bills: number; salesPaise: number }[];
  collected: { roomBillsPaise: number; banquetPaise: number; fnbPaise: number };
  pettyCashPaise: number; /** Missing from an older server. */ supplierCashPaise?: number; cashExpectedPaise: number;
  pending: { notArrived: { id: string; guestName: string; room: string }[]; notCheckedOut: { id: string; guestName: string; room: string }[] };
}
export interface BoardRow { id: string; name: string; title: string; department: string; outletId: string | null; assignment: string; state: 'in' | 'left' | 'not_in' | 'off' | 'leave' | 'absent'; inAt?: string; outAt?: string; shift?: string; openTasks: number; doneToday: number; last30: { daysPresent: number; tasksDone: number; enquiries: number } }
export interface Place { id: string; name: string; type: string; items: number; valuePaise: number; wastage30Paise: number }
