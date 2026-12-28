# Continue on another laptop

Everything is in this repository except two small settings files, which are kept out because the repository is public:

- `apps/mobile/google-services.json` (Firebase)
- `apps/mobile/.env` (server address and Google web client ID; names are in `.env.example`)

Copy both from the old laptop privately (USB or your own Drive), into the same folder. Without the old laptop:
download `google-services.json` again from the Firebase console, and fill `.env` from `.env.example`.

## Sign in on the new laptop (the owner does this)
- GitHub, with write access to this repository
- Cloudflare: `npx wrangler login`, with the account that owns the `atithiflow-api` Worker. Needed only to change the server.

## Tools
Node 22, pnpm 10, JDK 17, Android Studio (SDK 36, CMake 3.31.6, an emulator), Git for Windows. See `README.md`.

## Work
1. `git pull`, then `pnpm install`
2. Checks: `pnpm test`, `npx eslint .`, and `npx tsc --noEmit` in `apps/mobile` and `apps/api`
3. Server, always in this order, and check that the first step says it was applied:
   `cd apps/api`, `npx wrangler d1 migrations apply DB --remote`, `npx wrangler deploy`
4. APK, in Git Bash: `bash scripts/build-apk.sh "$(pwd)"`. It builds what is on GitHub, so push first.
   Result: `C:\af\apps\mobile\android\app\build\outputs\apk\release\app-release.apk`

If the Windows user name has a space, the script makes a folder link `C:\sdk` to the Android SDK. Keep it. Set `JAVA_HOME`
to JDK 17 first. With 16 GB of memory and other apps closed, a first build took 17 minutes.

The APK is signed with the standard Android debug key, which is the same on every laptop, so Google sign-in keeps
working and the new APK installs over the old one. Make a private key before publishing on the Play Store.

## Server settings that are not in the code
`ADMIN_EMAILS` (a Cloudflare secret) says who can open the super admin dashboard. Change it with
`npx wrangler secret put ADMIN_EMAILS` in `apps/api`. It survives a deploy, and empty means nobody.

## Fixed in the code, not on phones or the server yet
- Next APK: pop-up cards no longer wobble; payment and stock buttons keep their words on one line; lead stages and lost reasons have their own
  pictures; amounts just under a lakh or a crore show as 1L and 1Cr.
- Next server deploy (no migration needed): an emoji in a long property name no longer stops the payment QR.

## Rules that must stay
Free tiers only. No photo uploads, no in-app chatbot, no GPS tracking of staff. Never commit the two files above, keys
or passwords. The AI connector is owner-only and read-only. Design: `docs/UI_PREFERENCES.md`. Warn, never block.

## Read first
`README.md`, `docs/BUILD_PLAN.md`, `docs/EDGE_CASES.md`, `docs/TECH_STACK.md`.
Work on one laptop at a time, and pull before starting.
