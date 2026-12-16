"use client";

import { useState } from "react";
import {
  classifyMenuMatrix,
  computeEventBomReservations,
  computeStaffingRequirement,
  forecastCommodityDemand,
  suggestDynamicPlateRate,
  type Booking,
  type Commodity,
  type EventAttendee,
  type KnowledgeArticle,
  type MenuOrPackageItem,
  type PunchMethod,
  type ShiftAssignment,
  type Space,
  type StaffCommand,
  type StaffMember,
} from "@atithiflow/shared";
import { BookOpen, Cpu, Fingerprint, Nfc, QrCode, ShieldCheck, TrendingUp } from "lucide-react";

export function InventoryAndVelocityScreen({
  commodities,
  bookings,
  catalog,
  kb,
}: {
  commodities: Commodity[];
  bookings: Booking[];
  catalog: MenuOrPackageItem[];
  kb: KnowledgeArticle[];
}) {
  const reservations = computeEventBomReservations(bookings, catalog);
  const forecasts = forecastCommodityDemand(commodities, reservations);

  return (
    <div className="space-y-4">
      <div className="hig-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-[#1C1C1E]">Scale Inventory & Event BOM Reservations</h2>
            <p className="text-xs text-[#636366]">
              Separates physical kitchen stock from quantities locked by confirmed banquet headcounts.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-[#007AFF]/10 text-[#007AFF] text-xs font-semibold">
            {forecasts.filter((f) => f.suggestedReorderQty > 0).length} Reorder Alerts
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {commodities.map((c) => {
            const f = forecasts.find((item) => item.commodityId === c.id)!;
            const freePct = Math.min(100, Math.round((f.availableStock / Math.max(1, c.physicalStock)) * 100));
            return (
              <div key={c.id} className="rounded-2xl bg-[#F2F2F7] p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase text-[#636366]">{c.sku} · {c.category}</p>
                    <h3 className="text-sm font-semibold text-[#1C1C1E]">{c.name}</h3>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                      f.velocityTag === "fast"
                        ? "bg-[#FF3B30]/12 text-[#FF3B30]"
                        : f.velocityTag === "slow"
                          ? "bg-[#FF9500]/15 text-[#B45309]"
                          : "bg-[#34C759]/15 text-[#15803D]"
                    }`}
                  >
                    {f.velocityTag} moving
                  </span>
                </div>

                <div className="h-2 w-full rounded-full bg-black/10 overflow-hidden">
                  <div className="h-full rounded-full bg-[#007AFF]" style={{ width: `${freePct}%` }} />
                </div>

                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <div>
                    <span className="text-[#636366]">Physical</span>
                    <p className="font-semibold text-[#1C1C1E]">{c.physicalStock} {c.unit}</p>
                  </div>
                  <div>
                    <span className="text-[#636366]">Event Locked</span>
                    <p className="font-semibold text-[#5856D6]">{f.reservedForEvents} {c.unit}</p>
                  </div>
                  <div>
                    <span className="text-[#636366]">Free Stock</span>
                    <p className="font-semibold text-[#15803D]">{f.availableStock} {c.unit}</p>
                  </div>
                </div>

                <p className="text-[11px] text-[#636366] border-t border-black/5 pt-2">
                  7d Cafe Burn: <strong>{f.predicted7dCafeBurn} {c.unit}</strong> · Cover: <strong>{f.daysOfCover}d</strong>
                  {f.suggestedReorderQty > 0 ? (
                    <span className="text-[#FF3B30] font-semibold"> · Reorder +{f.suggestedReorderQty} {c.unit}</span>
                  ) : (
                    <span className="text-[#15803D]"> · Stock Healthy</span>
                  )}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="hig-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[#1C1C1E]">Sales Velocity Infographics</h3>
            <TrendingUp className="w-4 h-4 text-[#007AFF]" />
          </div>
          <div className="space-y-2.5">
            {catalog
              .slice()
              .sort((a, b) => b.unitsSold30d - a.unitsSold30d)
              .map((item) => {
                const widthPct = Math.max(8, Math.round((item.unitsSold30d / 1450) * 100));
                return (
                  <div key={item.id} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-[#1C1C1E]">{item.name}</span>
                      <span className="text-[#636366]">{item.unitsSold30d} units (30d)</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#F2F2F7] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          item.unitsSold30d >= 400 ? "bg-[#34C759]" : item.unitsSold30d >= 150 ? "bg-[#007AFF]" : "bg-[#FF9500]"
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
          </div>
        </div>

        <div className="hig-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[#1C1C1E]">Operations Knowledge Base & SOPs</h3>
            <BookOpen className="w-4 h-4 text-[#007AFF]" />
          </div>
          <div className="space-y-2.5">
            {kb.map((art) => (
              <div key={art.id} className="rounded-2xl bg-[#F2F2F7] p-3.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase text-[#007AFF]">{art.category.replace("_", " ")}</span>
                  <span className="text-[11px] text-[#8E8E93]">{art.updatedAt}</span>
                </div>
                <p className="text-sm font-semibold text-[#1C1C1E]">{art.title}</p>
                <p className="text-xs text-[#636366]">{art.summary}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function MlIntelligenceScreen({
  catalog,
  spaces,
}: {
  catalog: MenuOrPackageItem[];
  spaces: Space[];
}) {
  const matrix = classifyMenuMatrix(catalog);
  const [occupancy, setOccupancy] = useState(80);
  const [auspicious, setAuspicious] = useState(true);

  return (
    <div className="space-y-4">
      <div className="hig-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-[#1C1C1E]">Edge ML Menu Engineering Matrix</h2>
            <p className="text-xs text-[#636366]">Classifies dishes and banquet packages by popularity and contribution margin.</p>
          </div>
          <Cpu className="w-5 h-5 text-[#5856D6]" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {matrix.map((m) => (
            <div key={m.id} className="rounded-2xl bg-[#F2F2F7] p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#1C1C1E]">{m.name}</span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                    m.quadrant === "Star"
                      ? "bg-[#34C759]/15 text-[#15803D]"
                      : m.quadrant === "Puzzle"
                        ? "bg-[#5856D6]/15 text-[#5856D6]"
                        : m.quadrant === "Plowhorse"
                          ? "bg-[#007AFF]/12 text-[#007AFF]"
                          : "bg-[#FF9500]/15 text-[#B45309]"
                  }`}
                >
                  {m.quadrant}
                </span>
              </div>
              <p className="text-xs text-[#636366]">
                Margin ₹{m.unitMarginInr} · 30d Profit ₹{m.totalProfit30d.toLocaleString("en-IN")}
              </p>
              <p className="text-[11px] text-[#1C1C1E]">{m.recommendation}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="hig-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#1C1C1E]">Dynamic Yield Pricing Simulator</h3>
            <p className="text-xs text-[#636366]">Adjust occupancy and auspicious wedding demand to preview ML plate pricing.</p>
          </div>
          <div className="flex items-center gap-3">
            <label className="text-xs text-[#636366] flex items-center gap-2">
              Occupancy {occupancy}%
              <input type="range" min={15} max={98} value={occupancy} onChange={(e) => setOccupancy(Number(e.target.value))} />
            </label>
            <button
              type="button"
              onClick={() => setAuspicious((v) => !v)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
                auspicious ? "bg-[#007AFF] text-white" : "bg-[#F2F2F7] text-[#1C1C1E]"
              }`}
            >
              {auspicious ? "Peak Muhurat Date" : "Standard Weekday"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {spaces
            .filter((s) => s.type !== "cafe_zone")
            .map((space) => {
              const sim = suggestDynamicPlateRate({
                basePlateRateInr: space.basePlateRateInr,
                occupancyRate: occupancy / 100,
                daysToEvent: 12,
                isAuspiciousPeakDate: auspicious,
              });
              return (
                <div key={space.id} className="rounded-2xl bg-[#F2F2F7] p-4 space-y-1">
                  <p className="text-xs text-[#636366]">{space.name}</p>
                  <p className="text-lg font-bold text-[#1C1C1E]">
                    ₹{sim.suggestedRateInr} <span className="text-xs font-normal text-[#636366]">({sim.multiplier}x)</span>
                  </p>
                  <p className="text-[11px] text-[#007AFF]">{sim.drivers.join(" · ") || "Base rate active"}</p>
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}

export function HrmsAndEmployeePortalScreen({
  staff,
  shifts,
  commands,
  attendees,
  onPunchIn,
  onCommandStatus,
  onToggleGuestCheckIn,
}: {
  staff: StaffMember[];
  shifts: ShiftAssignment[];
  commands: StaffCommand[];
  attendees: EventAttendee[];
  onPunchIn: (staffId: string, method: PunchMethod) => void;
  onCommandStatus: (id: string, status: StaffCommand["status"]) => void;
  onToggleGuestCheckIn: (id: string) => void;
}) {
  const [selectedStaffId, setSelectedStaffId] = useState(staff[0]?.id ?? "stf-1");
  const [punchToast, setPunchToast] = useState<string | null>(null);
  const staffingPlan = computeStaffingRequirement(380, 65);
  const onDutyCount = staff.filter((s) => s.onDutyToday).length;

  function triggerPunch(method: PunchMethod) {
    onPunchIn(selectedStaffId, method);
    const member = staff.find((s) => s.id === selectedStaffId);
    setPunchToast(`Punched in ${member?.name ?? "Staff"} via ${method.replace("_", " ")} · Timetable & commands unlocked.`);
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="hig-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#1C1C1E]">Employee Tap-In & RBAC Portal</h2>
              <p className="text-xs text-[#636366]">Zero-cost NFC badge, device biometric passkey, or rotating Kiosk QR.</p>
            </div>
            <ShieldCheck className="w-5 h-5 text-[#34C759]" />
          </div>

          <select
            value={selectedStaffId}
            onChange={(e) => setSelectedStaffId(e.target.value)}
            className="w-full rounded-xl border border-black/10 bg-[#F9F9FB] px-3 py-2.5 text-sm"
          >
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} — {s.role} ({s.nfcBadgeUid ?? "No Badge"})
              </option>
            ))}
          </select>

          <div className="hig-btn-group w-full">
            <button
              type="button"
              onClick={() => triggerPunch("nfc_tap")}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold text-[#007AFF] hover:bg-[#007AFF]/5"
            >
              <Nfc className="w-4 h-4" /> NFC Tap-In
            </button>
            <button
              type="button"
              onClick={() => triggerPunch("biometric_webauthn")}
              className="flex-1 flex items-center justify-center gap-1.5 border-l border-black/10 py-2.5 text-xs font-semibold text-[#1C1C1E] hover:bg-black/5"
            >
              <Fingerprint className="w-4 h-4" /> Biometric Passkey
            </button>
            <button
              type="button"
              onClick={() => triggerPunch("qr_kiosk")}
              className="flex-1 flex items-center justify-center gap-1.5 border-l border-black/10 py-2.5 text-xs font-semibold text-[#1C1C1E] hover:bg-black/5"
            >
              <QrCode className="w-4 h-4" /> Kiosk QR
            </button>
          </div>

          {punchToast && <p className="text-xs font-medium text-[#15803D]">{punchToast}</p>}

          <div className="space-y-2 pt-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#636366]">Today&apos;s Timetable</p>
            {shifts.map((sh) => {
              const member = staff.find((s) => s.id === sh.staffId);
              return (
                <div key={sh.id} className="rounded-2xl bg-[#F2F2F7] px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-[#1C1C1E]">{member?.name ?? sh.staffId} · {sh.area}</p>
                    <p className="text-[#636366]">{sh.date} · {sh.startTime}–{sh.endTime} ({sh.punchMethod?.replace("_", " ") ?? "scheduled"})</p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-[#34C759]/15 text-[#15803D] font-semibold">
                    Tips ₹{sh.tipsShareInr}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="hig-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#1C1C1E]">Live Floor Commands & Staffing Ratio</h2>
              <p className="text-xs text-[#636366]">
                ML Staffing Target (445 pax): <strong>{staffingPlan.totalRecommendedHeadcount} crew</strong> · On Duty: <strong>{onDutyCount}</strong>
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {commands.map((cmd) => (
              <div key={cmd.id} className="rounded-2xl bg-[#F2F2F7] p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-semibold uppercase text-[#FF3B30]">{cmd.targetArea} · {cmd.issuedAt}</span>
                    <p className="text-sm font-semibold text-[#1C1C1E]">{cmd.title}</p>
                    <p className="text-xs text-[#636366]">{cmd.detail}</p>
                  </div>
                  <div className="hig-btn-group shrink-0">
                    <button
                      type="button"
                      onClick={() => onCommandStatus(cmd.id, "acknowledged")}
                      className={`px-2.5 py-1 text-[11px] font-semibold ${
                        cmd.status === "acknowledged" ? "bg-[#007AFF] text-white" : "text-[#636366]"
                      }`}
                    >
                      Ack
                    </button>
                    <button
                      type="button"
                      onClick={() => onCommandStatus(cmd.id, "done")}
                      className={`px-2.5 py-1 text-[11px] font-semibold border-l border-black/10 ${
                        cmd.status === "done" ? "bg-[#34C759] text-white" : "text-[#636366]"
                      }`}
                    >
                      Done
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-black/5 pt-3 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#636366]">Event Guest List & VIP Host Assignment</p>
            {attendees.map((att) => {
              const host = staff.find((s) => s.id === att.assignedHostStaffId);
              return (
                <div key={att.id} className="rounded-2xl bg-[#F2F2F7] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-semibold text-[#1C1C1E]">{att.guestName}</p>
                    <p className="text-[#636366]">
                      {att.tableNumber} · {att.roomNumber} · {att.dietaryPref.toUpperCase()} · Host: {host?.name ?? "Unassigned"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleGuestCheckIn(att.id)}
                    className={`px-3 py-1 rounded-full font-semibold ${
                      att.checkedIn ? "bg-[#34C759]/15 text-[#15803D]" : "bg-white text-[#007AFF] border border-[#007AFF]/30"
                    }`}
                  >
                    {att.checkedIn ? "Checked In" : "Check In"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
