# AtithiFlow — Technical Requirements

Same stack as `farms` (₹0/month, no credit card).

```
apps/
  mobile/   Expo SDK 58 + React Native 0.88, Expo Router, NativeWind, Reanimated 4,
            React Native Firebase (Auth), Google Sign-In. Android only for now.
  api/      Hono on Cloudflare Workers. D1 (SQLite) = system of record. KV = small cache.
packages/
  shared/   Zod models + all business logic (slots, quotes, GST, BOM, ledger, scoring). Pure TS, tested.
  server/   Firebase ID-token verification for Workers (jose + Google JWKS).
  tokens/   Colours, radii, spacing, springs (pastel palette from UX_REVAMP_1_1 §3.2).
  i18n/     English + Hindi strings.
```

## Data: D1 first
Firestore's free tier (50k reads/day) runs out fast when every phone lists bookings and stock. So:
- **D1** holds everything (orgs, members, spaces, leads, bookings, slots, payments, guests, inventory).
  Free: 5M row reads + 100k row writes per day, 5 GB.
- **Firebase** is used only for **Auth** (Google sign-in) and later **FCM** push. No Firestore in Phase 1.
- Every table has `org_id`; every query filters by it. Money is stored in **paise** (integers).

## Auth and roles
1. App signs in with Google → Firebase ID token.
2. Every API call sends `Authorization: Bearer <idToken>`.
3. The Worker verifies the token against Google's public keys (`packages/server`), then loads the
   caller's membership for the `x-org-id` header from D1 → role → permission check.
4. Permissions live in `packages/shared/src/rbac.ts` and are used by both the API and the app.
Local development: `AUTH_DEV_BYPASS=1` in `.dev.vars` accepts `Bearer dev:<uid>:<email>` (never in prod).

## No double booking
`booking_slots(space_id, date, part)` has a **UNIQUE** index. A full-day booking writes both `morning`
and `evening` rows. Creating a booking inserts the booking + its slot rows in **one D1 batch** (a
transaction): if any slot is taken, the whole batch fails → HTTP 409. Expired holds are released by a
cron every 15 minutes (and lazily before each slot check).

## Inventory ledger
`stock_moves` is append-only (`qty` signed, base unit). On hand = `SUM(qty)`. Reservations are computed
from held/confirmed bookings × package recipe × guests, never stored.

## Free-tier budget (Phase 1, one property, busy day)
| Resource | Limit/day | Expected |
|---|---|---|
| Worker requests | 100,000 | < 3,000 |
| D1 rows read | 5,000,000 | < 200,000 |
| D1 rows written | 100,000 | < 2,000 |
| Firebase Auth | free (no SMS) | — |

## Building the APK (on the other laptop)
See `README.md` → *Build the Android APK*. Needs JDK 17 + Android SDK (platform 36, build-tools 36).
