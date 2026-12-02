# Thandal Laa — mobile app (Android first)

The phone app for agents, admins and borrowers. Built with **Expo (React Native)** and **Expo Router**. It talks
directly to the same Supabase project as the website, with the same publishable key, Row Level Security and
`SECURITY DEFINER` RPCs — no business rule is duplicated in the app.

## What it does

| Who | Screens |
|---|---|
| Agent | Home (today's numbers, progress, search-to-collect, due list) · Collect (paid / not paid, call, directions) · Due list · Borrowers (register with camera + GPS) · Settlements (hand over cash with receipt photo) · Waiting payments |
| Admin | Everything above for all agents, plus loans, new loan, reverse payments, penalties, loan status, settlement review, team members, agency settings and financial rules |
| Borrower | Verify mobile (SMS code) · My loans and payment history · Approve / decline agencies · Notifications |

Shared with the website (imported from `../src/lib`): Tamil/English dictionaries, integer-paise money formatting,
IST dates and error codes. Every word in the app comes from `src/lib/i18n/{en,ta}.ts`.

## Offline collections

Each payment gets an idempotency key and a collected-at time when the agent taps **Record payment**. With no signal
the payment waits on the phone (`src/lib/offline.ts`) and is sent automatically when the connection returns, the app
comes back to the foreground, or every minute. Retries always send the same key and time, so the database stores it
once. Today's due list and dashboard numbers are cached so the agent can keep working without signal.

Limits: the database lets only an Admin record a payment dated before today, so a payment saved offline must be sent
the same day (India time). If it is not, it shows under **More → Waiting payments** with the reason.

## Test it on a phone (no install)

Open **https://thandal-laa-mobile.vercel.app** on the phone (Vercel project `thandal-laa-mobile`, built from `mobile/`).
Test mode is on: the first screen has **Open as Agent** / **Open as Admin**, which sign in with the demo accounts
(Demo Agency sample data). Before release set `expo.extra.testMode` to `false` and remove `testLogins` in `app.json`.

## Run it

```bash
cd mobile
npm install
npx expo start          # scan the QR code with Expo Go, or press "a" for an Android emulator
npm run typecheck
```

`npx expo start --web` runs the same app in a browser (used for quick previews and screenshots).

## Build an Android app (APK) to install on phones

Builds run in the Expo cloud (no Android Studio needed). One-time: create a free account at expo.dev.

```bash
cd mobile
npx eas-cli@latest login
npx eas-cli@latest build:configure       # links the project to your Expo account (first time only)
npx eas-cli@latest build -p android --profile preview
```

The `preview` profile produces an **APK** you can share by link and install directly. `production` produces an
**AAB** for the Google Play Store (`npx eas-cli@latest submit -p android`).

## Configuration

`app.json → expo.extra` holds the Supabase URL and the **publishable** key (the same values the website ships to every
browser). They can be overridden with `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
Never put the service-role key or database password in the app.

Password reset links open the website (`thandal-laa.vercel.app/reset-password`); the new password then works in the app.
Borrower SMS codes need a Phone provider configured in Supabase Auth (same as the website).
