# Tech stack

The stack AtithiFlow is built on, written so the next app can start from the same base. Versions are the
ones in this repo in December 2026. For the look and feel, see [UI_PREFERENCES.md](UI_PREFERENCES.md).

---

## 1. The stack at a glance

| Layer | Choice | Why |
|---|---|---|
| Language | **TypeScript 5.9**, strict, everywhere | One language for app, server and shared logic |
| Repo | **pnpm 10 workspaces + Turborepo 2**, Node 22 | App, server and shared code in one repo |
| Android app | **Expo SDK 58 + React Native 0.88 + React 19.3** | One codebase; iOS can be added later |
| Navigation | **Expo Router 58** (file-based routes) | Screens are files under `app/` |
| Styling | **NativeWind 4 + Tailwind CSS 3.4**, design tokens package | Utility classes driven by shared tokens |
| Animation | **Reanimated 4.7 + Worklets**, Gesture Handler 3.3 | Spring physics, sheets, gestures at 60 fps |
| Charts & QR | **react-native-svg 15**, qrcode-generator | Own SVG charts; UPI QR codes |
| Icons & fonts | **@expo/vector-icons** (Material Community Icons), **Noto Sans** | One icon pack; Hindi + English font |
| Sign-in | **Firebase Auth** + Google Sign-In (React Native Firebase 27) | Google login only, no passwords |
| Server | **Cloudflare Workers + Hono 5** | Serverless API, no server to manage |
| Database | **Cloudflare D1** (SQLite), SQL migrations | Relational data on the edge |
| Validation | **Zod 4**, schemas shared by app and server | One source of truth for data shapes |
| Auth on server | **jose** verifies Firebase ID tokens | No Firebase Admin SDK needed |
| Tests | **Vitest 5** | Shared logic and API routes |
| Lint & format | ESLint 10 + typescript-eslint, Prettier 3 | Same style everywhere |
| CI | GitHub Actions: install → typecheck → test | Every push and pull request |
| AI access | Read-only **MCP** connector with OAuth, on the Worker | Owner can use Claude / ChatGPT; no chatbot in the app |

Everything runs on **free plans**: Cloudflare Workers Free, D1 Free, Firebase Spark (Auth only),
GitHub. No paid service, no Firebase Storage (so no photo uploads), no Python service.

---

## 2. Repo layout

```
apps/
  mobile/          Expo / React Native Android app          → the APK
    app/           Expo Router screens (one file per screen, (tabs)/ for the bottom bar)
    src/components Design-system components (Card, Sheet, BigButton, Charts, motion/…)
    src/lib        api client, session, haptics, formatting, labels
    src/theme      re-exports tokens for the app
    plugins/       Expo config plugins (release signing)
  api/             Cloudflare Worker (Hono) + D1           → the server
    src/routes     one file per area (bookings, hotel, stock, team, ai…)
    src/middleware auth (Firebase token, role permissions, staff PIN)
    migrations/    numbered D1 SQL files (0001_…, 0002_…)
    test/          Vitest route tests
packages/
  shared/          business logic + Zod models: money, GST, slots, RBAC, forecasts, parsers (+ tests)
  server/          server helpers (Firebase token verification with jose)
  tokens/          colours, typography, spacing, springs + Tailwind preset
  i18n/            Hindi and English strings
docs/              PRD, TRD, build plan, decisions, UI preferences, this file
```

Workspace packages are consumed as TypeScript source (`"main": "./src/index.ts"`), named
`@<app>/shared`, `@<app>/tokens`, etc. — no build step between packages.

---

## 3. Mobile app

- **Expo SDK 58**, React Native **0.88.2**, React **19.3**, **New Architecture** and **Hermes** (defaults).
- **Development build**, not Expo Go: `expo-dev-client`, `expo prebuild --platform android --clean`, then
  Gradle. Native folders (`android/`) are generated, not committed.
- `app.config.ts` (not JSON) so config can read the environment: Android only, portrait, light and dark mode,
  package id, adaptive icon, splash in the background colour, `expo-build-properties` (Kotlin 2.3.21 for
  RN Firebase 27, cleartext HTTP only in dev builds).
