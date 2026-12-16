import type { Booking, GuestProfile, Lead, ShiftSlot } from "../models/crm.ts";
import type { Commodity, MenuOrPackageItem } from "../models/inventory.ts";

/**
 * Checks whether a space + date + shift collides with any active booking.
 * `full_day` collides with both `morning` and `evening`, and vice versa.
 */
export function checkSlotConflict(
  existingBookings: ReadonlyArray<Booking>,
  candidate: { spaceId: string; date: string; shift: ShiftSlot; ignoreBookingId?: string },
): Booking | undefined {
  return existingBookings.find((b) => {
    if (b.id === candidate.ignoreBookingId) return false;
    if (b.status === "cancelled") return false;
    if (b.spaceId !== candidate.spaceId || b.date !== candidate.date) return false;
    if (b.shift === "full_day" || candidate.shift === "full_day") return true;
    return b.shift === candidate.shift;
  });
}

export function calculateQuoteTotals(booking: Pick<Booking, "guestCount" | "perPlateInr" | "addons" | "gstPercent" | "milestones">) {
  const plateSubtotal = booking.guestCount * booking.perPlateInr;
  const addonsTotal = booking.addons.reduce((sum, item) => sum + item.amountInr, 0);
  const taxableAmount = plateSubtotal + addonsTotal;
  const gstAmount = Math.round((taxableAmount * booking.gstPercent) / 100);
  const grandTotal = taxableAmount + gstAmount;
  const paidTotal = booking.milestones.reduce((sum, m) => sum + m.paidInr, 0);
  const balanceDue = Math.max(0, grandTotal - paidTotal);
  return { plateSubtotal, addonsTotal, taxableAmount, gstAmount, grandTotal, paidTotal, balanceDue };
}

/**
 * Computes raw commodity requirements for a list of confirmed/tentative event bookings
 * using recipe BOMs, separating cafe operational burn from event reservations.
 */
export function computeEventBomReservations(
  bookings: ReadonlyArray<Booking>,
  catalog: ReadonlyArray<MenuOrPackageItem>,
): Record<string, number> {
  const itemMap = new Map(catalog.map((item) => [item.id, item]));
  const reserved: Record<string, number> = {};

  for (const booking of bookings) {
    if (booking.status !== "confirmed" && booking.status !== "tentative_hold") continue;
    const pkg = itemMap.get(booking.packageId);
    if (!pkg) continue;
    for (const ing of pkg.ingredients) {
      reserved[ing.commodityId] = (reserved[ing.commodityId] ?? 0) + ing.qtyPerUnit * booking.guestCount;
    }
  }
  return reserved;
}

export interface CommodityForecast {
  commodityId: string;
  name: string;
  unit: string;
  availableStock: number;
  reservedForEvents: number;
  predicted7dCafeBurn: number;
  total7dNeed: number;
  suggestedReorderQty: number;
  velocityTag: "fast" | "steady" | "slow";
  daysOfCover: number;
}

/**
 * Lightweight edge ML demand forecaster: exponentially weighted moving average (EWMA)
 * blended with weekend uplift and locked banquet BOM demand.
 */
export function forecastCommodityDemand(
  commodities: ReadonlyArray<Commodity>,
  eventReservations: Record<string, number>,
): CommodityForecast[] {
  return commodities.map((c) => {
    const history = c.dailyHistory7d;
    let ewma = history[0] ?? 0;
    const alpha = 0.35;
    for (let i = 1; i < history.length; i += 1) {
      ewma = alpha * (history[i] ?? 0) + (1 - alpha) * ewma;
    }

    const avgDailyBurn = Math.max(0.1, Number(ewma.toFixed(2)));
    const predicted7dCafeBurn = Math.ceil(avgDailyBurn * 7 * 1.08);
    const reservedForEvents = Math.ceil(eventReservations[c.id] ?? c.reservedForEvents);
    const availableStock = Math.max(0, Number((c.physicalStock - reservedForEvents).toFixed(2)));
    const total7dNeed = predicted7dCafeBurn + reservedForEvents;
    const targetBuffer = total7dNeed + c.reorderThreshold;
    const suggestedReorderQty = Math.max(0, Math.ceil(targetBuffer - c.physicalStock));
    const daysOfCover = Number((c.physicalStock / avgDailyBurn).toFixed(1));

    let velocityTag: "fast" | "steady" | "slow" = "steady";
    if (daysOfCover <= 4 || avgDailyBurn >= c.reorderThreshold * 0.4) {
      velocityTag = "fast";
    } else if (daysOfCover >= 18) {
      velocityTag = "slow";
    }

    return {
      commodityId: c.id,
      name: c.name,
      unit: c.unit,
      availableStock,
      reservedForEvents,
      predicted7dCafeBurn,
      total7dNeed,
      suggestedReorderQty,
      velocityTag,
      daysOfCover,
    };
  });
}

export interface LeadScoreResult {
  leadId: string;
  score: number;
  tier: "Hot" | "Warm" | "Cold";
  reasons: string[];
}

/**
 * Logistic-inspired weighted conversion scoring model for banquet & group inquiries.
 */
