# Build plan

## Phase 1 — Core platform
- [x] P1.0 Monorepo, docs, CI
- [x] P1.1 `packages/shared`: models, RBAC, slots, quotes/GST, milestones, UPI link, BOM, ledger, lead score, enquiry parser (+ tests)
- [x] P1.2 `apps/api`: D1 schema, auth middleware, orgs/members/invites, spaces, leads, bookings (no double booking), payments, guests, inventory, vendors, POs, reports (+ tests)
- [x] P1.3 `apps/mobile`: design system + motion components
- [x] P1.4 Sign-in, consent, property wizard, join with invite code
- [x] P1.5 Leads, calendar, booking/quote/payments, BEO, guest list
- [x] P1.6 Inventory: items, moves, recipes, reorder list, movers, vendors, POs, expected vs actual
- [ ] P1.7 Founder: Firebase Android app + SHA-1, deploy Worker, build APK, field test
- [ ] P1.8 Fixes from field test

## Phase 2 — Intelligence and expansion
- [x] P2.1 HRMS: staff, shifts (bulk per event), attendance (rotating 6-digit kiosk code + manual register), tasks, payroll (+ CSV for Excel)
- [x] P2.2 Reports: revenue mix (events / cafe / rooms), collections, hall and room occupancy, food cost %, wastage, lead sources
- [x] P2.3 Forecasts, in TypeScript inside the Worker (no Python, no extra service): plates to cook from past turnout,
      per-plate price suggestion (season, weekend, demand), stock demand from upcoming events
- [x] P2.4 Cafe: tables, menu with recipes, orders, kitchen slips + kitchen screen, bill with UPI QR, stock used on payment, daily sales
- [x] P2.5 Hotel rooms: room grid, reservations (no double booking per night), check in / out
- [x] P2.6 Guest 360°: one mobile number across enquiries, events, cafe and stays
- [ ] P2.7 Founder: field test of Phase 2 with real staff
- [ ] Deferred: push notifications (FCM), GPS geofence check-in, web console, iOS build