- **Expo Router**: file-based screens, a `(tabs)` group with a custom bottom bar, deep-link scheme
  (e.g. `atithiflow://join?code=…`).
- **Styling**: NativeWind classes; colours and sizes come only from `packages/tokens`.
- **Data**: a small fetch wrapper (`src/lib/api.ts`) that adds the Firebase ID token, plus two hooks:
  `useApi<T>(path)` → `{ data, error, refresh, refreshing }` with `invalidate(prefix)`, and
  `useSubmit()` → `{ run, busy, fields }` for saving with field errors and toasts.
- **Session**: `src/lib/session.tsx` loads the org, the server's permission list and outlets; screens check
  `can('permission')`. The server enforces the same rules.
- **Storage**: AsyncStorage for small local settings; NetInfo for offline banners.
- **Other libs**: Safe Area Context, Screens, Splash Screen, Status Bar, System UI, Linking, Constants, Fonts.
- **QR scanning**: `expo-camera`, only for reading codes (no sound, no saved pictures). **CSV files**:
  `expo-document-picker` + `expo-file-system`. **Printing** staff cards and guest bills: `expo-print`.
- **Haptics**: vibration ticks on press, success and warning (permission `VIBRATE`).

## 4. Server

- **Cloudflare Workers** with **Hono 5**; entry `src/index.ts`, app in `src/app.ts`, one router per area.
- **D1** (SQLite) bound as `DB`; schema changes only through numbered migrations in `migrations/`,
  applied with `wrangler d1 migrations apply <db> --local | --remote`.
- **Auth middleware**: verifies the Firebase ID token (Google public keys, `jose`), loads the member and
  role, computes effective permissions, checks outlet limits, and accepts a shared-phone PIN header
  (`x-staff-pin: staffId:pin`).
- **Validation**: every request body and response parsed with Zod schemas from `packages/shared`.
- **No cron jobs** (the free plan allows only 5 per account): time-based work (expired holds) runs lazily
  whenever the related data is read or written.
- **Public pages** (QR menu, feedback, OAuth consent) are plain HTML served by the Worker in the app's palette.
- **MCP connector**: OAuth flow, owner-only, read-only tools, guest data masked by default, on/off switch,
  key revocation, every query logged.
- **Config**: `wrangler.jsonc` with `vars` (Firebase project id, dev-auth bypass flag) and the D1 binding.
  Secrets only via `wrangler secret put`, never in the repo.

## 5. Shared logic (`packages/shared`)

Pure, tested TypeScript used by both app and server:

- **Money in integer paise** (never floats); Indian number formatting.
- **Dates in IST** as `YYYY-MM-DD` strings.
- **GST**: quote and invoice splits (CGST/SGST/IGST), room GST by tariff slab.
- **Booking slots** with no double booking; room nights; holds with expiry.
- **RBAC**: roles → permissions, per-person overrides, outlet limits.
- **UPI** payment links for QR codes.
- **Inventory**: recipes (bill of materials), reorder lists, movers, used vs planned.
- **Forecasts**: Holt's linear exponential smoothing, learned turnout per event type, demand-based price
  and room-rate suggestions with safe limits, occupancy forecast, no-show risk, lead score, staffing.
  Every result carries a plain-language reason. Runs inside the Worker — no ML service.
- **Parsers**: WhatsApp enquiry text → date, guests, event type; Excel/CSV paste (tab or comma).

## 6. Quality

