import type { Config } from 'tailwindcss';
import tokens from '@atithi/tokens/tailwind-preset';

// nativewind/preset ships no ES module types, so it is loaded with require.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const nativewindPreset = require('nativewind/preset') as Partial<Config>;

/** All colours, radii and sizes come from packages/tokens (pastel palette, UX 1.1 §3.2). */
export default {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  presets: [nativewindPreset, tokens],
} satisfies Config;
