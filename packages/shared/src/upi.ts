import type { Paise } from './money';

/**
 * UPI deep link (NPCI spec) for a QR or a "Pay" button. Any UPI app can pay it; no gateway, no fees.
 * `am` is rupees with 2 decimals.
 */
export function upiLink(p: { upiId: string; payeeName: string; amountPaise: Paise; note: string; ref?: string }): string {
  const params: Array<[string, string]> = [
    ['pa', p.upiId],
    ['pn', p.payeeName.slice(0, 40)],
    ['am', (p.amountPaise / 100).toFixed(2)],
    ['cu', 'INR'],
    ['tn', p.note.slice(0, 60)],
  ];
  if (p.ref) params.push(['tr', p.ref.slice(0, 35)]);
  return `upi://pay?${params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}
