"use client";

import { useState } from "react";
import {
  calculateQuoteTotals,
  checkSlotConflict,
  scoreGuestChurnRisk,
  scoreLeadConversion,
  type Booking,
  type GuestProfile,
  type Lead,
  type ShiftSlot,
  type Space,
} from "@atithiflow/shared";
import { CalendarDays, CheckCircle2, AlertTriangle, Users, Sparkles } from "lucide-react";
import { SlideToSend, triggerHaptic } from "./Interactions";

const formatInr = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

export function VenueCalendarScreen({
  spaces,
  bookings,
  onAddBooking,
}: {
  spaces: Space[];
  bookings: Booking[];
  onAddBooking: (b: Booking) => void;
}) {
  const [spaceId, setSpaceId] = useState(spaces[0]?.id ?? "space-royal-hall");
  const [date, setDate] = useState("2026-12-20");
  const [shift, setShift] = useState<ShiftSlot>("evening");
  const [clientName, setClientName] = useState("");
  const [guests, setGuests] = useState(250);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [shakeError, setShakeError] = useState(false);

  const conflict = checkSlotConflict(bookings, { spaceId, date, shift });

  function triggerShake() {
    triggerHaptic("error");
    setShakeError(true);
    setTimeout(() => setShakeError(false), 420);
  }

  function handleQuickHold() {
    if (!clientName.trim()) {
      setFeedback("Enter a client name before sliding to hold this slot.");
      triggerShake();
      return;
    }
    if (conflict) {
      setFeedback(`Blocked: ${conflict.eventTitle} already holds ${date} (${conflict.shift}).`);
      triggerShake();
      return;
    }
    const space = spaces.find((s) => s.id === spaceId);
    const created: Booking = {
      id: `bk-${Date.now()}`,
      clientName: clientName.trim() || "New Walk-In Family",
      eventTitle: `${clientName.trim() || "Celebration"} Event`,
      spaceId,
      date,
      shift,
      status: "tentative_hold",
      holdExpiresAt: "2026-12-22T18:00:00Z",
      guestCount: guests,
      packageId: "pkg-royal-feast",
      perPlateInr: space?.basePlateRateInr ?? 1450,
      gstPercent: 18,
      addons: [],
      milestones: [
        {
          id: `ms-${Date.now()}`,
          label: "Token Advance (25%)",
          dueDate: date,
          amountInr: Math.round(guests * (space?.basePlateRateInr ?? 1450) * 0.25),
          paidInr: 0,
          status: "pending",
        },
      ],
      beoNotes: "Created from live conflict-proof calendar.",
      roomsBlocked: space?.type === "hotel_room_block" ? 10 : 0,
    };
    onAddBooking(created);
    setClientName("");
    setFeedback(`Tentative hold placed for ${created.eventTitle} on ${date}.`);
  }

  return (
    <div className="space-y-4">
      <div className="hig-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-semibold text-[#1C1C1E]">Conflict-Proof Venue Calendar</h2>
            <p className="text-xs text-[#636366]">Morning, Evening, and Full-Day slot locking prevents double-bookings.</p>
          </div>
          <span
            className={`px-3 py-1 rounded-full text-xs font-medium ${
              conflict ? "bg-[#FF3B30]/12 text-[#FF3B30]" : "bg-[#34C759]/15 text-[#15803D]"
            }`}
          >
            {conflict ? `Conflict: ${conflict.eventTitle}` : "Selected Slot Available"}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <select
            value={spaceId}
            onChange={(e) => setSpaceId(e.target.value)}
            className="rounded-xl border border-black/10 bg-[#F9F9FB] px-3 py-2.5 text-sm"
          >
            {spaces.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} (max {s.capacityMax})
              </option>
            ))}
          </select>

          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-xl border border-black/10 bg-[#F9F9FB] px-3 py-2.5 text-sm"
          />

          <div className="hig-segmented w-full justify-between">
            {(["morning", "evening", "full_day"] as const).map((slot) => (
              <button
                key={slot}
                type="button"
                onClick={() => setShift(slot)}
                className={`flex-1 rounded-[9px] px-2.5 py-1.5 text-xs font-medium capitalize transition ${
                  shift === slot ? "bg-white text-[#1C1C1E] shadow-xs" : "text-[#636366]"
                }`}
              >
                {slot.replace("_", " ")}
              </button>
            ))}
          </div>

          <div className={`hig-btn-group ${shakeError ? "hig-shake border-[#FF3B30]" : ""}`}>
            <input
              type="text"
              placeholder="Client name..."
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              className="w-full px-3 py-2 text-sm outline-none"
            />
            <input
              type="number"
              min={10}
              value={guests}
              onChange={(e) => setGuests(Number(e.target.value) || 50)}
              className="w-20 border-l border-black/10 px-2 py-2 text-sm text-center outline-none"
            />
          </div>
        </div>

        <div className="mt-3 max-w-sm">
          <SlideToSend
            label="Slide to Send Slot Hold Request"
            disabled={Boolean(conflict) || !clientName.trim()}
            onComplete={handleQuickHold}
          />
        </div>

        {feedback && <p className="mt-3 text-xs font-medium text-[#007AFF]">{feedback}</p>}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {bookings.map((b) => {
          const space = spaces.find((s) => s.id === b.spaceId);
          const totals = calculateQuoteTotals(b);
          return (
            <div key={b.id} className="hig-card p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[#007AFF]">
                    {space?.name ?? b.spaceId}
                  </span>
                  <h3 className="text-base font-semibold text-[#1C1C1E]">{b.eventTitle}</h3>
                  <p className="text-xs text-[#636366] flex items-center gap-1.5 mt-0.5">
                    <CalendarDays className="w-3.5 h-3.5" /> {b.date} · {b.shift.replace("_", " ")} · {b.guestCount} pax
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold capitalize ${
                    b.status === "confirmed" ? "bg-[#34C759]/15 text-[#15803D]" : "bg-[#FF9500]/15 text-[#B45309]"
                  }`}
                >
                  {b.status.replace("_", " ")}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#F2F2F7] p-3 text-xs">
                <div>
                  <p className="text-[#636366]">Quote Total</p>
                  <p className="font-semibold text-[#1C1C1E]">{formatInr(totals.grandTotal)}</p>
                </div>
                <div>
                  <p className="text-[#636366]">Paid</p>
                  <p className="font-semibold text-[#15803D]">{formatInr(totals.paidTotal)}</p>
                </div>
                <div>
                  <p className="text-[#636366]">Balance</p>
                  <p className="font-semibold text-[#B45309]">{formatInr(totals.balanceDue)}</p>
                </div>
              </div>

              <p className="text-xs text-[#636366] border-t border-black/5 pt-2.5">
                <strong className="text-[#1C1C1E]">BEO:</strong> {b.beoNotes} {b.roomsBlocked > 0 ? `· ${b.roomsBlocked} rooms blocked` : ""}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function LeadsAndGuestsScreen({
  leads,
  spaces,
  guests,
}: {
  leads: Lead[];
  spaces: Space[];
  guests: GuestProfile[];
}) {
  const spaceMap = new Map(spaces.map((s) => [s.id, s.basePlateRateInr]));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="hig-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#1C1C1E]">Leads & ML Conversion Pipeline</h2>
            <p className="text-xs text-[#636366]">Scored automatically by response speed, budget fit, and site visit.</p>
          </div>
          <Sparkles className="w-4 h-4 text-[#007AFF]" />
        </div>

        <div className="divide-y divide-black/5">
          {leads.map((lead) => {
            const ml = scoreLeadConversion(lead, spaceMap.get(lead.preferredSpaceId) ?? 1200);
            return (
              <div key={lead.id} className="py-3 flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#1C1C1E]">{lead.clientName}</p>
                  <p className="text-xs text-[#636366]">
                    {lead.eventType} · {lead.estimatedGuests} guests · {lead.preferredDate} ({lead.source})
                  </p>
                  <p className="text-[11px] text-[#8E8E93] mt-1">{ml.reasons.slice(0, 2).join(" · ")}</p>
                </div>
                <div className="text-right shrink-0">
                  <span
                    className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                      ml.tier === "Hot"
                        ? "bg-[#34C759]/15 text-[#15803D]"
                        : ml.tier === "Warm"
                          ? "bg-[#FF9500]/15 text-[#B45309]"
                          : "bg-black/5 text-[#636366]"
                    }`}
                  >
                    {ml.score}% {ml.tier}
                  </span>
                  <p className="text-[11px] text-[#636366] mt-1 capitalize">{lead.stage.replace("_", " ")}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="hig-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#1C1C1E]">Cafe & Hotel Guest 360° Retention</h2>
            <p className="text-xs text-[#636366]">Tracks allergies, favorite dishes, birthdays, and ML churn risk.</p>
          </div>
          <Users className="w-4 h-4 text-[#007AFF]" />
        </div>

        <div className="space-y-3">
          {guests.map((g) => {
            const churn = scoreGuestChurnRisk(g);
            return (
              <div key={g.id} className="rounded-2xl bg-[#F2F2F7] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-[#1C1C1E]">{g.name}</p>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1 ${
                      churn === "High" ? "bg-[#FF3B30]/12 text-[#FF3B30]" : "bg-[#34C759]/15 text-[#15803D]"
                    }`}
                  >
                    {churn === "High" ? <AlertTriangle className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                    {churn} Churn Risk
                  </span>
                </div>
                <p className="text-xs text-[#636366]">
                  {g.visitsCount} visits · Last seen {g.daysSinceLastVisit}d ago · LTV {formatInr(g.lifetimeSpendInr)}
                </p>
                <p className="text-xs text-[#1C1C1E]">
                  <strong>Favorites:</strong> {g.favoriteItems.join(", ")}
                  {g.allergies.length > 0 ? ` · Allergies: ${g.allergies.join(", ")}` : ""}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
