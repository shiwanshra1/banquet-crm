/** Noto Sans covers Latin and Devanagari, so Hindi and English look equally good. */
export const fontFamily = {
  sans: ['NotoSans', 'Noto Sans', 'system-ui', 'sans-serif'],
  medium: ['NotoSans-Medium', 'Noto Sans', 'system-ui', 'sans-serif'],
  bold: ['NotoSans-Bold', 'Noto Sans', 'system-ui', 'sans-serif'],
} as const;

/** Headline 28, title 22, body 17, label 15, caption 14 (+ 12 for tab words and badges). */
export const fontSize = {
  tag: { size: 12, lineHeight: 16 },
  caption: { size: 14, lineHeight: 20 },
  label: { size: 15, lineHeight: 20 },
  body: { size: 17, lineHeight: 24 },
  bodyLarge: { size: 17, lineHeight: 24 },
  title: { size: 22, lineHeight: 30 },
  headline: { size: 28, lineHeight: 36 },
  display: { size: 34, lineHeight: 42 },
} as const;
