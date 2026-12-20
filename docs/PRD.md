# AtithiFlow — Product Requirements (v1)

Working name **AtithiFlow** (final brand to be chosen). One Android app that runs a banquet hall, marriage
hall, cafe or hotel: sales, events, kitchen stock and (Phase 2) staff and predictions. iOS comes later from
the same Expo codebase.

## Who uses it

| Role | What they do in the app |
|---|---|
| **Owner / GM** | Everything, including money and reports |
| **Sales / front desk** | Leads, calendar, quotes, bookings, payments, guest lists |
| **Kitchen / store** | Stock, recipes, purchases, wastage, stock counts, BEO (read) |
| **HR / floor captain** | Staff, shifts, tasks (Phase 2), BEO (read) |
| **Staff** | Own shifts, tasks, guest check-in (Phase 2) |

Every property is a separate workspace (`org`). One person can belong to several properties with a
different role in each.

## Phase 1 — Core platform (build now)

### 1A. Foundation
- Google Sign-In (Firebase Auth, free). No phone OTP (needs a paid Firebase plan).
- **DPDP consent screen** right after sign-in: what we collect, why, optional toggles, export and delete.
- **Property setup wizard:** name, type (Banquet / Cafe / Hotel / All-in-one), city, GSTIN, GST %, then
  first halls/spaces (name, type, capacity, base plate rate), then readiness checklist.
- **Team:** owner creates an invite code per role; a teammate signs in and enters it.
- Role-based screens: a role only sees the tabs it is allowed to (enforced by the API too).

### 1B. Banquet CRM
- **Leads:** source (walk-in, phone, WhatsApp, Instagram, website, WedMeGood, Justdial, corporate,
  referral), event type, date + slot, guests, budget, notes. Stages: New → Contacted → Site visit →
  Tasting → Hold → Won / Lost (with a reason). Hot / Warm / Cold score with plain reasons.
- **Paste a WhatsApp enquiry** → the app pulls out name, phone, date, guest count and budget.
- **Venue calendar:** month grid per space with Morning / Evening / Full day slots.
  Free → **Hold** (auto-expires, default 72 h) → **Confirmed** → Completed / Cancelled.
  **A slot can never be double-booked** (enforced in the database, not just the app).
- **Quote & booking:** guests × plate rate + add-ons (decor, DJ, rooms…) + GST = total.
  Payment **milestones** (token, pre-event, final). Record payments; **UPI QR** for each milestone
  (free `upi://pay` link, no gateway).
- **BEO (Banquet Event Order):** menu package, timings, special notes, dietary counts; share as text to
  WhatsApp.
- **Event guest list:** name, phone, side (bride/groom/host), diet (veg / non-veg / Jain / vegan),
  table, RSVP, check-in.

### 1C. Inventory
- **Items:** name, category, unit (kg, g, L, ml, pcs, packet, bottle, box), reorder level, cost, shelf life.
- **Stock movements** (an append-only ledger): purchase, issue to kitchen/event, wastage (with reason),
  return, count adjustment. Stock on hand is always the sum of the ledger.
- **Recipes / packages (BOM):** a menu package lists items per plate (e.g. Paneer 0.08 kg/plate).
- **Event reservations:** confirmed and held bookings reserve stock → *Physical / Reserved / Free*.
- **Shortfall & reorder list:** what to buy for the next 7 / 14 days of events + average daily use.
- **Fast / slow movers** with simple bar charts. **Expiry alerts** by batch.
- **Vendors & purchase orders:** draft PO from the reorder list, mark received (creates purchase movements).
- **Expected vs actual:** for a completed event, recipe-expected use vs what was issued → leakage %.

## Phase 2 — Intelligence and expansion (after Phase 1 ships)
- **Smart HRMS:** permanent + gig staff, shifts/timetable, attendance (geofence + rotating QR kiosk, NFC
  optional), live tasks Pending → Acknowledged → Done with push, overtime, tips pool, payroll export.
- **ML & analytics:** turnout prediction (guaranteed vs actual pax), ingredient demand forecast with
  weekly + wedding-season effects, lead scoring trained on own won/lost history, dynamic plate pricing
  (muhurat calendar), menu engineering (Star/Plowhorse/Puzzle/Dog), owner dashboard.
- **Cafe & hotel:** tables, menu, guest 360°, hotel room blocks linked to weddings.
- **Web console** (Next.js) for desktop back-office.
- **iOS** build (needs the Apple Developer Program, $99/yr).

## Rules
- ₹0/month: Firebase Spark + Cloudflare Free only. No credit card, no paid SMS, no paid gateways.
- Android first. Works on a cheap phone; big touch targets (56 dp); Hindi + English.
- Every irreversible action uses hold-to-confirm; every "send" uses slide-to-confirm; wrong input shakes.
