# AtithiFlow

Hospitality CRM for banquets and marriage halls, cafes and hotels: leads, a no-double-booking
calendar, quotes with GST, UPI payment QR, guest lists, kitchen sheets, and kitchen stock planned from
the menu. Android first. Runs entirely on free tiers (Cloudflare Workers + D1, Firebase Auth).

> ### 🟢 This repository includes a demo application
> **AtithiFlow Demo** is a separate Android app for showing what AtithiFlow does. There is no sign-in: tap a job and
> look around. Every person, booking and rupee in it is made up. **It is for demonstration only. Do not run a real
> business on it or type real guest details into it**: everyone using the demo shares the same data, and it is wiped
> and refilled every day it is used.

## The demo application

[![Watch the video: every job in AtithiFlow](docs/video/every-job.jpg)](https://github.com/shiwanshra1/banquet-crm/raw/main/docs/video/every-job.mp4)

**[▶ Download and watch the video](https://github.com/shiwanshra1/banquet-crm/raw/main/docs/video/every-job.mp4)** (1 min 43 s, 9 MB, with sound): all 15 jobs in the demo app, one by one.

### What it is good for

| Who | Why it helps |
| --- | --- |
| **Hotel, banquet and cafe owners** | See a full, busy business instead of empty screens, before deciding anything |
| **Managers** | Open the app as each member of staff and see exactly what that person will see |
| **Airbnb and homestay owners** | See homes, guests, cleaning, caretakers and earnings working together |
| **Sales team** | Show the app in a meeting without making accounts or typing in data first |
| **New staff** | Practise taking orders, check-in and billing, where a mistake costs nothing |
| **Developers and testers** | Try every job on made-up data, away from the real server |

### What is inside

Two made-up businesses, 15 people to try, six months of past bookings and orders, a month of
attendance and three weeks of stock records.

| Business | Jobs you can open |
| --- | --- |
| **Shagun Palace**, Lucknow: hotel, banquet halls, restaurant and cafe | Owner, Manager, Sales, Front desk, Captain, Waiter, Kitchen, Store, Housekeeping, Maintenance, HR, Accounts, Staff |
| **Lake Homes**, Udaipur: three Airbnb homes | Airbnb owner, Caretaker |

The buttons really work, because the demo has its own server and database. An order sent by the waiter reaches the
kitchen screen.

### A five-minute tour

1. **Owner:** see the money, rooms, events and staff in one place.
2. **Waiter:** open a table, add dishes and send them to the kitchen.
3. **Kitchen:** see that same order arrive.
4. **Captain:** open the table's bill.
5. **Front desk:** see who arrives and leaves today.
6. **Airbnb owner:** see the homes, the guests and what each home earns.

Change job any time with **Switch job** in the menu. **Start the demo again** puts all the made-up data back.

### Demo app and real app

| | AtithiFlow Demo | AtithiFlow |
| --- | --- | --- |
| Made for | Showing, learning, trying | Running a real business |
| Sign-in | None, tap a job | Google sign-in |
| Data | Made up, shared, refilled daily | Your own, kept |
| Server and database | Its own | Its own |
| Icon | Green | The normal one |

Both can be on the same phone. The demo never touches the real app or its data.

### Set up your own demo

You need the tools in [step 0](#0-tools-once) and a free Cloudflare account.

1. In `apps/api`, run `wrangler d1 create atithiflow-demo` and put the id it prints into `wrangler.demo.jsonc`
   in place of `DEMO_DATABASE_ID`.
2. Create the tables, then put the demo server online:
   ```powershell
   wrangler d1 migrations apply atithiflow-demo --remote -c wrangler.demo.jsonc
   wrangler deploy -c wrangler.demo.jsonc
   ```
3. Build the app from the main folder (in Git Bash), with the address from step 2. The script also expects
   `google-services.json` and `.env` in `apps/mobile` ([steps 2 and 3](#2-google-sign-in-with-firebase-free-spark-plan)):
   ```bash
   DEMO_API=https://your-demo-server bash scripts/build-apk.sh "$PWD" demo
   ```

The demo server lets anyone in without a password, so never connect it to a database that holds real data.

---

## The full application

```
apps/api       Cloudflare Worker (Hono) + D1 database      → the server
apps/mobile    Expo / React Native Android app             → the APK
packages/      shared logic (money, GST, slots, stock), design tokens, Hindi/English text
docs/          PRD, TRD, build plan, decisions
```

Phase 1 (this code): sign-in, consent, property setup, team invites, leads (+ paste a WhatsApp enquiry),
calendar, bookings with hold/confirm, payments + UPI QR, guest list + door check-in, kitchen sheet,
stock (in / issue / wastage / count), reorder list for upcoming events, menus with per-plate recipes,
fast/slow items, expiring stock, purchase orders, used-vs-planned per event.
Phase 2 (this code too): staff and attendance (rotating code at the entrance), shifts, tasks, payroll CSV;
cafe tables, orders, kitchen screen, bills with UPI QR; hotel room grid and reservations; owner reports;
plates-to-cook and price suggestions; guest history by mobile number.
Phase 3 (this code too): setup wizard (outlets, room types, floors), role logins with owner approval and PINs,
approvals inbox, enquiry log + stats, stock per outlet, guest bill with GST invoice, housekeeping, repairs,
night audit, command centre with charts, forecast & rates, GST and budget reports, Excel in/out,
registers (handover, petty cash, gate, leave), feedback & menu QR, and a read-only Claude/ChatGPT connector.
Also: staff QR cards for attendance, CSV file import, printed bills. Handled edge cases: `docs/EDGE_CASES.md`.
Airbnb and homestays: homes with free nights, guests, caretakers who see only their homes, a cleaning checklist after each
guest, calendar links with Airbnb and Booking.com, and what each home earns after costs.
Super admin: a private dashboard for whoever runs AtithiFlow (see step 1).
Later: push notifications, web console, iOS — see `docs/BUILD_PLAN.md`.

---

## Build the APK on another laptop

### 0. Tools (once)

| Tool | Version | Get it |
| --- | --- | --- |
| Node.js | 22 | nodejs.org |
| pnpm | 10 | `npm install -g pnpm@10` |
| JDK | 17 | Microsoft OpenJDK 17 or Android Studio's bundled JDK |
| Android Studio | latest | Open it once → SDK Manager → install **Android SDK Platform 36** and **Build-Tools 36** |
| Wrangler / Firebase CLI | latest | `npm install -g wrangler firebase-tools` |

Set `ANDROID_HOME` to the SDK folder (Android Studio shows it under SDK Manager) and `JAVA_HOME` to JDK 17.

```powershell
pnpm install
pnpm test
```

### 1. Server on Cloudflare (free)

```powershell
cd apps/api
wrangler login
wrangler d1 create atithiflow
```

Copy the `database_id` it prints into `apps/api/wrangler.jsonc` (replace `REPLACE_WITH_D1_ID`), and put your
Firebase project id (step 2) in place of `REPLACE_WITH_FIREBASE_PROJECT_ID`. Then:

```powershell
wrangler d1 migrations apply atithiflow --remote
wrangler deploy
```

It prints your API address, like `https://atithiflow-api.<you>.workers.dev`. Open `<address>/v1/health` to check.

**Super admin (optional):** the people who run AtithiFlow get a private dashboard. Name them in a secret, with commas
between emails, so the addresses never appear in the code:

```powershell
wrangler secret put ADMIN_EMAILS
```

They sign in with Google and choose **Super admin** on the Welcome page. Everyone else gets "not found".

**Updating a server that is already running:** apply the migrations first, check that it says they were applied, and
only then run `wrangler deploy`. New code can need a table that the old database does not have yet.

**Trying it before Firebase is ready:** set `"AUTH_DEV_BYPASS": "1"` in `wrangler.jsonc` and deploy. The app's
"Try the demo" button then works without Google. Anyone with the address could sign in as anyone in this
mode, so set it back to `"0"` and deploy again before real client data goes in.

### 2. Google sign-in with Firebase (free Spark plan)

1. console.firebase.google.com → Add project (Analytics not needed).
2. Authentication → Get started → Sign-in method → **Google** → Enable. Open "Web SDK configuration" and copy the **Web client ID**.
3. Project settings → Add app → **Android**, package name `in.atithiflow.app`.
4. Add the **SHA-1** of the key that signs the APK. For the default debug key:
   ```powershell
   keytool -list -v -alias androiddebugkey -keystore "$env:USERPROFILE\.android\debug.keystore" -storepass android
   ```
   (The file appears after your first Android build; build once, then add the SHA-1 and rebuild.)
5. Download `google-services.json` and put it in `apps/mobile/`. It is git-ignored.

### 3. The app

```powershell
cd apps/mobile
copy .env.example .env
```

Fill `.env`: `EXPO_PUBLIC_API_BASE_URL` = your Worker address, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` = the Web client ID.
Set `EXPO_PUBLIC_DEV_AUTH=0` once Google sign-in works.

```powershell
pnpm prebuild
cd android
.\gradlew.bat assembleRelease
```

The APK is `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`. Copy it to a phone and install
(allow "install unknown apps"). Re-run `pnpm prebuild` whenever `app.config.ts`, `.env` or `google-services.json` changes.

**Your own signing key (do this before sharing the APK widely):** Android only updates an app signed with the
same key. Create one and keep it safe outside git:

```powershell
mkdir credentials
keytool -genkeypair -v -keystore credentials/atithiflow.keystore -alias atithiflow -keyalg RSA -keysize 2048 -validity 10000
```

Then create `apps/mobile/credentials/keystore.properties`:

```
storeFile=atithiflow.keystore
storePassword=...
keyAlias=atithiflow
keyPassword=...
```

`pnpm prebuild` picks it up automatically (plugins/withReleaseSigning.js). Add this key's SHA-1 to Firebase too.

### Developing with live reload (optional)

```powershell
pnpm dev:api        # Worker on http://localhost:8787 (copy apps/api/.dev.vars.example to .dev.vars first)
pnpm --filter @atithi/api exec wrangler d1 migrations apply atithiflow --local
cd apps/mobile; pnpm android   # debug build on a phone/emulator, then `pnpm dev` for Metro
```

On the emulator the app reaches your laptop at `http://10.0.2.2:8787`.

---

## Free-tier budget

Workers: 100,000 requests/day. D1: 5 million rows read and 100,000 written per day, 5 GB. Firebase Auth: free
for Google sign-in. A busy hall uses a few thousand requests a day. Nothing here needs a card on file.
Play Store listing is optional ($25 once); the APK can be shared directly.
