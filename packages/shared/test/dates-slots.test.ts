import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, findConflict, holdExpiry, isBlocking, isWeekendNight, slotParts, type SlotHolder } from '../src';

describe('counting days', () => {
  it('counts across a new year and a leap day', () => {
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(daysBetween('2027-02-28', '2027-03-01')).toBe(1);
    expect(daysBetween('2027-01-02', '2026-12-30')).toBe(-3);
  });
  it('agrees with addDays for every day of a year', () => {
    for (let n = 0; n <= 366; n++) expect(daysBetween('2028-01-01', addDays('2028-01-01', n))).toBe(n);
  });
  it('charges the weekend rate on Friday and Saturday nights only', () => {
    const week = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'];
    expect(week.filter(isWeekendNight)).toEqual(['2026-12-25', '2026-12-26']);
  });
});

describe('holds and full days', () => {
  const now = new Date('2026-12-28T10:00:00Z');
  const hold: SlotHolder = { id: 'a', spaceId: 'hall', date: '2027-01-14', slot: 'full_day', status: 'hold', holdExpiresAt: holdExpiry(48, now) };
  it('a full day takes the morning and the evening', () => {
    expect(slotParts('full_day')).toEqual(['morning', 'evening']);
    for (const slot of ['morning', 'evening', 'full_day'] as const) expect(findConflict([hold], { spaceId: 'hall', date: '2027-01-14', slot }, now)?.id).toBe('a');
  });
  it('a hold frees the date at the exact minute it ends', () => {
    expect(hold.holdExpiresAt).toBe('2026-12-30T10:00:00.000Z');
    expect(isBlocking(hold, new Date('2026-12-30T09:59:59Z'))).toBe(true);
    expect(isBlocking(hold, new Date('2026-12-30T10:00:00Z'))).toBe(false);
  });
  it('a booking does not clash with itself when it is edited', () => {
    expect(findConflict([hold], { spaceId: 'hall', date: '2027-01-14', slot: 'evening', ignoreId: 'a' }, now)).toBeUndefined();
  });
});
