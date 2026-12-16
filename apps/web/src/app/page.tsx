"use client";

import { useEffect, useState } from "react";
import {
  computeEventBomReservations,
  computeStaffingRequirement,
  forecastCommodityDemand,
  hasPermission,
  type Booking,
  type ConsentRecord,
  type PunchMethod,
  type Space,
  type StaffCommand,
  type UserRole,
  type VenueMode,
} from "@atithiflow/shared";
import { CalendarDays, Cpu, LayoutGrid, Package, Shield, Users } from "lucide-react";
import {
  INITIAL_ATTENDEES,
  INITIAL_BOOKINGS,
  INITIAL_CATALOG,
  INITIAL_COMMANDS,
  INITIAL_COMMODITIES,
  INITIAL_GUESTS,
  INITIAL_KB,
  INITIAL_LEADS,
  INITIAL_SHIFTS,
  INITIAL_SPACES,
  INITIAL_STAFF,
} from "../data/seed";
import { LeadsAndGuestsScreen, VenueCalendarScreen } from "../components/VenueModules";
import { HrmsAndEmployeePortalScreen, InventoryAndVelocityScreen, MlIntelligenceScreen } from "../components/OpsAndMlModules";
import { PrivacyConsentModal } from "../components/PrivacyConsent";
import { OnboardingWizardModal } from "../components/OnboardingWizard";
import { RollingNumber, triggerHaptic } from "../components/Interactions";
import { fetchWorkspaceFromApi, patchCommandStatusApi, postConsentToApi, postPunchToApi } from "../lib/apiClient";

type NavSection = "overview" | "calendar" | "crm" | "inventory" | "ml" | "hrms";

