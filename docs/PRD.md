# AtithiFlow CRM — Product Requirements Document (PRD)

**Version:** 1.0  
**Date:** 16 December 2026  
**Target Market:** Banquets, Marriage Halls, Cafes, Restaurants, and Hotels (Multi-venue Hospitality)  
**Operating Cost Target:** ₹0 / month infrastructure on free tiers (Firebase Spark + Cloudflare Free, no credit card required)

---

## 1. Vision & Problem Statement

Generic CRMs (HubSpot, Salesforce) track contacts and linear sales deals, while standard POS tools only handle table billing. Neither solves the real operational loop of Indian hospitality venues:
- **Banquets & Marriage Halls** lose bookings to double-booked dates, slow manual quotes, forgotten payment installments, and disconnected kitchen/decor handoffs.
- **Cafes** struggle to convert walk-ins into repeat regulars, track raw commodity counts (e.g., chicken breasts, dairy, beverages) at scale, or spot fast-moving vs. slow-moving items.
- **Hotels** juggle room blocks alongside banquet events and corporate repeat accounts across separate spreadsheets.
- **Staffing & Guest Lists** sit outside the CRM—leaving managers guessing how many servers, chefs, or valets are needed for a 450-guest wedding or Friday dinner rush.

**AtithiFlow CRM** unifies **Multi-Venue CRM, Scale Inventory & Velocity Infographics, Predictive Machine Learning, and Smart HRMS + Guest-List Operations** into one personalized workspace.

---

## 2. CRM Personalization & Business-Type Presets

During onboarding (and anytime in Settings), a property selects one or more active venue modes. The UI, pipeline stages, custom fields, and KPIs adapt automatically:

| Preset Mode | Enabled Modules & Pipeline | Custom Fields & Rules |
| :--- | :--- | :--- |
| **Banquet & Marriage Hall** | Space/Shift Calendar (`Morning`, `Evening`, `Full Day`), Per-Plate Quote Builder, Milestone Billing, BEO Handoff, Event Guest List | *Muhurat/Arrival Time*, *Baraat Count*, *Minimum Guarantee (Pax)*, *Decor/DJ Add-ons*, *Tentative Hold Expiry* |
| **Cafe & Dining** | Table & Group Reservations, Guest Loyalty & Preferences, Birthday/Anniversary Triggers, Live Recipe Inventory Deduction | *Favorite Drink/Table*, *Dietary/Allergy Notes*, *Visit Cadence*, *Avg Ticket Size* |
| **Hotel & Resorts** | Room Block Calendar + Banquet Cross-Link, Corporate Account CRM, Check-in/Out Follow-ups | *Company GST*, *Room Category Mix*, *Early Check-in / Late Checkout*, *VIP Amenity Tag* |
| **Unified Multi-Venue** | All modules active with cross-venue inventory sharing, unified guest 360°, and consolidated owner dashboard | Unified revenue attribution across halls, rooms, and cafe |

### Role-Based Personalized Views
- **Owner / GM:** Consolidated revenue, lead-source ROI, occupancy %, cashflow milestones, food-cost %, and ML forecasts.
- **Sales & Front Desk:** Inquiry inbox, expiring tentative holds, ML lead scores, instant quote generator, payment reminders.
- **Kitchen & Store Manager:** Daily Banquet Event Orders (BEOs), real-time commodity stock, locked event reservations, reorder alerts, slow-moving stock flags.
- **HR & Floor Captain:** Shift & gig-crew rosters, ML staff-to-guest ratios, live guest-list check-in, VIP host assignments, payroll approvals.
- **Employee Self-Service Portal (`staff`):** Scoped portal where servers, chefs, valets, and event crew tap in via **NFC badge, WebAuthn Biometric (fingerprint/FaceID), or rotating Kiosk QR**, view their **personal shift timetable**, receive **live manager commands**, and check **overtime & tip pools** without seeing business financials.

---

## 3. Core Functional Modules

