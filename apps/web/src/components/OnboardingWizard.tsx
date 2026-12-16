"use client";

import { useState } from "react";
import type { Space, SpaceType, VenueMode } from "@atithiflow/shared";
import { Building2, CheckCircle2, ChevronRight, Coffee, Hotel, Sparkles } from "lucide-react";
import { triggerHaptic } from "./Interactions";

export function OnboardingWizardModal({
  open,
  userEmail,
  initialMode,
  onComplete,
  onClose,
}: {
  open: boolean;
  userEmail: string;
  initialMode: VenueMode;
  onComplete: (result: { propertyName: string; mode: VenueMode; customSpace?: Space }) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [propertyName, setPropertyName] = useState("Grand Heritage Palace & Cafe");
  const [mode, setMode] = useState<VenueMode>(initialMode);
  const [spaceName, setSpaceName] = useState("Royal Orchid Hall & Suites");
  const [spaceType, setSpaceType] = useState<SpaceType>("hotel_room_block");
  const [capacity, setCapacity] = useState(120);
  const [baseRate, setBaseRate] = useState(3200);
  const [shakeName, setShakeName] = useState(false);

  if (!open) return null;

  const presets: Array<{ id: VenueMode; title: string; desc: string; icon: typeof Hotel }> = [
    { id: "hotel", title: "Hotel & Resorts", desc: "Room blocks, corporate GST accounts, banquet halls & guest 360°.", icon: Hotel },
    { id: "banquet", title: "Banquet & Marriage Hall", desc: "Morning/Evening slots, per-plate quotes, milestones & BEOs.", icon: Building2 },
    { id: "cafe", title: "Cafe & Dining", desc: "Tables, repeat guest loyalty, raw stock counts & velocity charts.", icon: Coffee },
    { id: "unified", title: "Unified All-in-One", desc: "Run Hotel rooms, Banquets, Cafe, ML forecasts & HRMS together.", icon: Sparkles },
  ];

  function handleNext() {
    if (step === 1) {
      if (!propertyName.trim()) {
        triggerHaptic("error");
        setShakeName(true);
        setTimeout(() => setShakeName(false), 400);
        return;
      }
      triggerHaptic("light");
      setStep(2);
      return;
    }
    if (step === 2) {
      triggerHaptic("light");
      setStep(3);
      return;
    }
    triggerHaptic("success");
    onComplete({
      propertyName: propertyName.trim(),
      mode,
      customSpace: spaceName.trim()
        ? {
            id: `space-${Date.now()}`,
            name: spaceName.trim(),
            type: spaceType,
            capacityMin: 10,
            capacityMax: capacity,
            basePlateRateInr: baseRate,
            rentalFeeInr: spaceType === "hotel_room_block" ? 0 : 45000,
            amenities: ["Google Auth Enabled", "GDPR Active", "Conflict Guard"],
          }
        : undefined,
    });
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
      <div className="hig-card w-full max-w-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#007AFF]">
              Step {step} of 3 · Property Setup Guide
            </span>
            <h2 className="text-lg font-bold text-[#1C1C1E] mt-0.5">Welcome, {userEmail}</h2>
            <p className="text-xs text-[#636366]">
              Configure your hotel, banquet, or cafe workspace in under 60 seconds.
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-xs font-medium text-[#636366] hover:text-[#1C1C1E]">
            Skip
          </button>
        </div>

        {step === 1 && (
          <div className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-[#1C1C1E]">1. Property / Hotel Name</label>
              <input
                type="text"
                value={propertyName}
                onChange={(e) => setPropertyName(e.target.value)}
                className={`mt-1 w-full rounded-xl border border-black/10 bg-[#F9F9FB] px-3.5 py-2.5 text-sm outline-none ${
                  shakeName ? "hig-shake border-[#FF3B30]" : ""
                }`}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {presets.map((p) => {
                const Icon = p.icon;
                const active = mode === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic("light");
                      setMode(p.id);
                    }}
                    className={`hig-press text-left rounded-2xl p-3.5 border transition ${
                      active ? "border-[#007AFF] bg-[#007AFF]/8" : "border-black/10 bg-[#F2F2F7]"
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? "text-[#007AFF]" : "text-[#636366]"}`} />
                    <p className="text-sm font-semibold text-[#1C1C1E] mt-1.5">{p.title}</p>
                    <p className="text-[11px] text-[#636366] mt-0.5">{p.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <p className="text-xs font-semibold text-[#1C1C1E]">2. Add Your First Room Block, Hall, or Cafe Zone</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={spaceName}
                onChange={(e) => setSpaceName(e.target.value)}
                placeholder="Space or Wing Name"
                className="rounded-xl border border-black/10 bg-[#F9F9FB] px-3 py-2.5 text-sm"
              />
              <select
                value={spaceType}
                onChange={(e) => setSpaceType(e.target.value as SpaceType)}
                className="rounded-xl border border-black/10 bg-[#F9F9FB] px-3 py-2.5 text-sm"
              >
                <option value="hotel_room_block">Hotel Room Block</option>
                <option value="banquet_hall">Banquet / Marriage Hall</option>
                <option value="lawn">Wedding Lawn</option>
                <option value="cafe_zone">Cafe Dining Zone</option>
              </select>
              <input
                type="number"
                value={capacity}
                onChange={(e) => setCapacity(Number(e.target.value) || 20)}
                placeholder="Max Capacity / Rooms"
                className="rounded-xl border border-black/10 bg-[#F9F9FB] px-3 py-2.5 text-sm"
              />
              <input
                type="number"
                value={baseRate}
                onChange={(e) => setBaseRate(Number(e.target.value) || 1000)}
                placeholder="Base Rate (INR)"
                className="rounded-xl border border-black/10 bg-[#F9F9FB] px-3 py-2.5 text-sm"
              />
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-2.5 text-xs">
            <p className="font-semibold text-[#1C1C1E]">3. Ready-to-Operate Checklist for {propertyName}</p>
            {[
              "Conflict-proof Morning / Evening / Full-Day slot calendar enabled",
              "Scale commodity ledger (Chicken Breast, Paneer, Arabica) + Recipe BOM linked",
              "Edge ML demand forecast, lead scoring & dynamic pricing active",
              "Employee NFC / Biometric Tap-In & VIP Guest List portal unlocked",
            ].map((item) => (
              <div key={item} className="rounded-2xl bg-[#F2F2F7] px-3.5 py-2.5 flex items-center gap-2 text-[#1C1C1E]">
                <CheckCircle2 className="w-4 h-4 text-[#34C759] shrink-0" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between border-t border-black/5 pt-3">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
            className="text-xs font-semibold text-[#636366] disabled:opacity-30"
          >
            Back
          </button>

          <button
            type="button"
            onClick={handleNext}
            className="hig-press inline-flex items-center gap-1 rounded-xl bg-[#007AFF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0066D6]"
          >
            {step === 3 ? "Launch Property Workspace" : "Continue"}
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
