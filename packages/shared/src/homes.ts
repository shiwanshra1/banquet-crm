import { z } from 'zod';
import { addDays, ISO_DATE } from './dates';
import { ID_TYPES } from './phase3';
import { ROLES, type Role } from './rbac';

/** Airbnb / homestay: homes, caretakers, cleaning after a guest, and calendar links. */
const text = (n: number) => z.string().trim().max(n);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 14:00');
const paise = z.number().int().min(0).max(1e11);
const day = z.string().regex(ISO_DATE, 'Use YYYY-MM-DD');

export const HOME_SITES = ['airbnb', 'booking', 'other', 'direct'] as const;
export type HomeSite = (typeof HOME_SITES)[number];
export const HOME_SITE_LABEL: Record<HomeSite, string> = { airbnb: 'Airbnb', booking: 'Booking.com', other: 'Other site', direct: 'Direct' };
export const HOME_STATES = ['staying', 'leaving', 'dirty', 'cleaning', 'arriving', 'ready', 'repair'] as const;
export type HomeState = (typeof HOME_STATES)[number];
export const HOME_CONDITIONS = ['good', 'small_damage', 'big_damage'] as const;
export const HOME_COSTS = ['cleaning', 'supplies', 'food', 'repair', 'electricity', 'internet', 'rent', 'salary', 'site_fee', 'other'] as const;

/** What a caretaker ticks before the next guest, unless the owner writes another list for the home. */
export const HOME_CHECKLIST = ['Change bedsheets and towels', 'Clean the bathroom', 'Clean the kitchen and fridge', 'Sweep and mop the floors', 'Take out the rubbish', 'Refill soap, tissue and water', 'Check lights, AC, TV and Wi-Fi', 'Lock windows and doors'];

export const HomeUnitInput = z.object({ name: text(40).min(1, 'Give it a name'), sleeps: z.number().int().min(1).max(30).default(2), ratePaise: paise.min(1, 'Enter the price per night') });
export const HomeBase = z.object({
  name: text(60).min(2, 'Give the home a name'),
  address: text(300).default(''),
  wifiName: text(60).default(''),
  wifiPass: text(80).default(''),
  entryNote: text(500).default(''),
  rules: text(1000).default(''),
  checkInTime: time.default('14:00'),
  checkOutTime: time.default('11:00'),
  cleaningFeePaise: paise.default(0),
  /** Empty = the usual list. */
  checklist: z.array(text(80).min(2)).max(30).default([]),
});
export const HomeInput = HomeBase.extend({ units: z.array(HomeUnitInput).min(1, 'Add at least one').max(30) });
export const HomeStayInput = z
  .object({
    roomId: z.string().min(1).max(64),
    guestName: text(120).min(2, 'Enter the guest’s name'),
    guestPhone: z.string().trim().regex(/^\+?[0-9 -]{7,16}$/, 'Enter a valid phone number').optional().or(z.literal('')),
    checkIn: day,
    checkOut: day,
    guests: z.number().int().min(1).max(30).default(1),
    ratePaise: paise.optional(),
    site: z.enum(HOME_SITES).default('direct'),
    /** The site already took the money, so the caretaker has nothing to collect for the stay. */
    paidOnSite: z.boolean().default(false),
    /** The enquiry this booking came from; it is marked won. */
    leadId: z.string().max(64).optional(),
  })
  .refine((s) => s.checkOut > s.checkIn, { message: 'Check-out must be after check-in', path: ['checkOut'] });
export const HomeCleanInput = z.object({
  skipped: z.array(text(80)).max(30).default([]),
  condition: z.enum(HOME_CONDITIONS),
  damage: text(500).default(''),
  leftBehind: text(300).default(''),
  note: text(500).default(''),
  toBuy: text(300).default(''),
  /** Nobody can stay until the repair is done. */
  closeHome: z.boolean().default(false),
}).refine((b) => b.condition === 'good' || b.damage.length >= 3, { message: 'Write what is damaged', path: ['damage'] });
/** Fill in what a calendar link does not carry: the guest and the money for the whole stay. */
export const HomeStayDetails = z.object({ guestName: text(120).min(2).optional(), guestPhone: z.string().trim().regex(/^\+?[0-9 -]{7,16}$/, 'Enter a valid phone number').optional().or(z.literal('')), guests: z.number().int().min(1).max(30).optional(), totalPaise: paise.optional() });
/** The guest's ID, typed at arrival for the police register (never photographed). */
export const HomeGuestIdInput = z.object({ idType: z.enum(ID_TYPES), idNumber: text(40).min(4, 'Enter the ID number') });
export const HomeRepairInput = z.object({ title: text(120).min(3, 'Write what is broken'), urgent: z.boolean().default(false), closeHome: z.boolean().default(false) });
export const HomeFoodInput = z.object({ lines: z.array(z.object({ menuItemId: z.string().min(1).max(64), qty: z.number().int().min(1).max(50) })).min(1).max(30) });
export const HomeCostInput = z.object({ homeId: z.string().min(1).max(64), kind: z.enum(HOME_COSTS), amountPaise: paise.min(1), note: text(200).default(''), spentOn: day });
export const HomeCalendarInput = z.object({ site: z.enum(['airbnb', 'booking', 'other']), url: text(600) });

