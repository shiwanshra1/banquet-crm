import { describe, expect, it } from 'vitest';
import { upiLink } from '../src';

const link = (payeeName: string, note = 'Advance') => new URLSearchParams(upiLink({ upiId: 'hall@upi', payeeName, amountPaise: 1_19_500_00, note }).split('?')[1]);

describe('payment QR with long names', () => {
  it('never cuts an emoji in half, which would stop the QR from opening', () => {
    const name = `${'x'.repeat(39)}🎉 Palace`;
    expect(link(name).get('pn')).toBe('x'.repeat(39));
    expect(link('Palace', `${'y'.repeat(59)}🎉`).get('tn')).toBe('y'.repeat(59));
  });
  it('keeps an emoji that fits, and Hindi names', () => {
    expect(link('🎉 Shagun Palace').get('pn')).toBe('🎉 Shagun Palace');
    expect(link('शगुन पैलेस').get('pn')).toBe('शगुन पैलेस');
    expect(link('Shagun Palace').get('am')).toBe('119500.00');
  });
});
