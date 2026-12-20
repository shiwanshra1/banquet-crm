import type { Config } from 'tailwindcss';
import { color } from './colors';
import { radius, space } from './layout';

const px = (n: number) => `${n}px`;
const toPx = (scale: Record<string | number, number>) => Object.fromEntries(Object.entries(scale).map(([k, v]) => [k, px(v)]));

/** Shared Tailwind preset (NativeWind in the app, Tailwind in the Phase 2 console). */
const preset = {
  content: [],
  theme: {
    extend: {
      colors: {
        background: { DEFAULT: color.background, alt: color.backgroundAlt },
        surface: { DEFAULT: color.surface, muted: color.surfaceMuted },
        border: { DEFAULT: color.border, green: color.borderGreen },
        ink: { DEFAULT: color.ink, muted: color.inkMuted, subtle: color.inkSubtle, inverse: color.inkInverse },
        primary: { DEFAULT: color.primary, fill: color.primaryFill, pressed: color.primaryPressed, soft: color.primarySoft, fg: color.onPrimary },
        success: { DEFAULT: color.success, fill: color.successFill, soft: color.successSoft },
        todo: { DEFAULT: color.todo, fg: color.onTodo },
        soon: color.soon,
        warning: { DEFAULT: color.warning, soft: color.warningSoft },
        danger: { DEFAULT: color.danger, fill: color.dangerFill, soft: color.dangerSoft, fg: color.onDanger },
        lavender: color.lavender,
        rain: color.rain,
        night: color.night,
      },
      fontFamily: { sans: ['NotoSans'], medium: ['NotoSans-Medium'], bold: ['NotoSans-Bold'] },
      fontSize: {
        tag: ['12px', '16px'],
        caption: ['14px', '20px'],
        label: ['15px', '20px'],
        body: ['16px', '24px'],
        'body-lg': ['18px', '26px'],
        title: ['20px', '28px'],
        headline: ['26px', '34px'],
        display: ['34px', '42px'],
      },
      spacing: { ...toPx(space), tap: '56px' },
      borderRadius: { sm: px(radius.sm), md: px(radius.md), tile: px(radius.tile), button: px(radius.button), card: px(radius.card), xl: px(radius.xl), chip: px(radius.chip) },
      minHeight: { tap: '56px' },
      minWidth: { tap: '56px' },
    },
  },
} satisfies Config;

export default preset;
