import { describe, expect, it } from "vitest";
import { app } from "../src/index";

describe("AtithiFlow Cloudflare Worker API", () => {
  it("returns health and ML insights", async () => {
    const health = await app.request("/api/v1/health");
    expect(health.status).toBe(200);

    const ml = await app.request("/api/v1/ml/insights");
    expect(ml.status).toBe(200);
    const body = (await ml.json()) as { forecasts: unknown[]; menuMatrix: unknown[]; dynamicPricing: unknown[] };
    expect(body.forecasts.length).toBeGreaterThan(0);
    expect(body.menuMatrix.length).toBeGreaterThan(0);
    expect(body.dynamicPricing.length).toBeGreaterThan(0);
  });

  it("blocks double-booking conflicts and enforces RBAC", async () => {
    const forbidden = await app.request("/api/v1/crm/bookings", {
      method: "POST",
      headers: { "content-type": "application/json", "x-role": "staff" },
      body: JSON.stringify({}),
    });
    expect(forbidden.status).toBe(403);

    const conflict = await app.request("/api/v1/crm/bookings", {
      method: "POST",
      headers: { "content-type": "application/json", "x-role": "sales" },
      body: JSON.stringify({
        clientName: "Duplicate Booking",
        eventTitle: "Clash Gala",
        spaceId: "space-royal-hall",
        date: "2026-12-20",
        shift: "full_day",
        status: "confirmed",
        guestCount: 250,
        packageId: "pkg-royal-feast",
        perPlateInr: 1500,
        addons: [],
        milestones: [],
      }),
    });
    expect(conflict.status).toBe(409);
  });

  it("supports NFC tap-in punch and command acknowledgment", async () => {
    const punch = await app.request("/api/v1/hrms/punch", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nfcBadgeUid: "NFC-CAP-001", method: "nfc_tap" }),
    });
    expect(punch.status).toBe(200);

    const cmd = await app.request("/api/v1/hrms/commands/cmd-2", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "acknowledged" }),
    });
    expect(cmd.status).toBe(200);
    const updated = (await cmd.json()) as { command: { status: string } };
    expect(updated.command.status).toBe("acknowledged");

    const consent = await app.request("/api/v1/privacy/consent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        subjectEmail: "owner@atithiflow.app",
        essentialOperational: true,
        biometricOrNfcAttendance: true,
        guestRetentionTriggers: false,
        analyticsAndMlTelemetry: true,
      }),
    });
    expect(consent.status).toBe(201);
  });
});
