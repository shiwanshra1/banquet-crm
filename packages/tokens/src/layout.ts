/** 4-point spacing scale (dp). */
export const space = { 0: 0, 0.5: 2, 1: 4, 1.5: 6, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 14: 56, 16: 64, 20: 80 } as const;

/** UX 1.1: card 20, tile 14, chip 999, button 16. */
export const radius = { sm: 8, md: 12, tile: 14, button: 16, card: 20, xl: 24, chip: 999 } as const;

/** Minimum touch target. */
export const tapTarget = 56;

/** Shadow `0 4 16 rgba(30,136,229,0.08)` (Android elevation 2). */
export const elevation = {
  card: { shadowColor: '#1E88E5', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  raised: { shadowColor: '#1E88E5', shadowOpacity: 0.16, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 6 },
} as const;

/** Springs, not fixed curves: every animation can be interrupted and settles naturally (Reanimated `withSpring`). */
export const springs = {
  press: { damping: 18, stiffness: 420, mass: 0.6 },
  bounce: { damping: 11, stiffness: 260, mass: 0.7 },
  sheet: { damping: 22, stiffness: 240, mass: 0.9 },
  digit: { damping: 16, stiffness: 180, mass: 0.8 },
} as const;

export const feel = {
  pressScale: 0.95,
  tabSquish: 0.86,
  holdMs: 1500,
  toastMs: 3500,
  sheetDismiss: 0.3,
  flickVelocity: 900,
} as const;

/** Fixed-duration motion (fades, success tick). */
export const motion = { fast: 120, base: 200, slow: 320 } as const;
