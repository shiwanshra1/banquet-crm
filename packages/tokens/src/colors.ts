/**
 * Pastel palette (from farms UX_REVAMP_1_1 §3.2): mint-white canvas, white cards with a pale border,
 * blue for actions and links, green for growth and "good", navy text. Swatches under 4.5:1 for small
 * text get a darker `*Text` twin; the bright swatch stays for icons, fills and charts.
 */
export const pastel = {
  bg: '#F3FAF6',
  bgAlt: '#F4F8FD',
  card: '#FFFFFF',
  border: '#D6E4F5',
  borderGreen: '#CFE8DA',
  blue: '#1E88E5',
  blueText: '#1565C0',
  bluePressed: '#0F4C92',
  blueSoft: '#E8F1FC',
  leaf: '#2E9E62',
  leafText: '#1A6B43',
  leafSoft: '#D5F0E0',
  sun: '#FFF3C4',
  sunGlow: '#FFE08A',
  peach: '#FFE4CC',
  amber: '#C2410C',
  lavender: '#E6E3F5',
  rain: '#DCEBFA',
  night: '#2B3A67',
  ink: '#0F172A',
  inkMuted: '#56657A',
  inkSubtle: '#94A3B8',
  danger: '#B42F2F',
  dangerFill: '#D64545',
  dangerSoft: '#FDE2E2',
  white: '#FFFFFF',
} as const;

/** Semantic roles. Components use these, never raw swatches. */
export const color = {
  background: pastel.bg,
  backgroundAlt: pastel.bgAlt,
  surface: pastel.card,
  surfaceMuted: pastel.blueSoft,
  border: pastel.border,
  borderStrong: '#B7CBE6',
  borderGreen: pastel.borderGreen,

  ink: pastel.ink,
  inkMuted: pastel.inkMuted,
  inkSubtle: pastel.inkSubtle,
  inkInverse: pastel.white,

  primary: pastel.blueText,
  primaryFill: pastel.blue,
  primaryPressed: pastel.bluePressed,
  primarySoft: pastel.blueSoft,
  onPrimary: pastel.white,

  success: pastel.leafText,
  successFill: pastel.leaf,
  successSoft: pastel.leafSoft,

  todo: pastel.peach,
  soon: pastel.sun,
  onTodo: pastel.ink,

  warning: pastel.amber,
  warningSoft: pastel.peach,

  danger: pastel.danger,
  dangerFill: pastel.dangerFill,
  dangerSoft: pastel.dangerSoft,
  onDanger: pastel.white,

  lavender: pastel.lavender,
  rain: pastel.rain,
  night: pastel.night,
} as const;

/** Slot / booking status colours (always shown with a word, never colour alone). */
export const statusColor = {
  free: { bg: pastel.leafSoft, fg: pastel.leafText },
  hold: { bg: pastel.sun, fg: pastel.amber },
  confirmed: { bg: pastel.blueSoft, fg: pastel.blueText },
  completed: { bg: pastel.lavender, fg: pastel.night },
  cancelled: { bg: pastel.dangerSoft, fg: pastel.danger },
} as const;

export const chartSeries = [pastel.blue, pastel.leaf, pastel.amber, '#7C6FD6', '#0EA5A4', pastel.dangerFill] as const;
