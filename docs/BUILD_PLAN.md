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

## Phase 3 — The hotel owner's view (one phase, built Dec 2026)
- [x] P3.1 Setup wizard: property details, outlets (own or shared kitchen & store), room types & rates, "N floors × M rooms"
- [x] P3.2 Logins: 13 roles, owner approves join requests (property code / QR), pre-approved emails, per-person permission ticks,
      outlet limits, instant removal, 4-digit PIN for a shared phone. Google sign-in only.
- [x] P3.3 Approvals inbox (discount over limit, petty cash, leave, salary advance, purchase orders) and activity feed
- [x] P3.4 Enquiry / call log in 3 taps, returning-guest lookup, follow-ups, stats (conversion, lost demand, busy-hour heat map)
- [x] P3.5 Stock per outlet store, transfers, use/waste per outlet; staff board (check-ins only, no GPS)
- [x] P3.6 Hotel: guest bill (folio) with room/meal/extra charges, payments, GST split, invoice numbers, typed ID + Form C,
      rate plans & seasons, corporate accounts, housekeeping board, repair tickets that block rooms, night audit
- [x] P3.7 Command centre (money vs target, floor map, outlets, people, inbox, alerts, no-show risk), 14-night forecast
      with suggested rates, GST summary, budget vs actual, all-properties view
- [x] P3.8 Registers: shift handover, petty cash, gate register, leave; guest feedback QR + QR menu (public pages)
- [x] P3.9 Excel in (paste rows: rooms, staff, items, menu, vendors) and out (CSV links)
- [x] P3.10 Claude / ChatGPT connector (MCP, OAuth): owner only, read-only, guest details hidden by default, on/off, keys, query log
- [ ] P3.11 Founder: field test with a real hotel
- [x] P3.12 Blue-and-white design, dark mode, whole app in everyday Hindi; about 60 edge cases fixed ("warn, never block")
- [x] P3.13 Each person's story: staff QR cards and scanning, split shifts, late and extra hours, salary slips, CSV files,
      returning guests, walk-in check-in, guest story, split bills, extra plates, supplier dues, printed bills
      (list in `docs/EDGE_CASES.md`)
- Not built: PF/ESI, one booking for several rooms, OTA channel manager
- Not doing (free tier): photos/uploads, in-app chatbot, GPS tracking

