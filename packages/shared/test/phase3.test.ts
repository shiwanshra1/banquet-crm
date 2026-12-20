import { describe, expect, it } from 'vitest';
import {
  canAssignRole,
  effectivePermissions,
  EnquiryInput,
  folioTotals,
  headerIndex,
  invoiceNumber,
  nightlyRate,
  noShowRisk,
  occupancyForecast,
  parseTable,
  quoteStay,
  roomGstPercent,
  roomNumbers,
  roomRateSuggestion,
  salesAlert,
  staffingSuggestion,
  TransferInput,
} from '../src';

const deluxe = { id: 'rt_dlx', baseRatePaise: 300000, weekendRatePaise: 350000, extraBedPaise: 80000 };

describe('roles', () => {
  it('owner gets everything; a custom list replaces the defaults but never grants AI access', () => {
    expect(effectivePermissions('owner', ['pos.use'])).toContain('ai.connect');
    expect(effectivePermissions('waiter')).toContain('pos.use');
    expect(effectivePermissions('waiter')).not.toContain('money.view');
    expect(effectivePermissions('manager', ['money.view', 'ai.connect'])).toEqual(['money.view']);
  });
  it('only an owner can make owners or managers', () => {
    expect(canAssignRole('manager', 'front_desk')).toBe(true);
    expect(canAssignRole('manager', 'manager')).toBe(false);
    expect(canAssignRole('owner', 'manager')).toBe(true);
    expect(canAssignRole('front_desk', 'waiter')).toBe(false);
  });
});

describe('floors and rooms', () => {
  it('numbers rooms by floor', () => {
    expect(roomNumbers('1', 3)).toEqual(['101', '102', '103']);
    expect(roomNumbers('12', 2)).toEqual(['1201', '1202']);
    expect(roomNumbers('g', 2)).toEqual(['G01', 'G02']);
  });
});

describe('room rates and GST', () => {
  it('uses weekend rate on Fri/Sat nights and seasons on top', () => {
    expect(nightlyRate(deluxe, '2027-01-04', []).ratePaise).toBe(300000); // Monday
    expect(nightlyRate(deluxe, '2027-01-08', []).ratePaise).toBe(350000); // Friday
    const diwali = { name: 'Diwali', fromDate: '2027-01-04', toDate: '2027-01-05', adjustPct: 20 };
    expect(nightlyRate(deluxe, '2027-01-04', [diwali])).toEqual({ ratePaise: 360000, why: 'Diwali +20%' });
    const fixed = { name: 'Corporate week', fromDate: '2027-01-04', toDate: '2027-01-04', roomTypeId: 'rt_dlx', adjustPct: 0, fixedRatePaise: 250000 };
    expect(nightlyRate(deluxe, '2027-01-04', [diwali, fixed]).ratePaise).toBe(250000);
  });
  it('quotes a stay with meal plan, extra bed and account discount', () => {
    const q = quoteStay({ type: deluxe, checkIn: '2027-01-07', checkOut: '2027-01-09', seasons: [], mealPlan: 'CP', adults: 2, extraBeds: 1, mealPaise: { CP: 40000, MAP: 90000, AP: 140000 }, accountDiscountPct: 10 });
    expect(q.nights.map((n) => n.ratePaise)).toEqual([270000, 315000]); // Thu, Fri
    expect(q.mealTotalPaise).toBe(160000);
    expect(q.extraBedTotalPaise).toBe(160000);
    expect(q.subtotalPaise).toBe(270000 + 315000 + 160000 + 160000);
  });
  it('picks the GST slab from the tariff', () => {
    const s = { lowPct: 5, highPct: 18, thresholdPaise: 750000 };
    expect(roomGstPercent(750000, s)).toBe(5);
    expect(roomGstPercent(750100, s)).toBe(18);
  });
  it('totals a folio by GST rate, less payments', () => {
    const t = folioTotals(
      [
        { kind: 'room', description: 'Room 101 × 2', amountPaise: 600000, gstPercent: 5 },
        { kind: 'restaurant', description: 'Dinner', amountPaise: 100000, gstPercent: 5 },
        { kind: 'discount', description: 'Loyalty', amountPaise: -50000, gstPercent: 5 },
      ],
      [{ amountPaise: 300000 }],
    );
    expect(t.taxablePaise).toBe(650000);
    expect(t.gstPaise).toBe(32500);
    expect(t.balancePaise).toBe(650000 + 32500 - 300000);
  });
  it('numbers invoices by Indian financial year', () => {
    expect(invoiceNumber(42, '2027-01-15')).toBe('INV/2026-27/0042');
    expect(invoiceNumber(1, '2027-04-01')).toBe('INV/2027-28/0001');
  });
});

