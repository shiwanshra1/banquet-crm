import { Hono } from "hono";
import { cors } from "hono/cors";
import {
  BookingSchema,
  LeadSchema,
  PunchMethodSchema,
  calculateQuoteTotals,
  checkSlotConflict,
  classifyMenuMatrix,
  computeEventBomReservations,
  computeStaffingRequirement,
  forecastCommodityDemand,
  hasPermission,
  scoreGuestChurnRisk,
  scoreLeadConversion,
  suggestDynamicPlateRate,
  type Booking,
  type Lead,
  type ShiftAssignment,
  type StaffCommand,
  type UserRole,
} from "@atithiflow/shared";
import {
  DEMO_ATTENDEES,
  DEMO_BOOKINGS,
  DEMO_CATALOG,
  DEMO_COMMANDS,
  DEMO_COMMODITIES,
  DEMO_GUESTS,
  DEMO_KB,
  DEMO_LEADS,
  DEMO_SHIFTS,
  DEMO_SPACES,
  DEMO_STAFF,
} from "./data/demo.ts";

export interface EnvBindings {
  FIREBASE_PROJECT_ID?: string;
}

const state = {
  spaces: [...DEMO_SPACES],
  leads: [...DEMO_LEADS],
  bookings: [...DEMO_BOOKINGS],
  commodities: [...DEMO_COMMODITIES],
  catalog: [...DEMO_CATALOG],
  guests: [...DEMO_GUESTS],
  staff: [...DEMO_STAFF],
  shifts: [...DEMO_SHIFTS],
  commands: [...DEMO_COMMANDS],
  attendees: [...DEMO_ATTENDEES],
  kb: [...DEMO_KB],
};

function getRoleFromHeader(roleHeader: string | undefined): UserRole {
  if (roleHeader === "owner" || roleHeader === "sales" || roleHeader === "kitchen" || roleHeader === "hr" || roleHeader === "staff") {
    return roleHeader;
  }
  return "owner";
}

export const app = new Hono<{ Bindings: EnvBindings }>();

app.use("*", cors());

app.get("/api/v1/health", (c) =>
  c.json({
    ok: true,
    service: "atithiflow-api",
    stack: "Cloudflare Worker + Hono + D1/KV + Firebase Spark",
    timestamp: new Date().toISOString(),
  }),
);

app.get("/api/v1/workspace", (c) => {
  const role = getRoleFromHeader(c.req.header("x-role"));
  const reservations = computeEventBomReservations(state.bookings, state.catalog);
  const forecasts = forecastCommodityDemand(state.commodities, reservations);
  const spaceMap = new Map(state.spaces.map((s) => [s.id, s.basePlateRateInr]));

  const scoredLeads = state.leads.map((lead) => ({
    ...lead,
    mlScore: scoreLeadConversion(lead, spaceMap.get(lead.preferredSpaceId) ?? 1200),
  }));

  const bookingsWithTotals = state.bookings.map((booking) => ({
    ...booking,
    totals: calculateQuoteTotals(booking),
  }));

  return c.json({
    role,
    spaces: state.spaces,
    leads: hasPermission(role, "manage_crm") ? scoredLeads : [],
    bookings: hasPermission(role, "view_beo") ? bookingsWithTotals : [],
    forecasts: hasPermission(role, "manage_inventory") || role === "owner" ? forecasts : [],
    menuMatrix: hasPermission(role, "manage_inventory") || role === "owner" ? classifyMenuMatrix(state.catalog) : [],
    guests: hasPermission(role, "manage_crm")
      ? state.guests.map((g) => ({ ...g, churnRisk: scoreGuestChurnRisk(g) }))
      : [],
    staff: hasPermission(role, "manage_hrms")
      ? state.staff
      : state.staff.map((s) => ({ id: s.id, name: s.name, role: s.role, onDutyToday: s.onDutyToday })),
    shifts: state.shifts,
    commands: state.commands,
    attendees: state.attendees,
    kb: state.kb,
    staffingRecommendation: computeStaffingRequirement(550, 75),
  });
});

app.post("/api/v1/crm/leads", async (c) => {
  const role = getRoleFromHeader(c.req.header("x-role"));
  if (!hasPermission(role, "manage_crm")) return c.json({ error: "Forbidden" }, 403);

  const raw = await c.req.json();
  const parsed = LeadSchema.safeParse({
    ...raw,
    id: raw.id ?? `ld-${Date.now()}`,
    createdAt: raw.createdAt ?? new Date().toISOString().slice(0, 10),
  });
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const lead: Lead = parsed.data;
  state.leads.unshift(lead);
  const space = state.spaces.find((s) => s.id === lead.preferredSpaceId);
  return c.json({ lead, mlScore: scoreLeadConversion(lead, space?.basePlateRateInr ?? 1200) }, 201);
});

