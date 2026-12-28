/** Layout uses 8, 16 and 24 only (4 for the hairline gap between an icon and its word); bigger steps are icon and art sizes. */
export const space = { 0: 0, 0.5: 2, 1: 4, 1.5: 6, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 14: 56, 16: 64, 20: 80 } as const;

/** Cards 20, tiles 16, chips and round buttons fully round. */
export const radius = { sm: 8, md: 12, tile: 16, button: 16, card: 20, xl: 24, chip: 999 } as const;

/** The area that reacts to touch. */
export const tapTarget = 56;
/** What a button looks like: 48 tall, 8 between buttons. */
export const buttonHeight = 48;

/** Shadow `0 4 16 rgba(6,54,109,0.08)` (Android elevation 2). */
export const elevation = {
  card: { shadowColor: '#06366D', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
  raised: { shadowColor: '#06366D', shadowOpacity: 0.16, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 4 },
} as const;

/** Springs, not fixed curves: every animation can be interrupted and settles naturally (Reanimated `withSpring`). */
export const springs = {
  press: { damping: 18, stiffness: 420, mass: 0.6 },
  /** Switches. */
  bounce: { damping: 19, stiffness: 260, mass: 0.7 },
  sheet: { damping: 28, stiffness: 240, mass: 0.9 },
  /** Cards and messages that pop up: about 5% past the mark, still in 0.3 s. */
  card: { damping: 28, stiffness: 400, mass: 1 },
  digit: { damping: 16, stiffness: 180, mass: 0.8 },
} as const;

export const feel = {
  pressScale: 0.95,
  tabSquish: 0.86,
  holdMs: 1500,
  toastMs: 3500,
  sheetDismiss: 0.3,
  flickVelocity: 900,
  /** Pull to refresh: the finger moves all the way, the list only this much. */
  pullRatio: 0.35,
} as const;

/** Fixed-duration motion (fades, success tick). */
export const motion = { fast: 120, base: 200, slow: 320 } as const;
