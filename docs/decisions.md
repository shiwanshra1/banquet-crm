# Decisions log

| Date | Decision | Why |
|---|---|---|
| 2026-12-20 | Fresh codebase; the old `banquet-crm` prototype is not reused | Founder: start clean |
| 2026-12-20 | Same stack as `farms`: pnpm + Turborepo + TS, Expo (Android), Hono on Workers, D1, Firebase Spark | Founder's usual stack, ₹0/month |
| 2026-12-20 | Android first; iOS later from the same Expo code | Apple publishing needs $99/yr |
| 2026-12-20 | D1 is the system of record; Firebase only for Auth (+ FCM later) | Firestore free reads run out fast |
| 2026-12-20 | Double booking blocked by a UNIQUE slot index + one D1 batch | Safe even with two phones at once |
| 2026-12-20 | Money in paise (integers); GST computed in shared code | No rounding drift |
| 2026-12-20 | Two phases: P1 = foundation + banquet CRM + inventory; P2 = HRMS + ML + cafe/hotel + web console | Founder's split |
| 2026-12-20 | Design = farms UX 1.1 pastel palette + motion set (press-sink, slide-to-send, hold-to-delete, shake, bounce switch, rolling numbers) | Founder's reference file |
| 2026-12-20 | Working name AtithiFlow, Android package `in.atithiflow.app` | Rename before first Play Store upload |
