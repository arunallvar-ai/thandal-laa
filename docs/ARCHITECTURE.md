# Architecture

```
Browser (Next.js pages, Tamil/English)
   │  cookies (Supabase session)         publishable key only
   ▼
Next.js on Vercel ── Server Components / Server Actions ──► Supabase (Auth, Postgres RLS + RPC, Storage)
   │ middleware: session refresh, redirect anonymous users
```

* **Routing**: `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/auth/callback`, `/onboarding`; agency area `/app/*` (role-aware: Admin sees all, Agent sees assigned work); borrower area `/me/*`.
* **Data access**: Server Components read RLS-protected tables/views with the user's session; mutations are Server Actions that validate input, call one RPC and return a translated result. Business rules live in the database, not the UI.
* **Money flow**: amount typed as rupees → parsed to integer paise (no floats) → `record_collection` (idempotent, locked, atomic) → allocations + ledger + notification + audit.
* **i18n**: dictionaries `en.ts`/`ta.ts` (typed for parity, tested); language cookie + `profiles.language`; Noto Sans Tamil loaded with Latin font.
* **UI**: mobile-first CSS, large tap targets, lists/cards only (no charts, no receipts, per spec).
* **Online-first**: collection entry keeps one idempotency key per entry so retries are safe; full offline queue is deferred (D-10).