describe('forecasts', () => {
  it('forecasts occupancy from bookings, weekday pattern and last year', () => {
    const history: Record<string, number> = {};
    for (let i = 1; i <= 8; i++) history[`2026-12-${String(31 - 7 * i).padStart(2, '0')}`] = 20;
    const [f] = occupancyForecast({ dates: ['2026-12-31'], onBooks: { '2026-12-31': 5 }, history, rooms: 40 });
    expect(f!.expected).toBe(20);
    expect(f!.occupancyPct).toBe(50);
    const [g] = occupancyForecast({ dates: ['2026-12-31'], onBooks: { '2026-12-31': 35 }, history, rooms: 40 });
    expect(g!.expected).toBe(35);
  });
  it('suggests higher rates on busy nights and lower on quiet ones', () => {
    expect(roomRateSuggestion(300000, 92, false).suggestedPaise).toBe(345000);
    expect(roomRateSuggestion(300000, 30, false).suggestedPaise).toBe(270000);
    expect(roomRateSuggestion(300000, 60, false).multiplier).toBe(1);
  });
  it('suggests staff numbers', () => {
    const s = staffingSuggestion({ occupiedRooms: 30, departures: 10, eventGuests: 300, expectedCovers: 80 });
    expect(s.housekeeping).toBe(3);
    expect(s.service).toBe(22);
    expect(s.kitchen).toBe(6);
  });
  it('scores no-show risk and sales alerts', () => {
    expect(noShowRisk({ leadDays: 40, advancePaid: false, source: 'ota', repeatGuest: false }).level).toBe('high');
    expect(noShowRisk({ leadDays: 2, advancePaid: true, source: 'walk_in', repeatGuest: true }).level).toBe('low');
    expect(salesAlert(80000, [100000, 100000, 100000], 'Cafe')?.pct).toBe(-20);
    expect(salesAlert(95000, [100000, 100000], 'Cafe')).toBeNull();
  });
});

describe('paste from Excel', () => {
  it('reads tab-separated and quoted CSV', () => {
    expect(parseTable('Room No.\tType\n101\tDeluxe\n\n102\tSuite\r\n')).toEqual([['Room No.', 'Type'], ['101', 'Deluxe'], ['102', 'Suite']]);
    expect(parseTable('name,note\n"Sharma, R","said ""hi"""')).toEqual([['name', 'note'], ['Sharma, R', 'said "hi"']]);
    expect(headerIndex(['Room No.', 'Room Type'])).toEqual({ room_no: 0, room_type: 1 });
  });
});

describe('inputs', () => {
  it('validates enquiries and transfers', () => {
    expect(EnquiryInput.safeParse({ channel: 'call_in', purpose: 'room', outcome: 'unavailable', forDate: '2027-02-14' }).success).toBe(true);
    expect(EnquiryInput.safeParse({ channel: 'pigeon', purpose: 'room', outcome: 'booked' }).success).toBe(false);
    expect(TransferInput.safeParse({ from: null, to: null, lines: [{ itemId: 'itm_1', qty: 2 }] }).success).toBe(false);
    expect(TransferInput.safeParse({ from: null, to: 'out_cafe', lines: [{ itemId: 'itm_1', qty: 2 }] }).success).toBe(true);
  });
});
