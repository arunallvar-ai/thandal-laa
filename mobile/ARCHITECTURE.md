# Mobile app map (read this first)

Expo SDK 58 + Expo Router + TypeScript. Talks straight to Supabase (same project, RLS and RPCs as the website).
All money rules live in the database; the app never computes balances itself.

```
src/
  app/                 Routes only. Each file is one line: `export { default } from "@/features/..."`.
    _layout.tsx        Providers (theme, i18n, session) + root stack
    index.tsx          Gate: login | agency | borrower portal | onboarding
    agency/            Staff area. Everything is inside (tabs)/ so the floating tab bar is always visible:
                       visible tabs index=Collect, dashboard, loans (admin), borrowers, more; the rest are hidden
                       tabs (hiddenTab in components/TabBar.tsx — NOT href:null, which redirects in this version)
                       wrapped in freshOnFocus so they start fresh each time, with a back button.
    me/                Borrower portal tabs
  features/            One folder per feature: screens + their own helpers
    auth/              Login (test-mode buttons), signup, forgot, onboarding, verify mobile
    account/           Language, theme, switch agency, logout
    collect/           Collect tab, collect screen (paid / not paid), offline queue (offline.ts),
                       collect queries + due list cache (queries.ts), TargetRow, NetBanner
    dashboard/         Dashboard tab
    loans/             Loans list (Due/Open/Closed/All), loan detail (+ delete), new loan (types + summary)
    borrowers/         Borrowers list, borrower detail (loan summary + delete), register (camera + GPS)
    money/             Collections, penalties, settlements (+ delete)
    team/              More tab, agents (+ remove), settings, AgentPicker
    portal/            Borrower portal screens
  components/          Shared UI kit: ui.tsx (Screen, Card, Button, Field, Chips, Row, List, KV, Badge,
                       Msg, Skeleton, Segmented), Action.tsx (folded ActionCard, Toggle), PhotoField, BrandMark,
                       SearchBox, AgencyHeader
  lib/                 supabase client, session, i18n, theme, useData, format, upload, testMode
../src/lib/            Shared with the website: money, dates, errors, loanPreview, i18n/{en,ta}.ts
```

Conventions
- Text: every label is a key in `../src/lib/i18n/{en,ta}.ts` (both languages; `npm test` at the repo root checks).
- Data: `useData(load, deps)` in a screen; writes go through `supabase.rpc(...)`; errors via `tErr(errorCode(e))`.
- Admin-only actions: show only when `isAdmin && !readOnly`; the database enforces it again.
- Money: whole rupees only (formatPaise shows no decimals; DB schedules whole rupees since 0012).
- Test mode: `app.json → expo.extra.testMode` (turn off before release).
- Checks: `npx tsc --noEmit` here; `npm test` and `npm run typecheck` at the repo root.
