import { describe, expect, it } from 'vitest';
import {
  addDays, balance, can, computeQuote, convert, defaultMilestones, expectedVsActual, findConflict, formatINR, formatINRShort,
  gstBreakup, isBlocking, LeadInput, monthDays, movers, parseEnquiry, partState, reorderPlan, reservations, rupees, scoreLead,
  signedQty, SpaceInput, todayIST, upiLink, weekdayMon0, type SlotHolder,
} from '../src';

describe('money', () => {
  it('formats Indian grouping', () => {
    expect(formatINR(rupees(125000))).toBe('₹1,25,000');
    expect(formatINR(rupees(999))).toBe('₹999');
    expect(formatINR(rupees(12345678.5))).toBe('₹1,23,45,678.50');
    expect(formatINR(-rupees(1500))).toBe('-₹1,500');
    expect(formatINRShort(rupees(450000))).toBe('₹4.5L');
    expect(formatINRShort(rupees(12000000))).toBe('₹1.2Cr');
    expect(formatINRShort(rupees(85000))).toBe('₹85K');
  });
  it('splits GST', () => {
    expect(gstBreakup(rupees(1000), 18)).toEqual({ cgst: 9000, sgst: 9000, igst: 0, total: 18000 });
    expect(gstBreakup(101, 5)).toEqual({ cgst: 2, sgst: 3, igst: 0, total: 5 });
    expect(gstBreakup(rupees(1000), 18, true).igst).toBe(18000);
  });
});

describe('dates', () => {
  it('handles month grids and IST', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(monthDays(2028, 2)).toHaveLength(29);
    expect(weekdayMon0('2026-12-21')).toBe(0); // Monday
    expect(todayIST(new Date('2026-12-20T19:00:00Z'))).toBe('2026-12-21');
  });
});

describe('rbac', () => {
  it('limits roles', () => {
    expect(can('owner', 'money.view')).toBe(true);
    expect(can('kitchen', 'money.view')).toBe(false);
    expect(can('kitchen', 'inventory.manage')).toBe(true);
    expect(can('sales', 'inventory.manage')).toBe(false);
    expect(can('staff', 'crm.manage')).toBe(false);
  });
});

describe('slots', () => {
  const now = new Date('2026-12-20T00:00:00Z');
  const base: SlotHolder[] = [
    { id: 'a', spaceId: 's1', date: '2027-01-10', slot: 'evening', status: 'confirmed' },
    { id: 'b', spaceId: 's1', date: '2027-01-11', slot: 'full_day', status: 'hold', holdExpiresAt: '2026-12-25T00:00:00Z' },
    { id: 'c', spaceId: 's1', date: '2027-01-12', slot: 'morning', status: 'hold', holdExpiresAt: '2026-12-19T00:00:00Z' },
    { id: 'd', spaceId: 's1', date: '2027-01-13', slot: 'morning', status: 'cancelled' },
  ];
  it('full day clashes with either half', () => {
    expect(findConflict(base, { spaceId: 's1', date: '2027-01-10', slot: 'full_day' }, now)?.id).toBe('a');
    expect(findConflict(base, { spaceId: 's1', date: '2027-01-10', slot: 'morning' }, now)).toBeUndefined();
    expect(findConflict(base, { spaceId: 's1', date: '2027-01-11', slot: 'morning' }, now)?.id).toBe('b');
    expect(findConflict(base, { spaceId: 's2', date: '2027-01-10', slot: 'evening' }, now)).toBeUndefined();
  });
  it('expired holds and cancellations free the slot', () => {
    expect(isBlocking(base[2]!, now)).toBe(false);
    expect(findConflict(base, { spaceId: 's1', date: '2027-01-12', slot: 'morning' }, now)).toBeUndefined();
    expect(findConflict(base, { spaceId: 's1', date: '2027-01-13', slot: 'morning' }, now)).toBeUndefined();
    expect(findConflict(base, { spaceId: 's1', date: '2027-01-10', slot: 'evening', ignoreId: 'a' }, now)).toBeUndefined();
  });
  it('paints calendar halves', () => {
    expect(partState(base, 's1', '2027-01-11', 'evening', now)).toEqual({ state: 'hold', bookingId: 'b' });
    expect(partState(base, 's1', '2027-01-10', 'morning', now).state).toBe('free');
  });
});

describe('quote', () => {
  it('adds plates, add-ons, GST', () => {
    const q = computeQuote({ guests: 400, platePaise: rupees(1200), addons: [{ label: 'Decor', amountPaise: rupees(50000) }], gstPercent: 18 });
    expect(q.plates).toBe(rupees(480000));
    expect(q.taxable).toBe(rupees(530000));
    expect(q.gst.total).toBe(rupees(95400));
    expect(q.total).toBe(rupees(625400));
  });
  it('milestones sum to total and never fall before today', () => {
    const ms = defaultMilestones(1000001, '2026-12-24', '2026-12-20');
    expect(ms.reduce((s, m) => s + m.duePaise, 0)).toBe(1000001);
    expect(ms[1]!.dueDate).toBe('2026-12-20');
    expect(balance(1000, [{ amountPaise: 400 }, { amountPaise: 700 }])).toEqual({ paid: 1100, due: 0, overpaid: 100 });
  });
  it('builds a UPI link', () => {
    const l = upiLink({ upiId: 'hall@okaxis', payeeName: 'Shagun Hall', amountPaise: 2500050, note: 'Token - Sharma wedding' });
    expect(l).toContain('pa=hall%40okaxis');
    expect(l).toContain('am=25000.50');
    expect(l).toContain('pn=Shagun%20Hall');
  });
});