- `tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `isolatedModules`,
  `moduleResolution: Bundler`, target ES2022.
- `pnpm typecheck` (Turbo, all packages) · `pnpm test` (Vitest) · `pnpm lint` (ESLint) · `pnpm format` (Prettier).
- CI on GitHub Actions runs install (frozen lockfile), typecheck and tests on every push and PR.
- Commit style used so far: small commits, one per file, each pushed to GitHub.

## 7. Building the APK (Windows)

| Tool | Version used |
|---|---|
| Node.js | 22 |
| pnpm | 10 |
| JDK | Microsoft OpenJDK **17** |
| Android SDK | Platform + Build-Tools **36**, Gradle 9.4 (from the wrapper) |
| NDK | **27.1.12297006** |
| CMake | **3.31.6** (from the SDK manager; the default 3.22.1 breaks on long paths) |
| Emulator | Android Studio AVD, API 37, Windows Hypervisor Platform turned on |

Steps: `pnpm install` → `pnpm --filter @<app>/mobile prebuild` → `cd apps/mobile/android` →
`gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64`.
Use **assembleRelease** for an APK to share (the JavaScript is bundled inside); a debug APK needs the dev
server running. Limiting ABIs to `arm64-v8a` (phones) and `x86_64` (emulator) roughly halves native build time.

**Signing:** a config plugin (`plugins/withReleaseSigning.js`) reads `credentials/keystore.properties`
(git-ignored). Add the signing key's **SHA-1 to Firebase**, or Google sign-in fails.

### Windows lessons (save hours next time)

1. **Build from a short path** (e.g. `C:\af`): the native C++ build fails past Windows' 260-character limit.
   Also turn on long paths (admin PowerShell):
   `Set-ItemProperty HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem LongPathsEnabled 1 -Type DWord`,
   use **CMake 3.31.6** (`cmake.dir` in `android/local.properties`), and if needed set
   `-DCMAKE_OBJECT_PATH_MAX=128` and a short `buildStagingDirectory` for `externalNativeBuild`.
2. **Emulator needs the hypervisor**: enable the *Windows Hypervisor Platform* feature **and**
   `bcdedit /set hypervisorlaunchtype auto`, then restart. Check with `emulator -accel-check`.
3. **NDK download through sdkmanager can stall**: download the NDK zip directly and unzip it into
   `Sdk/ndk/<version>`.
4. The AVD name includes the API level (`Medium_Phone_API_37.0`); list them with `emulator -list-avds`.
5. The first native build takes 25–45 minutes; later builds reuse the Gradle and CMake caches.

## 8. Accounts and secrets

- **Cloudflare**: `wrangler login`, `wrangler d1 create <db>`, put the database id in `wrangler.jsonc`,
  `wrangler deploy`.
- **Firebase** (Spark plan): enable Google sign-in, add the Android app with its package name and SHA-1s,
  download `google-services.json` into `apps/mobile/` (git-ignored). Copy the **Web client ID** to `.env`.
- **App `.env`** (from `.env.example`, git-ignored): `EXPO_PUBLIC_API_BASE_URL`,
  `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_DEV_AUTH`.
- Never commit: `google-services.json`, `.env`, keystores, `credentials/`, service-account keys.

## 9. Free-tier limits to design around

| Service | Free limit |
|---|---|
| Workers | ~100,000 requests a day, short CPU time per request, 5 cron triggers per account |
| D1 | 5 million rows read and 100,000 rows written a day, 5 GB storage |
| Firebase Auth | Google sign-in on the Spark plan |
| First upgrade | Cloudflare Workers Paid, $5 a month |

Design rules that follow: read only what a screen needs, batch writes, no polling, no crons, lazy
cleanup, and no uploads.

## 10. Starting the next app from this stack

1. Copy the repo skeleton: root config (`package.json`, `pnpm-workspace.yaml`, `turbo.json`,
   `tsconfig.base.json`, `eslint.config.mjs`, `.prettierrc.json`, `.editorconfig`, `.nvmrc`, `.npmrc`,
   `.github/workflows/ci.yml`), `packages/tokens`, `packages/i18n`, `packages/server`, and the app's
   `src/components` + `src/lib` (api, session, haptics).
2. Rename the scope (`@atithi/*` → `@<newapp>/*`), the app name, slug, scheme and Android package.
3. Start `packages/shared` and the D1 migrations fresh for the new domain.
4. Create a new Cloudflare D1 database and Worker name, and a new Firebase project (or a new Android app
   in an existing one) with its own SHA-1s.
5. Keep [UI_PREFERENCES.md](UI_PREFERENCES.md) as the design brief.