### 3.1 Multi-Venue Lead & Booking CRM
- **Unified Lead Inbox:** Captures inquiries from walk-ins, phone calls, website forms, WhatsApp, Instagram, and listing portals with source attribution.
- **Conflict-Proof Venue Calendar:** Visual timeline across halls, lawns, cafe party zones, and hotel room blocks. Enforces `Available → Tentative Hold (auto-expiry) → Confirmed → Completed` so two clients can never book the same hall and slot.
- **Interactive Package & Per-Plate Quote Builder:** Calculates `Estimated Guests × Veg/Non-Veg Plate Tier + Add-ons (Decor, DJ, Valet, Rooms) + GST`. Supports shareable summary quotes.
- **Milestone Payment Ledger:** Tracks `Token Advance`, `Pre-Event Installments`, `Final Day Settlement`, and `Extra-Plate Adjustments` with overdue alerts.
- **Banquet Event Order (BEO):** Auto-generates an operational handoff sheet for kitchen, decor, and housekeeping (locked menu, timings, seating, dietary notes).

### 3.2 Cafe & Repeat-Guest Retention CRM
- **Table & Small-Group Reservations:** Manages walk-ins, kitty parties, corporate lunches, and private cafe buyouts.
- **Guest 360° Memory:** Stores dining preferences, allergies, lifetime spend, visit history, birthdays, and anniversaries.
- **Automated Engagement Triggers:** Flags upcoming guest milestones, inactive regulars, and post-visit review/feedback outreach.

### 3.3 Scale Inventory, Recipe BOM & Sales Velocity Infographics
- **Raw Commodity Ledger:** Tracks unit-level inventory across kitchen and banquet stores (e.g., chicken breasts in pcs/kg, paneer, cooking oil, beverages, disposables) with batch/expiry dates.
- **Recipe / BOM (Bill of Materials) Mapping:** Every cafe menu item and banquet plate package maps to underlying raw ingredients.
  - *Cafe POS/Orders* auto-deduct raw ingredients in real time.
  - *Confirmed Banquet Bookings* **reserve (lock)** projected ingredient quantities ahead of the event date, separating `Physical Stock`, `Reserved for Events`, and `Available to Sell`.
- **Fast-Moving vs. Slow-Moving Commodity Infographics:**
  - Visual charts ranking top-selling dishes, fast-moving commodities (high turnover), slow-moving commodities (capital/freezer drag), wastage logs, and low-stock reorder thresholds.
- **Central Knowledge Base & SOPs:** Searchable internal wiki for standardized recipes, portion weights per plate, vendor rate cards, hall capacity specs, and service checklists.

### 3.4 Machine Learning & Predictive Intelligence
All ML features are built to run at zero extra cloud cost using historical booking, POS, and stock telemetry:
1. **Ingredient & Demand Forecasting:** Predicts 7–30 day raw commodity requirements by blending cafe sales velocity, day-of-week/seasonal curves, and confirmed banquet headcounts. Generates smart purchase-order quantities and spoilage alerts.
2. **Banquet Lead Conversion Scoring:** Scores inquiries (`0–100` / `Hot, Warm, Cold`) based on response latency, budget-to-package fit, date flexibility, and site-visit status.
3. **Dynamic Pricing & Yield Guidance:** Suggests per-plate pricing, minimum guest guarantees, and room rates for peak/auspicious wedding dates vs. slow weekdays.
4. **Menu Engineering Matrix (BCG Clustering):** Classifies dishes and banquet packages into **Stars** (high popularity + high margin), **Plowhorses** (popular, lower margin), **Puzzles** (high margin, slow-moving), and **Underperformers**, plus smart upsell suggestions during quoting.
5. **Guest Churn & Staff Volume Prediction:** Flags repeat guests overdue for a visit and forecasts required shift headcount before weekends or large events.