describe('lead score', () => {
  it('explains a hot lead', () => {
    const s = scoreLead({ stage: 'site_visit', source: 'walk_in', budgetPaise: rupees(600000), guests: 400, eventDate: '2027-01-15', dateFlexible: false, firstResponseMinutes: 5, siteVisitDone: true }, rupees(1200), '2026-12-20');
    expect(s.tier).toBe('hot');
    expect(s.reasons.some((r) => r.includes('Visited'))).toBe(true);
  });
  it('cold when budget is far too low and reply was slow', () => {
    const s = scoreLead({ stage: 'new', source: 'instagram', budgetPaise: rupees(100000), guests: 400, eventDate: '2027-08-01', dateFlexible: false, firstResponseMinutes: 600, siteVisitDone: false }, rupees(1200), '2026-12-20');
    expect(s.tier).toBe('cold');
  });
});

describe('enquiry parser', () => {
  it('reads a typical WhatsApp message', () => {
    const p = parseEnquiry("Hi, I'm rahul sharma. Need hall for wedding reception on 14th Feb evening for 400 pax, budget around 6 lakh. Call 98765 43210", '2026-12-20');
    expect(p).toMatchObject({ name: 'Rahul Sharma', phone: '9876543210', guests: 400, budgetPaise: rupees(600000), eventDate: '2027-02-14', slot: 'evening', eventType: 'reception' });
  });
  it('reads numeric dates and k budgets', () => {
    const p = parseEnquiry('birthday party 25/12 lunch 60 guests rs 90k', '2026-12-20');
    expect(p).toMatchObject({ eventDate: '2026-12-25', slot: 'morning', guests: 60, budgetPaise: rupees(90000), eventType: 'birthday' });
  });
});

describe('inventory', () => {
  it('signs and converts', () => {
    expect(signedQty('issue', 5)).toBe(-5);
    expect(signedQty('purchase', 5)).toBe(5);
    expect(signedQty('adjust', -2)).toBe(-2);
    expect(convert(250, 'g', 'kg')).toBe(0.25);
    expect(convert(2, 'dozen', 'pcs')).toBe(24);
    expect(() => convert(1, 'kg', 'l')).toThrow();
  });
  const pkgs = [{ id: 'p1', lines: [{ itemId: 'paneer', qtyPerPlate: 0.08 }, { itemId: 'rice', qtyPerPlate: 0.1 }] }];
  const now = new Date('2026-12-20T00:00:00Z');
  it('reserves stock for upcoming events only', () => {
    const r = reservations(
      [
        { id: 'b1', date: '2026-12-22', status: 'confirmed', guests: 400, packageId: 'p1' },
        { id: 'b2', date: '2026-12-23', status: 'hold', guests: 100, packageId: 'p1', holdExpiresAt: '2026-12-19T00:00:00Z' },
        { id: 'b3', date: '2027-02-01', status: 'confirmed', guests: 100, packageId: 'p1' },
        { id: 'b4', date: '2026-12-24', status: 'cancelled', guests: 100, packageId: 'p1' },
      ],
      pkgs, '2026-12-20', 7, now,
    );
    expect(r).toEqual({ paneer: 32, rice: 40 });
  });
  it('plans reorders: short before low before ok', () => {
    const plan = reorderPlan(
      [
        { itemId: 'paneer', name: 'Paneer', unit: 'kg', onHand: 20, reorderLevel: 5, avgDailyUse: 2, costPaise: rupees(350) },
        { itemId: 'rice', name: 'Rice', unit: 'kg', onHand: 100, reorderLevel: 20, avgDailyUse: 3, costPaise: rupees(80) },
        { itemId: 'oil', name: 'Oil', unit: 'l', onHand: 12, reorderLevel: 10, avgDailyUse: 1, costPaise: rupees(150) },
      ],
      { paneer: 32, rice: 40 }, 7,
    );
    expect(plan.map((p) => [p.itemId, p.status])).toEqual([['paneer', 'short'], ['oil', 'low'], ['rice', 'ok']]);
    expect(plan[0]!.suggestQty).toBe(31);
  });
  it('ranks movers', () => {
    const m = movers([
      { itemId: 'a', name: 'A', usedQty: 100, costPaise: 100, onHand: 1 },
      { itemId: 'b', name: 'B', usedQty: 10, costPaise: 100, onHand: 1 },
      { itemId: 'c', name: 'C', usedQty: 0, costPaise: 100, onHand: 50 },
    ]);
    expect(m.map((x) => x.velocity)).toEqual(['fast', 'slow', 'dead']);
  });
  it('finds leakage', () => {
    const items = new Map([['paneer', { name: 'Paneer', unit: 'kg' as const, costPaise: rupees(350) }]]);
    const r = expectedVsActual({ paneer: 32 }, { paneer: 36 }, items);
    expect(r.rows[0]).toMatchObject({ diff: 4, diffPct: 12.5, diffValuePaise: rupees(1400) });
    expect(r.leakagePaise).toBe(rupees(1400));
  });
});

describe('validation', () => {
  it('rejects bad input with readable messages', () => {
    expect(SpaceInput.safeParse({ name: 'Hall', type: 'hall', capacityMin: 500, capacityMax: 100, basePlatePaise: 1 }).success).toBe(false);
    const bad = LeadInput.safeParse({ name: 'R', phone: 'abc', source: 'walk_in', eventType: 'wedding' });
    expect(bad.success).toBe(false);
  });
});