/** An Airbnb property has an owner, managers and caretakers; every other property has all the roles except caretaker. */
export const rolesFor = (venueType?: string): Role[] => (venueType === 'airbnb' ? ['owner', 'manager', 'caretaker'] : ROLES.filter((r) => r !== 'caretaker'));
export const roleAt = (venueType: string | undefined, role: Role): Role => (rolesFor(venueType).includes(role) ? role : venueType === 'airbnb' ? 'caretaker' : 'staff');

/** What the home is doing right now, most pressing first. */
export function homeState(p: { hk: string; today: string; inside?: { checkOut: string } | null; arrivingToday?: boolean }): HomeState {
  if (p.inside) return p.inside.checkOut <= p.today ? 'leaving' : 'staying';
  if (p.hk === 'out_of_order') return 'repair';
  if (p.hk === 'dirty') return 'dirty';
  if (p.hk === 'cleaning') return 'cleaning';
  return p.arrivingToday ? 'arriving' : 'ready';
}

// ── Calendar links (.ics) ──────────────────────────────────────────────────
export interface CalendarEvent { id: string; from: string; to: string; title: string }

/** Only the booking sites themselves, so a pasted link can never make the server open something else. */
export function calendarUrlOk(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.port && !u.username && /(^|\.)(airbnb\.(com|co|ca|ie|de|fr|es|it|nl|at|ch|se|no|dk|fi|pt|pl|gr|ae|jp|co\.(in|uk|kr|nz|za|id)|com\.(au|br|sg|my|hk|tr|mx))|booking\.com|vrbo\.com|agoda\.com|makemytrip\.com|goibibo\.com|google\.com)$/.test(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** Reads the bookings out of a site's calendar. Dates the owner only blocked there ("Not available") are left out. */
export function readCalendar(ics: string): CalendarEvent[] {
  const lines = ics.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const out: CalendarEvent[] = [];
  let e: Partial<CalendarEvent> & { gone?: boolean } | null = null;
  const date = (v: string) => { const m = /^(\d{4})(\d{2})(\d{2})/.exec(v); return m ? `${m[1]}-${m[2]}-${m[3]}` : undefined; };
  for (const line of lines) {
    const i = line.indexOf(':');
    const key = (i < 0 ? line : line.slice(0, i)).split(';')[0]!.toUpperCase();
    const value = i < 0 ? '' : line.slice(i + 1).trim();
    if (key === 'BEGIN' && value === 'VEVENT') e = {};
    else if (!e) continue;
    else if (key === 'UID') e.id = value;
    else if (key === 'DTSTART') e.from = date(value);
    else if (key === 'DTEND') e.to = date(value);
    else if (key === 'SUMMARY') e.title = value;
    else if (key === 'STATUS' && value.toUpperCase() === 'CANCELLED') e.gone = true;
    else if (key === 'END' && value === 'VEVENT') {
      const title = e.title ?? '';
      if (e.id && e.from && !e.gone && !/not available|blocked/i.test(title)) {
        const to = e.to && e.to > e.from ? e.to : addDays(e.from, 1);
        out.push({ id: e.id.slice(0, 200), from: e.from, to, title });
      }
      e = null;
    }
  }
  return out;
}

/** Taken dates for Airbnb and others to read. No names or phone numbers. */
export function writeCalendar(stays: { id: string; from: string; to: string }[], stamp: string): string {
  const d = (x: string) => x.replace(/-/g, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AtithiFlow//Homes//EN', 'CALSCALE:GREGORIAN',
    ...stays.flatMap((s) => ['BEGIN:VEVENT', `UID:${s.id}@atithiflow`, `DTSTAMP:${stamp.replace(/[-:]|\.\d+/g, '')}`, `DTSTART;VALUE=DATE:${d(s.from)}`, `DTEND;VALUE=DATE:${d(s.to)}`, 'SUMMARY:Reserved', 'END:VEVENT']),
    'END:VCALENDAR', ''].join('\r\n');
}
