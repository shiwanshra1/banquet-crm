# AtithiFlow CRM — Technical Requirements Document (TRD)

**Version:** 1.0  
**Date:** 16 December 2026  
**Architecture Parity:** Matches the `anvaddya-farms` zero-cost Firebase Spark + Cloudflare Free monorepo architecture.

---

## 1. Hard Constraints

1. **No Credit Card / ₹0 Baseline:** Built strictly on **Firebase Spark** (Auth, Firestore, FCM) and **Cloudflare Free** (Pages, Workers, KV, D1). Do not use Firebase Cloud Functions, Cloud Storage, Firebase Phone Auth, or paid third-party ML/DB APIs.
2. **TypeScript Everywhere:** Single `pnpm` + `Turborepo` monorepo with strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`).
3. **Firestore Free Tier Discipline:** 1 GiB storage, 50,000 reads / 20,000 writes / 20,000 deletes per day. Personal/PII and core transactional records live in **Firestore (`asia-south1`, Mumbai)**; aggregated telemetry, inventory snapshots, velocity metrics, ML feature tables, and audit logs live in **Cloudflare D1**; cached config/reference bundles and sessions live in **Cloudflare KV**.
4. **Cloudflare Workers Free Limits:** 100,000 requests/day, 10 ms CPU per invocation, 50 subrequests/request, up to 5 Cron Triggers. Keep ML inference lightweight and deterministic in TypeScript.

---

## 2. System Architecture

```
┌──────────────────────────────────┐
│  apps/web (Next.js Static Export)│  Hosted on Cloudflare Pages (Free)
│  Tailwind CSS + Recharts/SVG UI  │  Role views: Owner, Sales, Kitchen, HR
└───────────┬──────────────────┬───┘
            │                  │
            ▼                  ▼
