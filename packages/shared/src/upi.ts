import type { Paise } from './money';

/** Shortens to `n` characters without leaving half an emoji at the end (half an emoji cannot be put in a link). */
const cut = (s: string, n: number) => s.slice(0, n).replace(/[\uD800-\uDBFF]$/, '');

/**
 * UPI deep link (NPCI spec) for a QR or a "Pay" button. Any UPI app can pay it; no gateway, no fees.
 * `am` is rupees with 2 decimals.
 */
export function upiLink(p: { upiId: string; payeeName: string; amountPaise: Paise; note: string; ref?: string }): string {
  const params: Array<[string, string]> = [
    ['pa', p.upiId],
    ['pn', cut(p.payeeName, 40)],
    ['am', (p.amountPaise / 100).toFixed(2)],
    ['cu', 'INR'],
    ['tn', cut(p.note, 60)],
  ];
  if (p.ref) params.push(['tr', cut(p.ref, 35)]);
  return `upi://pay?${params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}
