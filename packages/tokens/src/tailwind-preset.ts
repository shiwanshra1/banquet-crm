import type { Config } from 'tailwindcss';
import { cssVar, type ColorRole } from './colors';
import { radius, space } from './layout';
import { fontSize } from './typography';

/** Colours are CSS variables: the ThemeProvider swaps their values for dark mode. */
const v = (k: ColorRole) => `rgb(var(${cssVar(k)}) / <alpha-value>)`;
const px = (n: number) => `${n}px`;
const toPx = (scale: Record<string | number, number>) => Object.fromEntries(Object.entries(scale).map(([k, v]) => [k, px(v)]));

/** Shared Tailwind preset (NativeWind in the app, Tailwind in the Phase 2 console). */
const preset = {
  content: [],
  theme: {
    extend: {
      colors: {
        background: { DEFAULT: v('background'), alt: v('backgroundAlt') },
        surface: { DEFAULT: v('surface'), muted: v('surfaceMuted') },
        border: { DEFAULT: v('border'), strong: v('borderStrong') },
        header: { DEFAULT: v('header'), fg: v('onHeader'), muted: v('onHeaderMuted') },
        ink: { DEFAULT: v('ink'), muted: v('inkMuted'), subtle: v('inkSubtle'), inverse: v('inkInverse') },
        primary: { DEFAULT: v('primary'), fill: v('primaryFill'), pressed: v('primaryPressed'), soft: v('primarySoft'), fg: v('onPrimary') },
        action: v('action'),
        success: { DEFAULT: v('success'), fill: v('successFill'), soft: v('successSoft') },
        warning: { DEFAULT: v('warning'), fill: v('warningFill'), soft: v('warningSoft') },
        danger: { DEFAULT: v('danger'), fill: v('dangerFill'), mark: v('dangerMark'), soft: v('dangerSoft'), fg: v('onDanger') },
      },
      fontFamily: { sans: ['NotoSans'], medium: ['NotoSans-Medium'], bold: ['NotoSans-Bold'] },
      fontSize: Object.fromEntries(Object.entries(fontSize).map(([k, f]) => [k === 'bodyLarge' ? 'body-lg' : k, [px(f.size), px(f.lineHeight)] as [string, string]])),
      spacing: { ...toPx(space), tap: '56px' },
      borderRadius: { sm: px(radius.sm), md: px(radius.md), tile: px(radius.tile), button: px(radius.button), card: px(radius.card), xl: px(radius.xl), chip: px(radius.chip) },
      minHeight: { tap: '56px' },
      minWidth: { tap: '56px' },
    },
  },
} satisfies Config;

export default preset;