┌───────────────────┐  ┌──────────────────────────────────────────┐
│ Firebase (Spark)  │  │ apps/api (Cloudflare Worker + Hono)      │
│ • Auth (Google /  │  │ • REST API (/api/v1/*) + Cron Triggers   │
│   Custom Token)   │  │ • ML Engine (Forecast, Scoring, Pricing) │
│ • Firestore       │  │ • KV (bundles, sessions, OAuth cache)    │
│   (asia-south1)   │  │ • D1 SQLite (inventory logs, sales       │
│ • Security Rules  │  │   velocity, ML aggregates, shift logs)   │
└───────────────────┘  └──────────────────────────────────────────┘
```

---

## 3. Monorepo Layout

```text
crm/
├─ docs/
│  ├─ PRD.md
│  ├─ TRD.md
│  ├─ BUILD_PLAN.md
│  └─ decisions.md
├─ apps/
│  ├─ web/                     # Next.js static export (Cloudflare Pages)
│  │  ├─ src/app/              # App Router pages (Dashboard, Banquet Calendar, CRM, Inventory, ML, HRMS, Guest List, Knowledge Base, Settings)
│  │  ├─ src/components/       # Shared UI components, charts/infographics, workspace preset switcher
│  │  └─ src/lib/              # Firebase client, API client, demo/offline store fallback
│  └─ api/                     # Cloudflare Worker (Hono + Cron Triggers + D1)
│     ├─ src/index.ts          # Hono router + scheduled cron handler
│     ├─ src/routes/           # venues, leads, bookings, quotes, inventory, ml, hrms, guests, kb
│     ├─ src/engine/           # Lightweight TS ML algorithms (forecast, leadScore, menuMatrix, pricing, staffing)
│     ├─ migrations/           # D1 SQL schema & seed migrations
│     └─ wrangler.toml
├─ packages/
│  ├─ shared/                  # Zod schemas, domain models, BOM/recipe math, staffing ratio engine, formatting
│  ├─ server/                  # Worker-only Firebase Auth JWT verification (`jose`), Firestore REST client, FCM v1
│  ├─ tokens/                  # Design tokens & Tailwind preset
│  └─ i18n/                    # Localization dictionaries (en, hi)
├─ firebase/
│  ├─ firestore.rules          # Role & property-scoped security rules
│  ├─ firestore.indexes.json   # Composite indexes
│  └─ firebase.json            # Local emulator configuration
├─ package.json
├─ pnpm-workspace.yaml
├─ turbo.json
└─ tsconfig.base.json
```

---

## 4. Data Partitioning (Firestore vs. D1 vs. KV)

### 4.1 Cloud Firestore (`asia-south1` — Personal & Core Transactional Data)
- `orgs/{orgId}` — Property profile, enabled venue presets (`banquet`, `cafe`, `hotel`), custom pipeline stages, custom fields, tax/GST settings.
- `orgs/{orgId}/spaces/{spaceId}` — Halls, lawns, cafe zones, room categories, capacity, shift definitions, base rates.
- `orgs/{orgId}/leads/{leadId}` — Customer contact, event/reservation type, preferred date/slot, guest count, pipeline stage, ML score, follow-up tasks.
- `orgs/{orgId}/bookings/{bookingId}` — Confirmed slot lock (`date + spaceId + shift`), quote breakdown, milestone payments, BEO notes.
- `orgs/{orgId}/guests/{guestId}` — Cafe/Hotel/Event guest profiles, allergies, preferences, birthday/anniversary, lifetime spend, VIP tag.
- `orgs/{orgId}/eventGuests/{bookingId}/attendees/{attendeeId}` — Wedding/event guest list, RSVP, table/room assignment, VIP host assignment, check-in status.
- `orgs/{orgId}/staff/{staffId}` — Employee & gig-crew profiles, role, pay rate, shift assignments.

### 4.2 Cloudflare D1 (Non-Personal Operational, Inventory & ML Analytics)
- `commodities` — Ingredient catalog (SKU, unit, reorder threshold, shelf life, unit cost, current physical stock, reserved event stock).
- `recipes` & `recipe_items` — Menu item & banquet package BOM mappings to raw commodities.
- `stock_movements` — Deductions, restocks, event reservations, wastage entries.
- `sales_daily` — Aggregated daily dish/package volume & margin metrics for velocity infographics.
- `ml_forecasts` — Cached 7/14/30-day ingredient demand predictions and menu engineering quadrants.
- `shift_logs` — Attendance, overtime hours, and event crew allocations.
- `kb_articles` — Knowledge base SOPs, recipes, and vendor rate notes.

### 4.3 Cloudflare KV (Edge Cache & Sessions)
- `bundle:{orgId}` — Pre-compiled workspace config, spaces, and menu metadata to minimize Firestore reads.
- `oauth:google_sa` — Cached Google OAuth access token for Firestore REST / FCM calls.

---

## 5. Lightweight Edge Machine Learning Engine (`apps/api/src/engine/`)

Designed to run inside Cloudflare Workers' 10 ms CPU budget with zero external paid inference calls:
1. **Demand Forecaster (`forecast.ts`):** Seasonal Holt-Winters / weighted moving average combined with day-of-week multipliers + deterministic **confirmed banquet BOM demand** (`physical_needed = predicted_cafe_burn + locked_banquet_bom - current_available_stock`).
2. **Lead Conversion Scorer (`leadScore.ts`):** Logistic-style weighted scoring model across response latency, package budget alignment, date flexibility, site visit completion, and source conversion priors.
3. **Menu Engineering Classifier (`menuMatrix.ts`):** Computes median popularity and contribution margin across all dishes/packages to classify items into `Star`, `Plowhorse`, `Puzzle`, or `Dog` + slow-moving stock bundles.
4. **Dynamic Yield Pricer (`pricing.ts`):** Adjusts suggested per-plate and room rates using booking lead time, remaining slot scarcity, and peak/auspicious calendar multipliers.
5. **Smart Staffing Ratio (`staffing.ts`):** Computes required captains, servers, kitchen prep, housekeeping, and valets from predicted cafe covers and confirmed banquet pax.

---

## 6. Authentication & Security

- **Primary Login:** Firebase Auth with Google Sign-In (`signInWithPopup` / redirect) — free on Spark.
- **Employee Tap-In & Biometric Portal Login:** Zero-cost **NFC Badge UID (`NDEFReader` Web NFC)**, **Device Biometric Passkey (WebAuthn `navigator.credentials.get`)**, or **Kiosk Rotating QR** verified by the Cloudflare Worker, which mints a role-scoped Firebase custom token (`packages/server`) with `role: "staff"` claims.
- **RBAC Enforcement:** Both the Cloudflare Worker API middleware and `firestore.rules` enforce strict `orgId` tenant isolation and role permissions (`owner`, `sales`, `kitchen`, `hr`, `staff`) so employees can access their timetable, punch-in logs, and live commands without accessing revenue, customer PII, or other employees' payroll.
