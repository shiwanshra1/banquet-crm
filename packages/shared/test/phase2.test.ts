import { describe, expect, it } from 'vitest';
import { holt, hoursWorked, itemDemand, monthRange, payFor, predictPlates, priceSuggestion, sameScan, StayInput, toCsv, turnoutModel } from '../src';

describe('scanning a QR card', () => {
  it('counts a card held still once, and again after it was away', () => {
    let last = { code: '', at: 0 };
    const see = (code: string, at: number) => {
      const again = sameScan(last, code, at);
      last = { code, at };
      return !again;
    };
    const held = Array.from({ length: 40 }, (_, i) => see('A', 10_000 + i * 500));
    expect(held.filter(Boolean)).toHaveLength(1);
    expect(see('B', 30_000)).toBe(true);
    expect(see('A', 30_500)).toBe(true);
    expect(see('A', 35_000)).toBe(true);
  });
});

describe('payroll', () => {
  const day = (d: string, status: 'present' | 'half_day' | 'leave' | 'absent' = 'present', h = 9) => ({
    date: d, status, checkInAt: `${d}T03:30:00Z`, checkOutAt: new Date(Date.parse(`${d}T03:30:00Z`) + h * 3_600_000).toISOString(),
  });
  it('counts hours', () => {
    expect(hoursWorked(day('2027-01-02'))).toBe(9);
    expect(hoursWorked({ checkInAt: '2027-01-02T03:30:00Z' })).toBe(0);
  });
  it('prorates monthly pay over 26 work days, half days count half', () => {
    const days = [...Array.from({ length: 12 }, (_, i) => day(`2027-01-${String(i + 1).padStart(2, '0')}`)), day('2027-01-20', 'half_day', 4), day('2027-01-21', 'leave', 0)];
    const p = payFor({ payType: 'monthly', ratePaise: 2600000, days });
    expect(p.paidDays).toBe(12.5);
    expect(p.payPaise).toBe(1250000);
    // Approved casual or sick leave is a paid day.
    expect(payFor({ payType: 'monthly', ratePaise: 2600000, days: days.map((d) => ({ ...d, paidLeave: d.status === 'leave' })) }).payPaise).toBe(1350000);
  });
  it('pays daily and hourly staff', () => {
    expect(payFor({ payType: 'daily', ratePaise: 60000, days: [day('2027-01-01'), day('2027-01-02', 'half_day', 4)] }).payPaise).toBe(90000);
    expect(payFor({ payType: 'hourly', ratePaise: 10000, days: [day('2027-01-01', 'present', 5.5)] }).payPaise).toBe(55000);
  });
  it('exports CSV with quoting and month ranges', () => {
    expect(toCsv([['Name', 'Pay'], ['Sharma, R', 100]])).toBe('Name,Pay\n"Sharma, R",100');
    expect(monthRange('2027-02')).toEqual({ from: '2027-02-01', to: '2027-02-28' });
  });
});

describe('forecasts', () => {
  it('Holt follows a trend and never goes negative', () => {
    const f = holt([10, 12, 14, 16, 18], 2);
    expect(f[0]).toBeGreaterThan(18);
    expect(f[1]).toBeGreaterThan(f[0]!);
    expect(holt([5, 3, 1, 0, 0], 3).every((x) => x >= 0)).toBe(true);
    expect(holt([], 2)).toEqual([0, 0]);
  });
  it('learns turnout per event type and predicts plates', () => {
    const hist = [
      ...[0.8, 0.85, 0.82].map((r) => ({ eventType: 'wedding', guests: 500, actualGuests: 500 * r })),
      { eventType: 'birthday', guests: 100, actualGuests: 98 },
    ];
    const m = turnoutModel(hist);
    expect(m.byType.wedding!.ratio).toBeCloseTo(0.82);
    const p = predictPlates(400, 'wedding', m);
    expect(p.expectedGuests).toBe(328);
    expect(p.plates).toBe(338);
    expect(predictPlates(100, 'corporate', turnoutModel([])).ratio).toBe(0.92);
  });
  it('suggests a bounded price with reasons', () => {
    const busy = priceSuggestion({ date: '2027-12-11', basePlatePaise: 120000, bookingsByMonth: { 12: 30, 1: 6, 7: 1 }, dayFill: 0.6, leadsForDate: 3 });
    expect(busy.multiplier).toBe(1.25);
    expect(busy.suggestedPlatePaise).toBe(150000);
    expect(busy.reasons).toContain('Weekend');
    const quiet = priceSuggestion({ date: '2027-07-14', basePlatePaise: 120000, bookingsByMonth: { 12: 30, 7: 0 }, dayFill: 0, leadsForDate: 0 });
    expect(quiet.multiplier).toBeLessThan(1);
    expect(quiet.multiplier).toBeGreaterThanOrEqual(0.9);
  });
  it('adds event needs to usual use', () => {
    expect(itemDemand([2, 2, 2, 2], 10, 7).total).toBe(24);
  });
});

describe('room stays', () => {
  it('needs check-out after check-in', () => {
    expect(StayInput.safeParse({ roomId: 'rm_1', guestName: 'Asha', checkIn: '2027-01-02', checkOut: '2027-01-02' }).success).toBe(false);
  });
});
