# AtithiFlow CRM — Build Plan

## Phase 1 — Foundation & Specs
- [x] `docs/PRD.md`, `docs/TRD.md`, `docs/decisions.md`, `docs/BUILD_PLAN.md`
- [x] Monorepo scaffold (`pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `package.json`)
- [x] `packages/shared` (Zod schemas, CRM/Inventory/ML/HRMS models, BOM, staffing, RBAC)
- [x] `packages/server` (Firebase JWT verification via `jose`, custom token minting, RBAC guard)
- [x] `packages/tokens` (Apple HIG-inspired neutral & system palette) & `packages/i18n` (`en`, `hi`)

## Phase 2 — Backend, Database & ML Engine (`apps/api` + `firebase/`)
- [x] Cloudflare D1 SQL migrations (`commodities`, `stock_movements`, `sales_daily`, `shift_logs`, `kb_articles`)
- [x] Hono API routes (`/health`, `/workspace`, `/crm/leads`, `/crm/bookings`, `/ml/insights`, `/hrms/punch`, `/hrms/commands/:id`)
- [x] Edge ML Engine (EWMA demand forecast, logistic lead scoring, BCG menu matrix, dynamic yield pricing, staffing ratios)
- [x] Firebase `firestore.rules`, `firestore.indexes.json`, `firebase.json`
- [x] Unit tests with Vitest for shared math, BOM reservations, RBAC, conflict guard, and API routes

## Phase 3 — Personalized Hospitality Web App (`apps/web`)
- [x] Next.js static export (`output: "export"`) + Tailwind CSS with Apple HIG-inspired responsive grids & grouped controls
- [x] Workspace Personalization Switcher (`Unified`, `Banquet`, `Cafe`, `Hotel`) & RBAC Role Switcher (`Owner`, `Sales`, `Kitchen`, `HR`, `Staff`)
- [x] Venue Calendar (conflict-proof slot holds, quotes, milestones, BEO)
- [x] Leads & Guest 360° CRM
- [x] Inventory & Sales Velocity Infographics + Knowledge Base
- [x] ML Intelligence Studio (Menu Matrix + Dynamic Yield Pricing Simulator)
- [x] Smart HRMS, NFC/Biometric/QR Tap-In, Live Floor Commands & Event Guest List Check-In

## Phase 4 — Verification & GitHub Push
- [x] Run `pnpm typecheck`, `pnpm test`, and `pnpm build` across all packages
- [x] Commit & push all milestones to `https://github.com/shiwanshra1/banquet-crm`
