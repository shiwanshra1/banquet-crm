# Hospitality CRM, Inventory, ML & Smart HRMS — Complete Conversation & Product Specification

**Date:** 20 December 2026  
**Repository:** `https://github.com/shiwanshra1/banquet-crm`  
**Stack Target:** Identical to `anvaddya-farms` (₹0/month, no credit card: **pnpm + Turborepo + TypeScript + Next.js + Hono on Cloudflare Workers + Cloudflare Pages/D1/KV + Firebase Spark + Android APK**)

---

## 1. Summary of Our Discussion & What Kind of Application You Want

You want a **dedicated, unified hospitality operating system** built specifically for **Banquets, Marriage Halls, Cafes, and Hotels**—because generic CRMs (like HubSpot/Salesforce) only track contacts and sales calls, while standard restaurant POS apps only handle table billing. Nothing currently unifies event dates, per-plate quoting, raw kitchen inventory, predictive machine learning, and staff + guest-list HRMS in one place.

### Evolution of Requirements From Our Conversation
1. **Multi-Venue CRM & Personalization:**
   - Must adapt seamlessly to a **Banquet / Marriage Hall**, a **Cafe / Restaurant**, a **Hotel**, or a **Unified All-in-One Property** via selectable business presets—hiding irrelevant clutter while sharing one core data model.
   - Must support **Role-Based Views** (`Owner/GM`, `Sales & Front Desk`, `Kitchen & Store`, `HR & Floor Captain`, and `Employee Portal`).
2. **Scale Raw-Commodity Inventory, Velocity Infographics & Knowledge Base (Not Just Tables):**
   - Beyond cafe tables and banquet bookings, the system must track **exact quantities of raw food items and commodities** (e.g., how many chicken breasts, paneer, coffee beans, cooking oil, disposables are on hand).
   - Must surface **most-selling items**, **fast-moving commodities**, and **slow-moving commodities** using clear **infographics** and a central **Knowledge Base** (recipes, portion weights, vendor price sheets, hall specs, and event SOPs).
   - Must connect recipes/BOMs to both **live cafe sales** (auto-deduction) and **confirmed banquet bookings** (locking/reserving ingredients ahead of an event date).
3. **Machine Learning & Predictive Intelligence:**
   - Ingredient & demand forecasting (preventing weekend stockouts and weekday spoilage).
   - Lead conversion scoring (`Hot / Warm / Cold` based on response time, budget fit, site visit).
   - Dynamic pricing & yield optimization (peak/auspicious wedding dates vs. slow weekdays).
   - Menu engineering (`Star / Plowhorse / Puzzle / Dog`) and guest churn / staffing predictions.
4. **Smart HRMS (For Both Employees & Event Guest Lists):**
   - Not only employee rosters, shifts, gig-crew scheduling, overtime, and payroll/tips—also **staff-to-guest ratios** and **integrated event guest lists** (RSVPs, dietary preferences, table/room numbers, VIP host assignments, and check-ins).
5. **Employee Self-Service Portal, RBAC & Tap-In Attendance:**
   - Employees log in with restricted role-based access (`staff` cannot see company revenue or other staff salaries).
   - Includes **Tap-In attendance** via **NFC badge tap, device Biometric passkey (WebAuthn), or rotating Kiosk QR**, **personal shift timetables**, and **live actionable commands** from captains/managers (`Pending → Acknowledged → Done`).
6. **Zero-Cost Tech Stack Matching `anvaddya-farms`:**
   - Must run on **Firebase Spark** (Auth, Firestore in `asia-south1`, FCM) and **Cloudflare Free** (Pages, Workers, D1, KV) with **zero credit card** and **₹0 monthly running cost**.
7. **Design Philosophy, Responsiveness & Android App:**
   - Target an **Android APK** alongside responsive web.
   - Follow the **Apple HIG / iOS-inspired design philosophy** (clean grouped canvas, elevated squircle cards, system color palette, crisp hierarchy) **without** using Apple/iOS logos.
   - Every screen must be **fully responsive** (mobile-first and desktop-ready) with **grouped buttons and controls** so multi-action toolbars never look cluttered.
8. **Button & Interaction Mechanics (`8.1`–`8.5` Template):**
   - **8.1 Haptics & lively interactions:** Subtle vibrations and tactile press animations on primary actions.
   - **8.2 Slide to send a request:** Drag/slide confirmation control for critical actions (e.g., placing venue holds or submitting requests).
   - **8.3 Shake on wrong or missing field:** Immediate horizontal shake + haptic error feedback on missing required fields or slot conflicts.
   - **8.4 Hold to delete data:** Press-and-hold (`Delete my account` / withdraw data) with progress indicator to prevent accidental deletion.
   - **8.5 Bouncing switches & rolling numbers:** Spring-overshoot toggle switches and smooth rolling animated counters for KPIs and cold-store temperatures.