export default function HomePage() {
  const [venueMode, setVenueMode] = useState<VenueMode>("unified");
  const [propertyTitle, setPropertyTitle] = useState("AtithiFlow CRM");
  const [spaces, setSpaces] = useState(INITIAL_SPACES);
  const [role, setRole] = useState<UserRole>("owner");
  const [activeTab, setActiveTab] = useState<NavSection>("overview");
  const [bookings, setBookings] = useState(INITIAL_BOOKINGS);
  const [staff, setStaff] = useState(INITIAL_STAFF);
  const [shifts, setShifts] = useState(INITIAL_SHIFTS);
  const [commands, setCommands] = useState(INITIAL_COMMANDS);
  const [attendees, setAttendees] = useState(INITIAL_ATTENDEES);
  const [liveConnected, setLiveConnected] = useState(false);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [consentRecord, setConsentRecord] = useState<ConsentRecord | null>(null);
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  useEffect(() => {
    fetchWorkspaceFromApi(role).then((data) => {
      if (data && Array.isArray(data.shifts)) {
        setLiveConnected(true);
        if (data.commands?.length) setCommands(data.commands);
      }
    });
  }, [role]);

  const reservations = computeEventBomReservations(bookings, INITIAL_CATALOG);
  const forecasts = forecastCommodityDemand(INITIAL_COMMODITIES, reservations);
  const reorderCount = forecasts.filter((f) => f.suggestedReorderQty > 0).length;
  const staffingPlan = computeStaffingRequirement(550, 75);

  const visibleSpaces = spaces.filter((space) => {
    if (venueMode === "unified") return true;
    if (venueMode === "banquet") return space.type === "banquet_hall" || space.type === "lawn";
    if (venueMode === "cafe") return space.type === "cafe_zone";
    return space.type === "hotel_room_block" || space.type === "banquet_hall";
  });

  function handleAddBooking(booking: Booking) {
    setBookings((prev) => [booking, ...prev]);
  }

  function handlePunchIn(staffId: string, method: PunchMethod) {
    void postPunchToApi({ staffId, method });
    setStaff((prev) => prev.map((s) => (s.id === staffId ? { ...s, onDutyToday: true } : s)));
    setShifts((prev) => [
      {
        id: `shf-${Date.now()}`,
        staffId,
        date: new Date().toISOString().slice(0, 10),
        shift: "evening",
        startTime: "16:00",
        endTime: "23:30",
        area: "Banquet & Cafe Floor",
        checkedIn: true,
        punchMethod: method,
        punchInAt: new Date().toISOString(),
        hoursWorked: 0,
        overtimeHours: 0,
        tipsShareInr: 0,
      },
      ...prev,
    ]);
  }

  function handleCommandStatus(id: string, status: StaffCommand["status"]) {
    void patchCommandStatusApi(id, status);
    setCommands((prev) => prev.map((c) => (c.id === id ? { ...c, status } : c)));
  }

  function handleToggleGuestCheckIn(id: string) {
    setAttendees((prev) => prev.map((a) => (a.id === id ? { ...a, checkedIn: !a.checkedIn } : a)));
  }

  function handleGoogleSignIn() {
    setSignedInEmail("ershiwa91@gmail.com");
    if (!consentRecord) setPrivacyModalOpen(true);
    else setOnboardingOpen(true);
  }

  function handleSaveConsent(record: ConsentRecord) {
    setConsentRecord(record);
    void postConsentToApi(record as unknown as Record<string, unknown>);
    setOnboardingOpen(true);
  }

  function handleCompleteOnboarding(result: { propertyName: string; mode: VenueMode; customSpace?: Space }) {
    setPropertyTitle(result.propertyName);
    setVenueMode(result.mode);
    if (result.customSpace) {
      const nextSpace = result.customSpace;
      setSpaces((prev) => [nextSpace, ...prev]);
    }
  }

  const navItems: Array<{ id: NavSection; label: string; icon: typeof LayoutGrid; visible: boolean }> = [
    { id: "overview", label: "Overview", icon: LayoutGrid, visible: true },
    { id: "calendar", label: "Venues", icon: CalendarDays, visible: hasPermission(role, "view_beo") },
    { id: "crm", label: "Leads & 360°", icon: Users, visible: hasPermission(role, "manage_crm") },
    { id: "inventory", label: "Stock & Velocity", icon: Package, visible: hasPermission(role, "manage_inventory") || role === "owner" },
    { id: "ml", label: "ML Studio", icon: Cpu, visible: role === "owner" || role === "sales" || role === "kitchen" },
    { id: "hrms", label: "HRMS & Tap-In", icon: Shield, visible: true },
  ];

  return (
    <div className="min-h-screen pb-24 md:pb-10">
      <header className="sticky top-0 z-20 backdrop-blur-xl bg-[#F2F2F7]/85 border-b border-black/5">
        <div className="mx-auto max-w-7xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-[#1C1C1E]">{propertyTitle}</h1>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                  liveConnected ? "bg-[#34C759]/15 text-[#15803D]" : "bg-black/5 text-[#636366]"
                }`}
              >
                {liveConnected ? "Live D1 + Spark" : "Offline Seed"}
              </span>
            </div>
            <p className="text-[11px] text-[#636366]">Banquet · Cafe · Hotel · Edge ML · Smart HRMS (Zero-Cost Spark + Cloudflare)</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="hig-segmented">
              {(["unified", "banquet", "cafe", "hotel"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    triggerHaptic("light");
                    setVenueMode(mode);
                  }}
                  className={`rounded-[9px] px-2.5 py-1 text-xs font-medium capitalize transition ${
                    venueMode === mode ? "bg-white text-[#1C1C1E] shadow-xs" : "text-[#636366]"
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>

            <div className="hig-segmented">
              {(["owner", "sales", "kitchen", "hr", "staff"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    triggerHaptic("light");
                    setRole(r);
                    if (r === "staff") setActiveTab("hrms");
                  }}
                  className={`rounded-[9px] px-2.5 py-1 text-xs font-medium capitalize transition ${
                    role === r ? "bg-[#007AFF] text-white shadow-xs" : "text-[#636366]"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>

            <div className="hig-btn-group">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                className="px-3 py-1.5 text-xs font-semibold text-[#1C1C1E] hover:bg-black/5"
              >
                {signedInEmail ? signedInEmail : "Google Sign-In"}
              </button>
              <button
                type="button"
                onClick={() => setPrivacyModalOpen(true)}
                className={`border-l border-black/10 px-3 py-1.5 text-xs font-semibold ${
                  consentRecord ? "text-[#15803D]" : "text-[#007AFF]"
                }`}
              >
                {consentRecord ? "GDPR ✓" : "GDPR Consent"}
              </button>
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-7xl px-4 pb-2.5 hidden md:flex items-center gap-1.5">
          <div className="hig-btn-group">
            {navItems
              .filter((item) => item.visible)
              .map((item, idx) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold transition ${
                      idx > 0 ? "border-l border-black/10" : ""
                    } ${activeTab === item.id ? "bg-[#007AFF] text-white" : "text-[#1C1C1E] hover:bg-black/5"}`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {item.label}
                  </button>
                );
              })}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-5 space-y-5">
        {activeTab === "overview" && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="hig-card p-4">
                <p className="text-xs text-[#636366]">Active Bookings</p>
                <p className="text-2xl font-bold text-[#1C1C1E] mt-1"><RollingNumber value={bookings.length} /></p>
                <p className="text-[11px] text-[#34C759] font-medium mt-1">Cold Store <RollingNumber value={3} suffix="°C" /> · Zero conflicts</p>
              </div>
              <div className="hig-card p-4">
                <p className="text-xs text-[#636366]">Hot ML Leads</p>
                <p className="text-2xl font-bold text-[#1C1C1E] mt-1"><RollingNumber value={INITIAL_LEADS.length} /></p>
                <p className="text-[11px] text-[#007AFF] font-medium mt-1">Preset: {venueMode.toUpperCase()}</p>
              </div>
              <div className="hig-card p-4">
                <p className="text-xs text-[#636366]">Inventory Alerts</p>
                <p className="text-2xl font-bold text-[#FF3B30] mt-1"><RollingNumber value={reorderCount} /></p>
                <p className="text-[11px] text-[#636366] mt-1">Event BOM stock locked</p>
              </div>
              <div className="hig-card p-4">
                <p className="text-xs text-[#636366]">ML Staffing Target</p>
                <p className="text-2xl font-bold text-[#1C1C1E] mt-1"><RollingNumber value={staffingPlan.totalRecommendedHeadcount} /></p>
                <p className="text-[11px] text-[#636366] mt-1">{staff.filter((s) => s.onDutyToday).length} punched in today</p>
              </div>
            </div>

            {hasPermission(role, "view_beo") && (
              <VenueCalendarScreen spaces={visibleSpaces} bookings={bookings} onAddBooking={handleAddBooking} />
            )}
            <HrmsAndEmployeePortalScreen
              staff={staff}
              shifts={shifts}
              commands={commands}
              attendees={attendees}
              onPunchIn={handlePunchIn}
              onCommandStatus={handleCommandStatus}
              onToggleGuestCheckIn={handleToggleGuestCheckIn}
            />
          </>
        )}

        {activeTab === "calendar" && (
          <VenueCalendarScreen spaces={visibleSpaces} bookings={bookings} onAddBooking={handleAddBooking} />
        )}
        {activeTab === "crm" && (
          <LeadsAndGuestsScreen leads={INITIAL_LEADS} spaces={visibleSpaces} guests={INITIAL_GUESTS} />
        )}
        {activeTab === "inventory" && (
          <InventoryAndVelocityScreen
            commodities={INITIAL_COMMODITIES}
            bookings={bookings}
            catalog={INITIAL_CATALOG}
            kb={INITIAL_KB}
          />
        )}
        {activeTab === "ml" && <MlIntelligenceScreen catalog={INITIAL_CATALOG} spaces={visibleSpaces} />}
        {activeTab === "hrms" && (
          <HrmsAndEmployeePortalScreen
            staff={staff}
            shifts={shifts}
            commands={commands}
            attendees={attendees}
            onPunchIn={handlePunchIn}
            onCommandStatus={handleCommandStatus}
            onToggleGuestCheckIn={handleToggleGuestCheckIn}
          />
        )}
      </main>

      <PrivacyConsentModal
        open={privacyModalOpen}
        userEmail={signedInEmail ?? "owner@atithiflow.app"}
        existingConsent={consentRecord}
        onSaveConsent={handleSaveConsent}
        onClose={() => setPrivacyModalOpen(false)}
      />

      <OnboardingWizardModal
        open={onboardingOpen}
        userEmail={signedInEmail ?? "owner@atithiflow.app"}
        initialMode={venueMode}
        onComplete={handleCompleteOnboarding}
        onClose={() => setOnboardingOpen(false)}
      />

      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 backdrop-blur-xl bg-white/90 border-t border-black/10 px-2 py-1.5 flex justify-around">
        {navItems
          .filter((item) => item.visible)
          .slice(0, 5)
          .map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl text-[10px] font-medium ${
                  active ? "text-[#007AFF]" : "text-[#636366]"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
      </nav>
    </div>
  );
}
