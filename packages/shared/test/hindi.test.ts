import { describe, expect, it } from 'vitest';
import { hindi } from '../../i18n/src/hindi';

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
});
