# AtithiFlow CRM — Build Plan

## Phase 1 — Foundation & Specs (Current)
- [x] `docs/PRD.md`, `docs/TRD.md`, `docs/decisions.md`, `docs/BUILD_PLAN.md`
- [ ] Monorepo scaffold (`pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `package.json`)
- [ ] `packages/shared` (Zod schemas, CRM/Inventory/ML/HRMS models, BOM & staffing calculators)
- [ ] `packages/server` (Firebase JWT verification via `jose`, Firestore REST client, FCM helper)
- [ ] `packages/tokens` & `packages/i18n`

## Phase 2 — Backend, Database & ML Engine (`apps/api` + `firebase/`)
- [ ] Cloudflare D1 SQL migrations (`commodities`, `recipes`, `stock_movements`, `sales_daily`, `ml_forecasts`, `shift_logs`, `kb_articles`)
- [ ] Hono API routes (`/health`, `/workspace`, `/crm`, `/inventory`, `/ml`, `/hrms`, `/kb`)
- [ ] Edge ML Engine (`forecast.ts`, `leadScore.ts`, `menuMatrix.ts`, `pricing.ts`, `staffing.ts`)
- [ ] Firebase `firestore.rules` (authored via `firestore-rules-author`), `firestore.indexes.json`, `firebase.json`
- [ ] Unit tests with Vitest for shared math, BOM reservations, and ML predictions

## Phase 3 — Personalized Hospitality Web App (`apps/web`)
- [ ] Next.js static export (`output: "export"`) + Tailwind CSS
- [ ] Workspace Personalization Switcher (`Banquet & Marriage Hall`, `Cafe`, `Hotel`, `Unified All-in-One`) & Role Switcher (`Owner`, `Sales`, `Kitchen`, `HR`)
- [ ] **Dashboard:** Unified KPIs, expiring holds, stock alerts, ML insights
- [ ] **Banquet & Venue Calendar:** Conflict-checked slot grid, tentative holds, quote & milestone payment drawer, BEO sheet
- [ ] **Cafe & Guest 360°:** Table reservations, guest profiles, birthdays/loyalty, retention triggers
- [ ] **Inventory & Velocity Infographics:** Commodity stock vs. event-locked reserves, recipe BOM, fast/slow-moving visual charts, Knowledge Base
- [ ] **ML Intelligence Studio:** 7–30 day commodity forecast chart, lead conversion probabilities, BCG menu engineering quadrant, dynamic pricing advisor
- [ ] **Smart HRMS & Guest List:** Shift & gig-crew roster, ML staff-to-guest gap detector, payroll/tip pool, RSVP & VIP host assignment command view

## Phase 4 — Verification & GitHub Push
- [ ] Run `pnpm typecheck`, `pnpm test`, and `pnpm build`
- [ ] Initialize git repo, commit clean history, and push to user's GitHub repository