9. **GDPR / DPDP Compliance & Guided Onboarding:**
   - Next to / right after **Google Sign-In**, show a clear **GDPR/DPDP Data Consent notice** detailing every category of collected data with granular opt-in toggles, data export, and withdraw/delete controls.
   - After Google Sign-In + consent, guide new hotel/banquet/cafe owners step-by-step through **setting up their property** (property name, venue mode, spaces/room blocks, and readiness checklist).
10. **15 Unique Brand Name Candidates Checked Against Google / Play Store:**
    - `AtithiStack`, `RasoiSync`, `MehmaanOS`, `ShagunCRM`, `AanganOps`, `HaveliOps`, `PanktiCRM`, `BaradariDesk`, `MehfilStack`, `KhaatirOS`, `BaithakOS`, `ZaykaOps`, `SamarohOS`, `DaawatStack`, `BaraatDesk`.

---

## 2. Complete Functional Features

### 2.1 Multi-Venue CRM & Conflict-Proof Booking Engine
- **Unified Inquiry Inbox:** Captures leads from walk-ins, phone, WhatsApp, Instagram, website, corporate desks, and portals (WedMeGood, Justdial).
- **Conflict-Proof Venue Calendar:** Visual timeline across Banquet Halls, Lawns, Cafe Party Zones, and Hotel Room Blocks with `Morning`, `Evening`, and `Full Day` shift slots. Enforces `Available → Tentative Hold (auto-expiry) → Confirmed → Completed` so overlapping slots can never be double-booked (`full_day` blocks both `morning` and `evening`).
- **Interactive Per-Plate Quote & Milestone Billing:** `Guests × Plate Rate + Add-ons (Decor, DJ, AV, Rooms) + GST` with installment tracking (`Token Advance`, `Pre-Event 50%`, `Final Settlement + Extra Plates`).
- **Banquet Event Order (BEO):** Operational handoff sheet for kitchen, decor, and housekeeping with timings, locked menu, and dietary notes.
- **Hotel Room-Block Cross-Linking:** Links wedding/corporate guest room blocks directly to banquet bookings and company GST details.

### 2.2 Cafe Tables & Guest 360° Retention
- **Table & Small-Group Reservations:** Walk-ins, kitty parties, private cafe buyouts.
- **Guest 360° Memory:** Favorite items, food allergies, visit count, lifetime spend, birthdays, anniversaries, and automated retention triggers.

### 2.3 Scale Inventory, Recipe BOM & Velocity Infographics
- **Raw Commodity Ledger:** Unit-level stock (`kg`, `g`, `pcs`, `liters`, `bottles`, `packets`) with shelf-life and reorder thresholds.
- **Recipe / BOM Reservation Engine:** Separates `Physical Stock`, `Reserved for Confirmed Events`, and `Available Free Stock`.
- **Fast-Moving vs. Slow-Moving Infographics:** Ranked visual velocity bars and turnover indicators highlighting top sellers, fast-burning stock, and slow-moving commodities tying up cold storage.
- **Central Knowledge Base:** Standardized plate portioning, recipes, vendor rate sheets, and operational SOPs.

### 2.4 Edge Machine Learning Intelligence (₹0 Server Cost)
1. **Demand & Ingredient Forecasting:** Exponentially weighted moving average (EWMA) + weekend uplift + locked banquet BOM demand for 7–30 day purchase-order recommendations.
2. **Banquet Lead Conversion Scoring:** Weighted logistic scoring (`0–100%` / `Hot, Warm, Cold`) using response speed, budget-to-plate match, date flexibility, channel, and site visit completion.
3. **Dynamic Pricing & Yield Optimization:** Suggests per-plate and room multipliers for auspicious/peak dates and high occupancy vs. last-minute weekday promos.
4. **Menu Engineering Matrix (BCG Clustering):** Classifies dishes and packages into **Stars**, **Plowhorses**, **Puzzles**, and **Dogs** with actionable bundling recommendations.
5. **Guest Churn & Staffing Volume Prediction:** Flags overdue repeat guests and predicts required staff headcount from combined banquet pax and forecasted cafe covers.

### 2.5 Smart HRMS, Employee Portal & Event Guest Lists
- **Permanent & Gig/Event Crew Directory:** Manages full-time staff alongside per-event freelance servers, chefs, decorators, and valets.
- **Zero-Cost Tap-In Login & Attendance:** Supports **NFC Badge Tap**, **Device Biometric Passkey (WebAuthn)**, and **Kiosk QR**, minting scoped custom tokens without paid SMS/Phone Auth.
- **Employee Timetable & Live Commands:** Staff view their assigned shift timings/areas and update captain/kitchen commands (`Pending → Acknowledged → Done`).
- **ML Staff-to-Guest Ratio Engine:** Calculates recommended captains, servers, chefs, kitchen prep, valets, and housekeeping headcounts.
- **Event Guest List & VIP Host Assignment:** Tracks RSVPs, dietary preferences (`Veg`, `Non-Veg`, `Jain`, `Vegan`), table numbers, hotel suites, assigned staff hosts, and real-time check-in.

