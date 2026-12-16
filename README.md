# AtithiFlow CRM

Unified **Hospitality CRM, Scale Inventory & Velocity Analytics, Edge ML Intelligence, and Smart HRMS** for **Banquets, Marriage Halls, Cafes, and Hotels** — built on a **₹0/month zero-credit-card stack** matching `anvaddya-farms`.

## Documentation
- [Product Requirements Document (PRD)](./docs/PRD.md)
- [Technical Requirements Document (TRD)](./docs/TRD.md)
- [Build Plan](./docs/BUILD_PLAN.md)
- [Decisions Log](./docs/decisions.md)

## Tech Stack
- **Monorepo:** `pnpm` + `Turborepo` + strict TypeScript
- **Frontend:** Next.js static export (`apps/web`) + Tailwind CSS on **Cloudflare Pages**
- **Backend & ML Engine:** Hono REST API + Cron Triggers + Edge ML (`apps/api`) on **Cloudflare Workers**
- **Databases:** **Firebase Spark** (Firestore `asia-south1`, Firebase Auth, FCM) + **Cloudflare D1** (SQLite analytics/inventory/logs) + **Cloudflare KV** (edge bundle cache)