export function scoreLeadConversion(lead: Lead, spaceBaseRate: number): LeadScoreResult {
  let logit = -0.35;
  const reasons: string[] = [];

  if (lead.siteVisitDone) {
    logit += 1.25;
    reasons.push("Site visit completed (+28%)");
  }
  if (lead.responseMinutes <= 15) {
    logit += 0.65;
    reasons.push("Fast first response <= 15m");
  } else if (lead.responseMinutes > 120) {
    logit -= 0.55;
    reasons.push("Slow initial response > 2h");
  }

  const impliedBudgetPerPlate = lead.budgetInr / Math.max(1, lead.estimatedGuests);
  if (impliedBudgetPerPlate >= spaceBaseRate) {
    logit += 0.8;
    reasons.push("Budget covers base plate rate");
  } else {
    logit -= 0.45;
    reasons.push("Budget below space base rate");
  }

  if (lead.dateFlexible) {
    logit += 0.35;
    reasons.push("Flexible event date");
  }
  if (lead.source === "walk_in" || lead.source === "corporate") {
    logit += 0.45;
    reasons.push(`High-intent channel (${lead.source})`);
  }
  if (lead.stage === "tentative_hold" || lead.stage === "tasting") {
    logit += 0.9;
    reasons.push(`Advanced stage (${lead.stage})`);
  }

  const prob = 1 / (1 + Math.exp(-logit));
  const score = Math.min(99, Math.max(5, Math.round(prob * 100)));
  const tier = score >= 70 ? "Hot" : score >= 45 ? "Warm" : "Cold";

  return { leadId: lead.id, score, tier, reasons };
}

export type MenuQuadrant = "Star" | "Plowhorse" | "Puzzle" | "Dog";

export interface MenuMatrixItem {
  id: string;
  name: string;
  channel: "cafe" | "banquet_package";
  unitsSold30d: number;
  unitMarginInr: number;
  totalProfit30d: number;
  quadrant: MenuQuadrant;
  recommendation: string;
}

export function classifyMenuMatrix(items: ReadonlyArray<MenuOrPackageItem>): MenuMatrixItem[] {
  if (items.length === 0) return [];
  const sortedUnits = [...items].map((i) => i.unitsSold30d).sort((a, b) => a - b);
  const sortedMargins = [...items].map((i) => i.sellingPriceInr - i.foodCostInr).sort((a, b) => a - b);
  const mid = Math.floor(items.length / 2);
  const medianUnits = sortedUnits[mid] ?? 0;
  const medianMargin = sortedMargins[mid] ?? 0;

  return items.map((item) => {
    const unitMarginInr = item.sellingPriceInr - item.foodCostInr;
    const highPop = item.unitsSold30d >= medianUnits;
    const highMargin = unitMarginInr >= medianMargin;
    let quadrant: MenuQuadrant = "Dog";
    let recommendation = "Bundle as add-on or phase out to free inventory.";

    if (highPop && highMargin) {
      quadrant = "Star";
      recommendation = "Feature prominently in quotes & cafe specials.";
    } else if (highPop && !highMargin) {
      quadrant = "Plowhorse";
      recommendation = "Slightly trim portion cost or pair with high-margin drinks.";
    } else if (!highPop && highMargin) {
      quadrant = "Puzzle";
      recommendation = "Upsell during tasting & weekend combos.";
    }

    return {
      id: item.id,
      name: item.name,
      channel: item.channel,
      unitsSold30d: item.unitsSold30d,
      unitMarginInr,
      totalProfit30d: unitMarginInr * item.unitsSold30d,
      quadrant,
      recommendation,
    };
  });
}

export interface StaffingPlan {
  totalGuests: number;
  recommended: {
    captains: number;
    servers: number;
    chefs: number;
    kitchenPrep: number;
    valets: number;
    housekeeping: number;
  };
  totalRecommendedHeadcount: number;
}

/**
 * Predicts hospitality staffing ratios from confirmed banquet pax + forecasted cafe covers.
 */
export function computeStaffingRequirement(banquetGuests: number, cafeCoversForecast: number): StaffingPlan {
  const totalGuests = banquetGuests + cafeCoversForecast;
  const captains = Math.max(1, Math.ceil(totalGuests / 75));
  const servers = Math.max(2, Math.ceil(banquetGuests / 22) + Math.ceil(cafeCoversForecast / 16));
  const chefs = Math.max(2, Math.ceil(totalGuests / 80));
  const kitchenPrep = Math.max(2, Math.ceil(totalGuests / 65));
  const valets = banquetGuests > 0 ? Math.max(2, Math.ceil(banquetGuests / 90)) : 1;
  const housekeeping = Math.max(1, Math.ceil(totalGuests / 100));

  const recommended = { captains, servers, chefs, kitchenPrep, valets, housekeeping };
  const totalRecommendedHeadcount = captains + servers + chefs + kitchenPrep + valets + housekeeping;
  return { totalGuests, recommended, totalRecommendedHeadcount };
}

export function suggestDynamicPlateRate(params: {
  basePlateRateInr: number;
  occupancyRate: number;
  daysToEvent: number;
  isAuspiciousPeakDate: boolean;
}) {
  let multiplier = 1;
  const drivers: string[] = [];

  if (params.isAuspiciousPeakDate) {
    multiplier += 0.15;
    drivers.push("+15% auspicious/peak date demand");
  }
  if (params.occupancyRate >= 0.75) {
    multiplier += 0.1;
    drivers.push("+10% high venue occupancy");
  } else if (params.occupancyRate < 0.35 && params.daysToEvent <= 21) {
    multiplier -= 0.1;
    drivers.push("-10% last-minute slot fill incentive");
  }

  return {
    suggestedRateInr: Math.round((params.basePlateRateInr * multiplier) / 10) * 10,
    multiplier: Number(multiplier.toFixed(2)),
    drivers,
  };
}

export function scoreGuestChurnRisk(guest: GuestProfile): "High" | "Medium" | "Low" {
  if (guest.daysSinceLastVisit >= 45 && guest.visitsCount >= 3) return "High";
  if (guest.daysSinceLastVisit >= 25) return "Medium";
  return "Low";
}