### 2.6 GDPR / DPDP Privacy & Guided Onboarding
- **Google Sign-In Consent Gate:** Mandatory workspace auth clearly separated from optional toggles (NFC/Biometric attendance, guest retention offers, ML telemetry).
- **Data Rights Controls:** Data portability export + **Hold-to-Delete / Withdraw Optional Data** control (`8.4`).
- **Step-by-Step Property Onboarding:** Guides new Google Sign-In users through Property Name, Venue Mode preset, First Space/Room Block setup, and Readiness Checklist.

---

## 3. Core Screen Inventory (12 Responsive Screens)

1. **Google Sign-In, GDPR Consent & Property Onboarding Wizard**
2. **Workspace Preset & RBAC Role Switcher** (`Unified / Banquet / Cafe / Hotel` × `Owner / Sales / Kitchen / HR / Staff`)
3. **Executive / Role Dashboard** (rolling KPI cards, cold-store temperature, priority alerts)
4. **Conflict-Proof Venue Calendar** (slot grid + slide-to-hold request + shake validation)
5. **Leads & ML Conversion Pipeline** (`Hot / Warm / Cold` probabilities & scoring reasons)
6. **Quote, Package, Milestone Billing & BEO View**
7. **Cafe Tables & Guest 360° Retention CRM**
8. **Scale Inventory & Event BOM Stock** (physical vs. event-locked reserves)
9. **Sales Velocity Infographics & Knowledge Base SOPs**
10. **ML Intelligence Studio** (BCG menu matrix & interactive dynamic yield pricing simulator)
11. **Smart HRMS Roster, Overtime/Tips & ML Staffing Ratios**
12. **Employee Tap-In Portal (NFC / Biometric / QR), Timetable, Live Commands & VIP Guest List**

---

## 4. Zero-Cost Technical Architecture (`anvaddya-farms` Parity)

| Layer | Technology | Cost Tier | Responsibility |
| :--- | :--- | :--- | :--- |
| **Monorepo** | `pnpm` + `Turborepo` + strict TypeScript | Free | Shared Zod schemas, BOM/ML math, tokens, i18n |
| **Web Frontend** | Next.js static export + Tailwind CSS | Cloudflare Pages (Free) | Responsive mobile + desktop web app (Apple HIG-inspired, grouped controls) |
| **Android App** | Capacitor / Expo Android wrapper + `@capacitor/haptics` | Free / local Gradle | Native Android APK + haptic feedback |
| **Backend & ML API** | Hono on Cloudflare Workers | Cloudflare Free (100k req/day) | REST API, RBAC guards, Edge ML inference, custom token minting |
| **Operational & Analytics DB** | Cloudflare D1 (SQLite) + KV | Cloudflare Free | Commodities, stock movements, sales daily velocity, shift logs, GDPR consent logs, KB articles |
| **Personal & Transactional DB** | Cloud Firestore (`asia-south1`, Mumbai) + Firebase Auth | Firebase Spark (Free, no card) | Org profiles, spaces, leads, bookings, guest PII, event guest lists, staff docs, role-scoped `firestore.rules` |

### RBAC Permission Matrix
- **`owner`**: Full access (`view_financials`, `manage_crm`, `manage_inventory`, `manage_hrms`, `view_beo`, `staff_self_service`).
- **`sales`**: `manage_crm`, `view_beo`, `staff_self_service`.
- **`kitchen`**: `manage_inventory`, `view_beo`, `staff_self_service`.
- **`hr`**: `manage_hrms`, `view_beo`, `staff_self_service`.
- **`staff`**: `staff_self_service` only (NFC/Biometric tap-in, personal timetable, assigned live commands, VIP table check-in—no access to company revenue or other employees' pay).

---

## 5. Notes for Redesign / Next Build

- **Why the first implementation should be replaced/redesigned cleanly:** While the initial prototype, Firebase Spark project (`atithiflow-crm-26`), Cloudflare D1 (`atithiflow-ops`), Worker, Pages deployment, and Android Capacitor build validated the architecture end-to-end, the visual UI/UX needs a dedicated redesign pass tailored specifically to your exact aesthetic standards (native-feeling Android/mobile polish, true Apple-caliber layout craft, deeper live Firestore + Auth persistence across every screen instead of fallback seed arrays, and refined interactive workflows).
- **Existing Cloud Resources Ready to Reuse:**
  - GitHub Repository: `https://github.com/shiwanshra1/banquet-crm`
  - Firebase Spark Project: `atithiflow-crm-26` (`asia-south1` Firestore + security rules & indexes)
  - Cloudflare D1 Database: `atithiflow-ops` (`e86d9b44-6ee4-43f3-a547-ba43ee4cf7ac`)
  - Cloudflare KV Namespace: `295863627f4d44bc92a4ef15ae0007a6`
