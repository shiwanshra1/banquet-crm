/**
 * Apple HIG / iOS-inspired neutral & system palette (brand-agnostic, no Apple logos).
 */
export const palette = {
  // Grouped canvas & elevated surfaces
  canvasGrouped: "#F2F2F7",
  surfaceCard: "#FFFFFF",
  surfaceSecondary: "#F9F9FB",
  separator: "#E5E5EA",

  // Typography
  labelPrimary: "#1C1C1E",
  labelSecondary: "#636366",
  labelTertiary: "#8E8E93",

  // System accents
  systemBlue: "#007AFF",
  systemGreen: "#34C759",
  systemOrange: "#FF9500",
  systemRed: "#FF3B30",
  systemIndigo: "#5856D6",
  systemTeal: "#30B0C7",
} as const;

export const radius = {
  card: "16px",
  control: "12px",
  pill: "9999px",
} as const;
