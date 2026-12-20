import type { Slot } from './models';

/** A full day occupies both halves; morning and evening are independent. */
export function slotParts(slot: Slot): Array<'morning' | 'evening'> {
  return slot === 'full_day' ? ['morning', 'evening'] : [slot];
}

export interface SlotHolder {
  id: string;
  spaceId: string;
  date: string;
  slot: Slot;
  status: 'hold' | 'confirmed' | 'completed' | 'cancelled';
  holdExpiresAt?: string;
}

/** A booking blocks its slot unless cancelled or an expired hold. */
export function isBlocking(b: SlotHolder, now: Date = new Date()): boolean {
  if (b.status === 'cancelled') return false;
  if (b.status === 'hold' && b.holdExpiresAt && Date.parse(b.holdExpiresAt) <= now.getTime()) return false;
  return true;
}

/** First booking that clashes with the candidate, if any. Mirrors the DB's UNIQUE slot index. */
export function findConflict<T extends SlotHolder>(
  existing: readonly T[],
  candidate: { spaceId: string; date: string; slot: Slot; ignoreId?: string },
  now: Date = new Date(),
): T | undefined {
  const want = new Set(slotParts(candidate.slot));
  return existing.find(
    (b) =>
      b.id !== candidate.ignoreId &&
      b.spaceId === candidate.spaceId &&
      b.date === candidate.date &&
      isBlocking(b, now) &&
      slotParts(b.slot).some((p) => want.has(p)),
  );
}

export type DayState = 'free' | 'hold' | 'confirmed' | 'completed';

/** What to paint in a calendar cell for one space and one half of the day. */
export function partState(bookings: readonly SlotHolder[], spaceId: string, date: string, part: 'morning' | 'evening', now: Date = new Date()): { state: DayState; bookingId?: string } {
  const b = bookings.find((x) => x.spaceId === spaceId && x.date === date && isBlocking(x, now) && slotParts(x.slot).includes(part));
  if (!b) return { state: 'free' };
  return { state: b.status === 'cancelled' ? 'free' : b.status, bookingId: b.id };
}

export function holdExpiry(hours: number, now: Date = new Date()): string {
  return new Date(now.getTime() + hours * 3_600_000).toISOString();
}
