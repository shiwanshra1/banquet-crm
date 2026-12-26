import { describe, expect, it } from 'vitest';
import { hindi } from '../../i18n/src/hindi';
import { UNITS } from '../src/models';

describe('Hindi phrases', () => {
  it('finds plain phrases, whatever the capitals', () => {
    expect(hindi('Check in')).toBe('चेक इन');
    expect(hindi('CHECK IN')).toBe('चेक इन');
  });
  it('puts numbers and money back in the right places', () => {
    expect(hindi('3 of 10 taken')).toBe('10 में से 3 भरे');
    expect(hindi('2 guests arriving today')).toBe('आज 2 मेहमान आएँगे');
    expect(hindi('₹1.2 L due in 7 days')).toBe('7 दिन में ₹1.2 L बाकी');
  });
  it('translates part by part and keeps names', () => {
    expect(hindi('Wedding · Asha Verma · Morning')).toBe('शादी · Asha Verma · सुबह');
    expect(hindi('Fri, 25 Dec 2026')).toBe('शुक्र, 25 दिसंबर 2026');
    expect(hindi('Masala chai')).toBeUndefined();
    expect(hindi('')).toBeUndefined();
  });
  it('reads a clock time with the thin space Android puts before am and pm', () => {
    expect(hindi('Cook · in 5:36\u202fam · out 9:10\u202fpm')).toBe('Cook · आए 5:36\u202fam · गए 9:10\u202fpm');
  });
  it('says which month an advance is cut from, and what moved an item in the store', () => {
    expect(hindi('Cut from salary · Jan 2027')).toBe('सैलरी से कटेगा · जनवरी 2027');
    for (const s of ['Cafe order', 'Purchase order', 'Moved', '1 property', 'Waiting', 'Not approved', 'Issued · -2.5 kg', ...UNITS.map((u) => `Cost per ${u}`)]) expect(hindi(s), s).toMatch(/[\u0900-\u097f]/);
  });
  it('knows months, and one of something as well as many', () => {
    expect(hindi('Dec 2026')).toBe('दिसंबर 2026');
    for (const s of ['1 bill', '3 bills', '1 item', '2 items', '1 dish waiting', '4 dishes waiting', 'Late 1 day', 'No check-out on 2 days']) expect(hindi(s), s).toMatch(/[\u0900-\u097f]/);
  });
});
