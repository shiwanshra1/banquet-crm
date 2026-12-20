import { Vibration } from 'react-native';

/**
 * Light haptic ticks through Android's own vibrator (the app already holds VIBRATE), so no native
 * module is needed. Kept very short: a tick, not a buzz. No-ops where the phone has no vibrator.
 */
const PATTERN = { tick: 8, tap: 14, success: [0, 12, 60, 18], warning: [0, 24, 50, 24] } as const;
export type Haptic = keyof typeof PATTERN;

export function haptic(kind: Haptic = 'tick'): void {
  try {
    const p = PATTERN[kind];
    Vibration.vibrate(typeof p === 'number' ? p : [...p]);
  } catch {
    // No vibrator: nothing to do.
  }
}
