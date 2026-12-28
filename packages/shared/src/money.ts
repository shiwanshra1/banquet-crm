/** All money is integer paise. ₹1 = 100 paise. */
export type Paise = number;

export const rupees = (r: number): Paise => Math.round(r * 100);
export const toRupees = (p: Paise): number => p / 100;

/** Indian grouping: 125000 paise*100 → "₹1,25,000". Drops ".00". */
export function formatINR(p: Paise, opts: { decimals?: boolean } = {}): string {
  const neg = p < 0;
  const abs = Math.abs(p);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const s = String(whole);
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  const grouped = rest ? `${rest},${last3}` : last3;
  const dec = opts.decimals || frac !== 0 ? `.${String(frac).padStart(2, '0')}` : '';
  return `${neg ? '-' : ''}₹${grouped}${dec}`;
}

/** Short form for tiles: ₹4.5L, ₹1.2Cr, ₹85K. An amount that would round up to 100K or 100L moves to the next word: ₹1L, ₹1Cr. */
export function formatINRShort(p: Paise): string {
  const r = Math.abs(p) / 100;
  const sign = p < 0 ? '-' : '';
  const trim = (n: number) => String(Number(n.toFixed(1)));
  if (r >= 99.95e5) return `${sign}₹${trim(r / 1e7)}Cr`;
  if (r >= 99.95e3) return `${sign}₹${trim(r / 1e5)}L`;
  if (r >= 999.5) return `${sign}₹${trim(r / 1e3)}K`;
  return `${sign}₹${Math.round(r)}`;
}

/** GST on a taxable amount, split CGST/SGST (intra-state) or IGST (inter-state). Rounded to the paisa. */
export function gstBreakup(taxable: Paise, gstPercent: number, interState = false) {
  const total = Math.round((taxable * gstPercent) / 100);
  if (interState) return { cgst: 0, sgst: 0, igst: total, total };
  const cgst = Math.floor(total / 2);
  return { cgst, sgst: total - cgst, igst: 0, total };
}
