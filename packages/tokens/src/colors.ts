/**
 * Blue and white palette (docs/UI_PREFERENCES.md): 65% white and light blue, 20% navy and royal blue,
 * 10% blue surfaces and borders, 5% green, amber and red for status only. Two schemes, same roles.
 */
export type Scheme = 'light' | 'dark';

const light = {
  background: '#F2F7FC',
  backgroundAlt: '#E8F1FA',
  surface: '#FFFFFF',
  surfaceMuted: '#E8F1FA',
  border: '#C9D9EA',
  borderStrong: '#C9D9EA',

  /** App header: Deep Navy with white words. */
  header: '#06366D',
  onHeader: '#FFFFFF',
  onHeaderMuted: '#C9D9EA',

  ink: '#101828',
  inkMuted: '#526174',
  /** Placeholders and disabled labels only: too faint for real reading. */
  inkSubtle: '#8996A7',
  inkInverse: '#FFFFFF',

  /** Blue words and icons. Filled buttons use `primaryFill` (white words must stay readable on it). */
  primary: '#0755A6',
  primaryFill: '#0755A6',
  primaryPressed: '#06366D',
  primarySoft: '#DCEBFA',
  onPrimary: '#FFFFFF',
  /** Selected tab icon, highlights, focus ring. Never under small white text. */
  action: '#1479D4',

  success: '#157347',
  successFill: '#198754',
  successSoft: '#DDF3E6',

  warning: '#8A5300',
  warningFill: '#E69A24',
  warningSoft: '#FDEFD9',

  danger: '#B42F2F',
  /** Under white words. */
  dangerFill: '#B42F2F',
  /** Dots, icons and chart marks. */
  dangerMark: '#D94848',
  dangerSoft: '#FBE3E3',
  onDanger: '#FFFFFF',

  /** Toasts and other raised dark surfaces. */
  toast: '#06366D',
  shade: '#06366D',

  chart1: '#0755A6',
  chart2: '#5BA3E6',
  chart3: '#06366D',
  chart4: '#A3C8EC',
  chart5: '#198754',
  chart6: '#8996A7',
};
export type ColorRole = keyof typeof light;
export type Palette = Record<ColorRole, string>;

const dark: Palette = {
  background: '#081426',
  backgroundAlt: '#162B48',
  surface: '#0F2038',
  surfaceMuted: '#162B48',
  border: '#26405F',
  borderStrong: '#3A5879',

  header: '#051B36',
  onHeader: '#EEF4FB',
  onHeaderMuted: '#A9BACF',

  ink: '#EEF4FB',
  inkMuted: '#A9BACF',
  inkSubtle: '#7F93AB',
  inkInverse: '#FFFFFF',

  primary: '#8CC1F5',
  primaryFill: '#1467BE',
  primaryPressed: '#0755A6',
  primarySoft: '#1B3558',
  onPrimary: '#FFFFFF',
  action: '#8CC1F5',

  success: '#7ED3A0',
  successFill: '#198754',
  successSoft: '#12372C',

  warning: '#F5C06A',
  warningFill: '#F5C06A',
  warningSoft: '#3A2D16',

  danger: '#FF9D94',
  dangerFill: '#B42F2F',
  dangerMark: '#FF9D94',
  dangerSoft: '#43222A',
  onDanger: '#FFFFFF',

  toast: '#1B3558',
  shade: '#000000',

  chart1: '#8CC1F5',
  chart2: '#3D86D1',
  chart3: '#DCEBFA',
  chart4: '#5C7FA6',
  chart5: '#7ED3A0',
  chart6: '#A9BACF',
};

export const palettes: Record<Scheme, Palette> = { light, dark };

let current: Scheme = 'light';
/** The app's ThemeProvider calls this before it renders; `color.x` then reads the right scheme. */
export const setScheme = (s: Scheme) => {
  current = s;
};
export const getScheme = () => current;

/**
 * Live colours for JS (icons, charts, animations). Always read inside a component that calls `useTheme()`,
 * never at module level, or the value freezes in one scheme. Classes (`bg-surface`) switch on their own.
 */
export const color = Object.defineProperties(
  {},
  Object.fromEntries((Object.keys(light) as ColorRole[]).map((k) => [k, { enumerable: true, get: () => palettes[current][k] }])),
) as Readonly<Palette>;

/** Slot / booking status colours (always shown with a word, never colour alone). */
export type BookingState = 'free' | 'hold' | 'confirmed' | 'completed' | 'cancelled';
export const statusColor = (s: string): { bg: string; fg: string } => {
  switch (s as BookingState) {
    case 'hold': return { bg: color.warningSoft, fg: color.warning };
    case 'confirmed': return { bg: color.primarySoft, fg: color.primary };
    case 'completed': return { bg: color.successSoft, fg: color.success };
    case 'cancelled': return { bg: color.dangerSoft, fg: color.danger };
    default: return { bg: color.surfaceMuted, fg: color.inkMuted };
  }
};

export const chartSeries = () => [color.chart1, color.chart2, color.chart3, color.chart4, color.chart5, color.chart6];

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`).replace(/(\d)/, '-$1');
export const cssVar = (k: ColorRole) => `--c-${kebab(k)}`;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
/** `{ '--c-surface': '255 255 255', … }` for NativeWind `vars()`. */
export const cssVars = (s: Scheme): Record<string, string> => Object.fromEntries((Object.keys(light) as ColorRole[]).map((k) => [cssVar(k), rgb(palettes[s][k])]));
