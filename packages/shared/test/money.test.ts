import { describe, expect, it } from 'vitest';
import { formatINRShort, rupees } from '../src';

describe('short money on tiles', () => {
  it('moves up to the next word instead of showing 100K or 100L', () => {
    expect(formatINRShort(rupees(99_960))).toBe('₹1L');
    expect(formatINRShort(rupees(99_99_999))).toBe('₹1Cr');
    expect(formatINRShort(rupees(999.6))).toBe('₹1K');
    expect(formatINRShort(-rupees(99_999))).toBe('-₹1L');
  });
  it('leaves amounts below the edge alone', () => {
    expect(formatINRShort(rupees(99_940))).toBe('₹99.9K');
    expect(formatINRShort(rupees(99_94_000))).toBe('₹99.9L');
    expect(formatINRShort(rupees(999))).toBe('₹999');
    expect(formatINRShort(0)).toBe('₹0');
  });
});