### 3.5 Smart HRMS, Employee Portal & Staff-to-Guest Operations
- **Permanent + Gig/Event Crew Directory:** Manages full-time cafe/hotel staff alongside freelance banquet servers, chefs, decorators, and valets.
- **Zero-Cost Tap-In Attendance (NFC / Biometric / QR):** Employees punch in/out via **NFC badge tap** (Web NFC on Android), **device Biometric Passkey (WebAuthn fingerprint/FaceID)**, or **time-bound Kiosk QR**, minting a scoped Firebase custom token via Cloudflare Workers.
- **Employee Timetable & Live Command Feed:** Staff see their upcoming cafe/hotel/banquet timetable, assigned zones/tables, and real-time actionable commands from captains or kitchen leads (e.g., *"VIP Table 4 Jain starter"*, *"Hall B stage setup 4:00 PM"*) with one-tap Acknowledge/Done status.
- **Attendance, Overtime & Payroll:** Tracks shift check-ins, late-night event overtime, service-charge/tip pooling, and per-event or monthly payout summaries.
- **ML Staff-to-Guest Ratio Engine:** Automatically calculates recommended crew counts from confirmed banquet pax or forecasted cafe covers (e.g., `1 captain / 40 pax`, `1 server / 18 pax`, `1 valet / 25 cars`) and alerts on understaffed dates.
- **Integrated Guest List & VIP Host Assignment:** Manages event RSVPs, family/VIP tags, table/seating charts, dietary requirements, and hotel room numbers—pairing specific captains or concierges to VIP tables and suites.
- **Event-Day Command View:** Real-time check-in tracker for both **on-duty staff** and **arriving guests** in one screen.

---

## 4. Screen Inventory (12 Core Responsive Screens)

Designed with an **Apple HIG / iOS-inspired minimalist visual system** (grouped `#F2F2F7` canvas, elevated `#FFFFFF` squircle cards, grouped segmented controls & button clusters to avoid clutter, and zero proprietary OS logos) across Android mobile and desktop:

1. **Workspace & Role Onboarding** — Venue preset selector (`Banquet`, `Cafe`, `Hotel`, `Unified`) & RBAC role switcher.
2. **Executive / Role Dashboard** — Personalized KPIs, live alerts, expiring holds, and daily overview.
3. **Conflict-Proof Venue Calendar** — Hall, lawn, cafe zone, and room-block slot timeline (`Morning / Evening / Full Day`).
4. **Leads & Conversion Pipeline** — Unified inquiry inbox with ML conversion scores (`Hot / Warm / Cold`).
5. **Quote, Package & Milestone Billing** — Per-plate calculator, add-ons, GST summary, payment ledger & BEO sheet.
6. **Cafe Tables & Guest 360° CRM** — Table reservations, guest preferences, allergies, birthdays, and churn alerts.
7. **Scale Inventory & BOM Stock** — Real-time physical stock vs. event-locked reserves and low-stock triggers.
8. **Sales Velocity & Infographics** — Fast-moving vs. slow-moving commodity charts and dish revenue breakdown.
9. **ML Intelligence Studio** — 7-day demand forecast, BCG menu engineering quadrant, dynamic pricing & staffing predictions.
10. **Smart HRMS Roster & Payroll** — Shift & event gig-crew scheduling, overtime, tip pools, and ML staff-to-guest gaps.
11. **Employee Tap-In & Commands Portal** — NFC badge / WebAuthn biometric / QR punch-in, personal timetable & live floor commands.
12. **Event Guest List & Knowledge Base** — RSVP/seating/VIP host check-in view paired with standardized recipes & SOPs.

---

## 5. Non-Functional Requirements

- **Zero-Cost Infrastructure:** Must operate cleanly on Firebase Spark (Auth, Firestore `asia-south1`, FCM) and Cloudflare Free (Pages, Workers, KV, D1). No credit card, no Cloud Functions, no Cloud Storage, no paid ML GPU servers.
- **Read-Optimized Data Design:** Minimize Firestore document reads via bundled reference data in Cloudflare KV and non-personal analytics/telemetry in Cloudflare D1.
- **Multi-Tenant Ready:** Every document and row is scoped by `propertyId` / `orgId` so the platform can serve either one multi-venue hospitality group or multiple independent venues.
- **Responsive Web First:** Instant desktop & tablet/mobile browser experience via static Next.js deployed on Cloudflare Pages.