app.post("/api/v1/crm/bookings", async (c) => {
  const role = getRoleFromHeader(c.req.header("x-role"));
  if (!hasPermission(role, "manage_crm")) return c.json({ error: "Forbidden" }, 403);

  const raw = await c.req.json();
  const parsed = BookingSchema.safeParse({
    ...raw,
    id: raw.id ?? `bk-${Date.now()}`,
  });
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const candidate: Booking = parsed.data;
  const conflict = checkSlotConflict(state.bookings, {
    spaceId: candidate.spaceId,
    date: candidate.date,
    shift: candidate.shift,
  });
  if (conflict) {
    return c.json(
      {
        error: "Slot conflict detected",
        conflictingBooking: { id: conflict.id, eventTitle: conflict.eventTitle, status: conflict.status },
      },
      409,
    );
  }

  state.bookings.unshift(candidate);
  return c.json({ booking: candidate, totals: calculateQuoteTotals(candidate) }, 201);
});

app.get("/api/v1/ml/insights", (c) => {
  const reservations = computeEventBomReservations(state.bookings, state.catalog);
  const forecasts = forecastCommodityDemand(state.commodities, reservations);
  const menuMatrix = classifyMenuMatrix(state.catalog);
  const spaceMap = new Map(state.spaces.map((s) => [s.id, s.basePlateRateInr]));
  const leadScores = state.leads.map((lead) => scoreLeadConversion(lead, spaceMap.get(lead.preferredSpaceId) ?? 1200));
  const pricing = state.spaces
    .filter((s) => s.type !== "cafe_zone")
    .map((space) => ({
      spaceId: space.id,
      spaceName: space.name,
      baseRateInr: space.basePlateRateInr,
      peakWeekend: suggestDynamicPlateRate({
        basePlateRateInr: space.basePlateRateInr,
        occupancyRate: 0.84,
        daysToEvent: 10,
        isAuspiciousPeakDate: true,
      }),
      weekdayPromo: suggestDynamicPlateRate({
        basePlateRateInr: space.basePlateRateInr,
        occupancyRate: 0.28,
        daysToEvent: 12,
        isAuspiciousPeakDate: false,
      }),
    }));

  return c.json({
    forecasts,
    menuMatrix,
    leadScores,
    dynamicPricing: pricing,
    staffingRecommendation: computeStaffingRequirement(550, 75),
  });
});

app.post("/api/v1/hrms/punch", async (c) => {
  const body = (await c.req.json()) as {
    staffId?: string;
    nfcBadgeUid?: string;
    method?: string;
    area?: string;
  };
  const methodParsed = PunchMethodSchema.safeParse(body.method ?? "nfc_tap");
  if (!methodParsed.success) return c.json({ error: "Invalid punch method" }, 400);

  const staff = state.staff.find(
    (s) => (body.staffId && s.id === body.staffId) || (body.nfcBadgeUid && s.nfcBadgeUid === body.nfcBadgeUid),
  );
  if (!staff) return c.json({ error: "Unknown employee badge or credential" }, 404);

  staff.onDutyToday = true;
  const shift: ShiftAssignment = {
    id: `shf-${Date.now()}`,
    staffId: staff.id,
    date: new Date().toISOString().slice(0, 10),
    shift: "evening",
    startTime: "16:00",
    endTime: "23:30",
    area: body.area ?? "Main Banquet & Cafe Floor",
    checkedIn: true,
    punchMethod: methodParsed.data,
    punchInAt: new Date().toISOString(),
    hoursWorked: 0,
    overtimeHours: 0,
    tipsShareInr: 0,
  };
  state.shifts.unshift(shift);

  return c.json({
    ok: true,
    staff: { id: staff.id, name: staff.name, role: staff.role, portalRole: staff.portalRole },
    shift,
  });
});

app.patch("/api/v1/hrms/commands/:id", async (c) => {
  const id = c.req.param("id");
  const body = (await c.req.json()) as { status?: StaffCommand["status"] };
  const cmd = state.commands.find((item) => item.id === id);
  if (!cmd) return c.json({ error: "Command not found" }, 404);
  if (body.status) cmd.status = body.status;
  return c.json({ command: cmd });
});

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, _env: EnvBindings, _ctx: ExecutionContext) {
    // Cron Trigger: refresh BOM reservations and expire stale tentative holds
    const now = Date.now();
    for (const booking of state.bookings) {
      if (booking.status === "tentative_hold" && booking.holdExpiresAt && Date.parse(booking.holdExpiresAt) < now) {
        booking.status = "cancelled";
      }
    }
  },
};
