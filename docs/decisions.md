# Decisions Log

| Date | Decision | Why |
|---|---|---|
| 2026-12-16 | Match `anvaddya-farms` stack: pnpm + Turborepo + TypeScript + Next.js static export (Cloudflare Pages) + Hono (Cloudflare Workers) + Firebase Spark + Cloudflare D1/KV | Zero monthly cost, no credit card required, consistent codebase across founder's projects |
| 2026-12-16 | Partition personal/transactional data in Firestore (`asia-south1`) and inventory/velocity/ML/logs in Cloudflare D1 | Keeps Firestore Spark within 50k reads/20k writes daily limits while enabling fast SQL analytics & infographics |
| 2026-12-16 | Run lightweight statistical/ML algorithms directly in TypeScript inside Cloudflare Workers | Avoids paid Python/GPU inference hosting while delivering demand forecasting, lead scoring, menu engineering, dynamic pricing, and staffing predictions |
| 2026-12-16 | Support workspace personalization via modular venue presets (`banquet`, `cafe`, `hotel`) | Lets a pure marriage hall, a neighborhood cafe, or a full hotel+banquet resort hide irrelevant clutter while sharing one core data model |
| 2026-12-16 | Unify Employee HRMS with Event Guest Lists & VIP Host Assignments | Hospitality labor cost and guest experience depend directly on live staff-to-guest ratios and seating/room coordination |
