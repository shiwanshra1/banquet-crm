import { describe, expect, it } from "vitest";
import {
  calculateQuoteTotals,
  checkSlotConflict,
  classifyMenuMatrix,
  computeEventBomReservations,
  computeStaffingRequirement,
  forecastCommodityDemand,
  scoreLeadConversion,
  suggestDynamicPlateRate,
} from "../src/engine/math.ts";
import type { Booking, Commodity, Lead, MenuOrPackageItem } from "../src/index.ts";

describe("AtithiFlow shared engines", () => {
  it("prevents double-booking across morning/evening vs full_day", () => {
    const existing: Booking[] = [
      {
        id: "bk-1",
        clientName: "Sharma Family",
        eventTitle: "Sharma Sangeet",
        spaceId: "hall-grand",
        date: "2026-12-24",
        shift: "evening",
        status: "confirmed",
        guestCount: 350,
        packageId: "pkg-royal",
        perPlateInr: 1450,
        gstPercent: 18,
        addons: [],
        milestones: [],
        beoNotes: "",
        roomsBlocked: 10,
      },
    ];

    expect(checkSlotConflict(existing, { spaceId: "hall-grand", date: "2026-12-24", shift: "full_day" })).toBeDefined();
    expect(checkSlotConflict(existing, { spaceId: "hall-grand", date: "2026-12-24", shift: "morning" })).toBeUndefined();
  });

  it("computes quote totals, BOM reservations, and commodity forecasts", () => {
    const bookings: Booking[] = [
      {
        id: "bk-2",
        clientName: "Verma Corp",
        eventTitle: "Annual Gala",
        spaceId: "hall-grand",
        date: "2026-12-28",
        shift: "evening",
        status: "confirmed",
        guestCount: 200,
        packageId: "pkg-gala",
        perPlateInr: 1200,
        gstPercent: 18,
        addons: [{ id: "a1", label: "AV & Stage", amountInr: 25000 }],
        milestones: [{ id: "m1", label: "Token", dueDate: "2026-12-16", amountInr: 100000, paidInr: 100000, status: "paid" }],
        beoNotes: "",
        roomsBlocked: 0,
      },
    ];

    const totals = calculateQuoteTotals(bookings[0]!);
    expect(totals.taxableAmount).toBe(265000);
    expect(totals.balanceDue).toBe(212700);

    const catalog: MenuOrPackageItem[] = [
      {
        id: "pkg-gala",
        name: "Gala Dinner",
        channel: "banquet_package",
        sellingPriceInr: 1200,
        foodCostInr: 420,
        unitsSold30d: 450,
        ingredients: [{ commodityId: "com-chicken", qtyPerUnit: 0.25 }],
      },
    ];

    const reserved = computeEventBomReservations(bookings, catalog);
    expect(reserved["com-chicken"]).toBe(50);

    const commodities: Commodity[] = [
      {
        id: "com-chicken",
        sku: "CHK-01",
        name: "Chicken Breast (Boneless)",
        category: "protein",
        unit: "kg",
        physicalStock: 65,
        reservedForEvents: 0,
        reorderThreshold: 25,
        unitCostInr: 320,
        shelfLifeDays: 4,
        dailyHistory7d: [12, 14, 11, 15, 18, 22, 19],
      },
    ];

    const forecast = forecastCommodityDemand(commodities, reserved);
    expect(forecast[0]?.availableStock).toBe(15);
    expect(forecast[0]?.velocityTag).toBe("fast");
    expect(forecast[0]?.suggestedReorderQty).toBeGreaterThan(0);
  });

  it("scores leads, classifies menu matrix, prices dynamically, and calculates staffing", () => {
    const lead: Lead = {
      id: "ld-1",
      clientName: "Mehta Wedding",
      phone: "+919876543210",
      source: "walk_in",
      eventType: "wedding",
      preferredSpaceId: "hall-grand",
      preferredDate: "2026-12-30",
      shift: "evening",
      estimatedGuests: 400,
      budgetInr: 650000,
      stage: "tentative_hold",
      responseMinutes: 8,
      siteVisitDone: true,
      dateFlexible: true,
      notes: "",
      createdAt: "2026-12-16",
    };

    const score = scoreLeadConversion(lead, 1400);
    expect(score.tier).toBe("Hot");
    expect(score.score).toBeGreaterThanOrEqual(80);

    const matrix = classifyMenuMatrix([
      { id: "1", name: "Truffle Chicken", channel: "cafe", sellingPriceInr: 480, foodCostInr: 140, unitsSold30d: 240, ingredients: [] },
      { id: "2", name: "Cold Brew", channel: "cafe", sellingPriceInr: 220, foodCostInr: 35, unitsSold30d: 40, ingredients: [] },
      { id: "3", name: "Plain Toast", channel: "cafe", sellingPriceInr: 90, foodCostInr: 30, unitsSold30d: 260, ingredients: [] },
      { id: "4", name: "Quinoa Bowl", channel: "cafe", sellingPriceInr: 210, foodCostInr: 120, unitsSold30d: 25, ingredients: [] },
    ]);
    expect(matrix.find((m) => m.id === "1")?.quadrant).toBe("Star");
    expect(matrix.find((m) => m.id === "4")?.quadrant).toBe("Dog");

    const dynamic = suggestDynamicPlateRate({
      basePlateRateInr: 1400,
      occupancyRate: 0.82,
      daysToEvent: 14,
      isAuspiciousPeakDate: true,
    });
    expect(dynamic.suggestedRateInr).toBeGreaterThan(1400);

    const staffing = computeStaffingRequirement(400, 80);
    expect(staffing.totalRecommendedHeadcount).toBeGreaterThan(20);
  });
});
