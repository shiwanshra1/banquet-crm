/** Noto Sans covers Latin and Devanagari, so Hindi and English look equally good. */
export const fontFamily = {
  sans: ['NotoSans', 'Noto Sans', 'system-ui', 'sans-serif'],
  medium: ['NotoSans-Medium', 'Noto Sans', 'system-ui', 'sans-serif'],
  bold: ['NotoSans-Bold', 'Noto Sans', 'system-ui', 'sans-serif'],
} as const;

export const fontSize = {
  tag: { size: 12, lineHeight: 16 },
  caption: { size: 14, lineHeight: 20 },
  label: { size: 15, lineHeight: 20 },
  body: { size: 16, lineHeight: 24 },
  bodyLarge: { size: 18, lineHeight: 26 },
  title: { size: 20, lineHeight: 28 },
  headline: { size: 26, lineHeight: 34 },
  display: { size: 34, lineHeight: 42 },
} as const;
