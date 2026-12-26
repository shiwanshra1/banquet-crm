import type { HomeSite, HomeState, HOME_COSTS } from '@atithi/shared';
import type { IconName } from '@/components';
import { api } from './api';
import { dateLabel, many } from './format';
import { invalidate } from './store';

export interface HomeGuest { id: string; roomId: string; guestName: string; guestPhone: string; checkIn: string; checkOut: string; nights: number; status: string; guests: number; site: HomeSite; totalPaise?: number; needsDetails?: boolean }
export interface HomeUnit { roomId: string; name: string; sleeps: number; ratePaise?: number; state: HomeState; since?: string; hurry: boolean; late: boolean; stay?: HomeGuest; next?: HomeGuest; repairs: number }
export interface HomesToday {
  today: string; boss: boolean; homes: { id: string; name: string; address: string; caretakers: string[]; units: HomeUnit[] }[];
  counts: { total: number; free: number; staying: number; toClean: number; arriving: number; leaving: number; repair: number };
  toBuy: { id: string; home: string; what: string; by: string; at: string }[]; syncDue: boolean; calendarProblems: { roomId: string; home: string; site: HomeSite; problem: string }[];
}
export interface HomeDetail {
  home: { id: string; name: string; address: string; wifiName: string; wifiPass: string; entryNote: string; rules: string; checkInTime: string; checkOutTime: string; checklist: string[]; cleaningFeePaise?: number };
  units: { roomId: string; name: string; sleeps: number; since?: string; state: HomeState; ratePaise?: number; share?: string; calendars?: { site: HomeSite; url: string; syncedAt?: string; problem: string }[] }[];
  stays: HomeGuest[]; caretakers: { uid: string; name: string }[];
  cleanings: { id: string; roomId: string; condition: 'good' | 'small_damage' | 'big_damage'; skipped: string[]; damage: string; leftBehind: string; note: string; toBuy: string; bought: boolean; startedAt?: string; doneAt: string; by: string; after?: string }[];
  repairs: { id: string; title: string; roomId: string; urgent: boolean; closed: boolean; at: string }[];
}
export interface HomeStay {
  stay: { id: string; roomId: string; homeId: string; place: string; guestName: string; guestPhone: string; checkIn: string; checkOut: string; nights: number; guests: number; status: 'reserved' | 'in' | 'out' | 'cancelled'; site: HomeSite; hasId: boolean };
  home: { name: string; address: string; wifiName: string; wifiPass: string; entryNote: string; rules: string; checkInTime: string; checkOutTime: string };
  extras: { id?: string; description: string; amountPaise: number }[]; collectPaise: number; totalPaise?: number; paidPaise?: number; stayPaise?: number;
}
export interface Vacancy { from: string; dates: string[]; units: { roomId: string; homeId: string; name: string; sleeps: number; closed: boolean; ratePaise?: number; freeNights: number; taken: { night: string; stayId: string; guestName: string; status: string }[] }[]; free: { date: string; homes: number }[] }

type Tone = 'green' | 'blue' | 'sun' | 'danger' | 'grey' | 'peach' | 'lavender';
export const STATE: Record<HomeState, { label: string; tone: Tone; icon: IconName }> = {
  ready: { label: 'Free and ready', tone: 'green', icon: 'check-circle-outline' }, arriving: { label: 'Guest today', tone: 'blue', icon: 'login-variant' }, staying: { label: 'Guest staying', tone: 'lavender', icon: 'account-outline' },
  leaving: { label: 'Leaving today', tone: 'sun', icon: 'logout-variant' }, dirty: { label: 'Needs cleaning', tone: 'danger', icon: 'broom' }, cleaning: { label: 'Being cleaned', tone: 'sun', icon: 'spray-bottle' }, repair: { label: 'Closed for repair', tone: 'grey', icon: 'wrench-outline' },
};
export const CONDITION: Record<string, { label: string; tone: Tone }> = { good: { label: 'Good', tone: 'green' }, small_damage: { label: 'Small damage', tone: 'sun' }, big_damage: { label: 'Big damage', tone: 'danger' } };
export const COST_LABEL: Record<(typeof HOME_COSTS)[number], string> = { cleaning: 'Cleaning', supplies: 'Supplies', food: 'Food', repair: 'Repair', electricity: 'Electricity', internet: 'Internet', rent: 'Rent', salary: 'Salary', site_fee: 'Site fee', other: 'Other' };

export const placeOf = (home: string, unit: string, only: boolean) => (only ? home : `${home} · ${unit}`);
export const stayDates = (s: { checkIn: string; checkOut: string; nights: number }) => `${dateLabel(s.checkIn as never)} → ${dateLabel(s.checkOut as never)} · ${many(s.nights, 'night')}`;
/** Everything on screen that a booking, a cleaning or a payment can change. */
export const homesChanged = () => invalidate('/v1/homes', '/v1/leads', '/v1/dashboard', '/v1/tickets', '/v1/hotel/tickets');

/** Reads the calendars of Airbnb and others one at a time (the free server allows a little work per request). */
export async function syncCalendars() {
  const sum = { added: 0, changed: 0, cancelled: 0, problem: '' };
  for (let i = 0; i < 40; i += 1) {
    const r = await api.post<{ added: number; changed: number; cancelled: number; left: number; problem?: string }>('/v1/homes/sync');
    sum.added += r.added;
    sum.changed += r.changed;
    sum.cancelled += r.cancelled;
    sum.problem ||= r.problem ?? '';
    if (!r.left) break;
  }
  return sum;
}
