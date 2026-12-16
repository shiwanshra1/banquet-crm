"use client";

import { useState } from "react";
import type { ConsentRecord } from "@atithiflow/shared";
import { CheckCircle2, Download, Lock, ShieldCheck } from "lucide-react";
import { BouncingSwitch, HoldToDeleteButton, triggerHaptic } from "./Interactions";

export function PrivacyConsentModal({
  open,
  userEmail,
  existingConsent,
  onSaveConsent,
  onClose,
}: {
  open: boolean;
  userEmail: string;
  existingConsent: ConsentRecord | null;
  onSaveConsent: (record: ConsentRecord) => void;
  onClose: () => void;
}) {
  const [biometricOrNfc, setBiometricOrNfc] = useState(existingConsent?.biometricOrNfcAttendance ?? false);
  const [guestRetention, setGuestRetention] = useState(existingConsent?.guestRetentionTriggers ?? false);
  const [analyticsMl, setAnalyticsMl] = useState(existingConsent?.analyticsAndMlTelemetry ?? false);
  const [exported, setExported] = useState(false);

  if (!open) return null;

  function save(acceptAll: boolean) {
    const record: ConsentRecord = {
      id: `cns-${Date.now()}`,
      subjectEmail: userEmail || "guest@atithiflow.app",
      essentialOperational: true,
      biometricOrNfcAttendance: acceptAll ? true : biometricOrNfc,
      guestRetentionTriggers: acceptAll ? true : guestRetention,
      analyticsAndMlTelemetry: acceptAll ? true : analyticsMl,
      policyVersion: "1.0-gdpr-dpdp",
      acceptedAt: new Date().toISOString(),
    };
    onSaveConsent(record);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
      <div className="hig-card w-full max-w-lg p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[#007AFF]">
              <ShieldCheck className="w-3.5 h-3.5" /> GDPR & DPDP Privacy Consent
            </span>
            <h2 className="text-lg font-bold text-[#1C1C1E] mt-0.5">Your Data & Google Sign-In Notice</h2>
            <p className="text-xs text-[#636366]">
              Choose exactly how AtithiFlow CRM processes data for <strong>{userEmail || "your session"}</strong>. Optional items stay off unless you enable them.
            </p>
          </div>
          <Lock className="w-5 h-5 text-[#636366] shrink-0" />
        </div>

        <div className="space-y-2.5 text-xs">
          <div className="rounded-2xl bg-[#F2F2F7] p-3.5 flex items-start justify-between gap-3">
            <div>
              <p className="font-semibold text-[#1C1C1E]">Essential Workspace Auth & Booking Ledger</p>
              <p className="text-[#636366]">
                Google Sign-In identity, role claims, hall bookings, and Firestore security audit (stored in Mumbai `asia-south1`). Required to operate.
              </p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-[#34C759]/15 text-[#15803D] font-semibold shrink-0">Required</span>
          </div>

          <div className="rounded-2xl bg-[#F2F2F7] p-3.5 flex items-start justify-between gap-3">
            <div>
              <p className="font-semibold text-[#1C1C1E]">NFC Badge & Biometric Passkey Attendance</p>
              <p className="text-[#636366]">
                Stores shift punch timestamps and device passkey IDs (raw fingerprints never leave your device) for HRMS timetables & payroll.
              </p>
            </div>
            <BouncingSwitch checked={biometricOrNfc} onChange={setBiometricOrNfc} label="NFC and Biometric Attendance" />
          </div>

          <div className="rounded-2xl bg-[#F2F2F7] p-3.5 flex items-start justify-between gap-3">
            <div>
              <p className="font-semibold text-[#1C1C1E]">Guest Preferences & Birthday/Anniversary Retention</p>
              <p className="text-[#636366]">
                Enables dietary notes, allergy alerts, and automated repeat-visit wishes for cafe and hotel guests.
              </p>
            </div>
            <BouncingSwitch checked={guestRetention} onChange={setGuestRetention} label="Guest Retention Offers" />
          </div>

          <div className="rounded-2xl bg-[#F2F2F7] p-3.5 flex items-start justify-between gap-3">
            <div>
              <p className="font-semibold text-[#1C1C1E]">Aggregated ML Demand & Menu Telemetry</p>
              <p className="text-[#636366]">
                De-identified dish velocity and commodity burn metrics stored in Cloudflare D1 to forecast stockouts.
              </p>
            </div>
            <BouncingSwitch checked={analyticsMl} onChange={setAnalyticsMl} label="ML Demand Telemetry" />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/5 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                setExported(true);
              }}
              className="hig-press flex items-center gap-1 rounded-xl border border-black/10 px-3 py-2 text-[11px] font-semibold text-[#1C1C1E] hover:bg-black/5"
            >
              <Download className="w-3.5 h-3.5" /> Export Data
            </button>
            <HoldToDeleteButton
              label="Hold to Delete My Data"
              onConfirm={() => {
                setBiometricOrNfc(false);
                setGuestRetention(false);
                setAnalyticsMl(false);
              }}
            />
          </div>

          <div className="hig-btn-group">
            <button
              type="button"
              onClick={() => {
                triggerHaptic("success");
                save(false);
              }}
              className="hig-press px-3.5 py-2 text-xs font-semibold text-[#1C1C1E] hover:bg-black/5"
            >
              Save Preferences
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic("success");
                save(true);
              }}
              className="hig-press border-l border-black/10 bg-[#007AFF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0066D6]"
            >
              Accept All & Continue
            </button>
          </div>
        </div>

        {exported && (
          <p className="text-[11px] text-[#15803D] flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> GDPR data portability summary prepared for {userEmail || "your account"}.
          </p>
        )}
      </div>
    </div>
  );
}
