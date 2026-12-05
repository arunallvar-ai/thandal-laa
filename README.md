# Thandal Laa

Bilingual (Tamil / English), mobile-first loan management and collection platform for multiple agencies.
Roles: **Admin**, **Agent**, **Borrower**. Stack: Next.js (App Router, TypeScript), Supabase (Auth, Postgres, Storage), Vercel.

> Status: database layer built and verified on the live Supabase project; Next.js app builds and deploys on Vercel (production build READY); only smoke-tested so far, signed-in flows not yet verified end to end. See [BUILD_STATUS.md](BUILD_STATUS.md) for exact evidence and what is still open.

## How it is built (short)

* All writes go through `SECURITY DEFINER` Postgres functions (RPC) that derive the caller's role from `organization_memberships` via `auth.uid()`. Tables are SELECT-only for signed-in users; `anon` has nothing.
* Tenant isolation is Row Level Security on every table (`organization_id`), plus composite foreign keys so a row can never point at another agency's parent.
* Money is integer paise. Ledger, allocations, audit, penalty adjustments and status history are append-only (trigger-enforced). Reversals are compensating entries.
* Financial rules (interest method, allocation order, advance handling, ...) are **pending by default** per agency. Loans and collections are refused until an Admin approves the rules. Nothing is guessed. See [docs/DECISIONS.md](docs/DECISIONS.md).
* The browser only ever holds the project URL and the publishable key. The service-role key and DB password are not used anywhere.

## Mobile app (primary)

The phone app for agents, admins and borrowers lives in [`mobile/`](mobile/README.md) (Expo / React Native, Android first). It uses the same Supabase project, RPCs, rules and Tamil/English text as the website, and records collections offline. The website stays for admins on a computer.

## Run locally

```bash
npm install
cp .env.example .env.local   # fill NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
npm run dev
npm test                      # unit tests (Node 22+)
npm run typecheck && npm run lint && npm run build
```

Database: apply `supabase/migrations/*.sql` in order (Supabase CLI `supabase db push`, or the SQL editor). Run `supabase/tests/001_core_rules.sql` against a **non-production** project; it rolls back at the end.

## Deploy

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Environment variable **names**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, optional `NEXT_PUBLIC_SITE_URL`.

## Documents

[Product requirements](docs/PRODUCT_REQUIREMENTS.md) · [Architecture](docs/ARCHITECTURE.md) · [Data model](docs/DATA_MODEL.md) · [Security](docs/SECURITY.md) · [API contracts](docs/API_CONTRACTS.md) · [Decisions](docs/DECISIONS.md) · [Deployment](docs/DEPLOYMENT.md) · [Operations](docs/OPERATIONS.md) · [Test report](docs/TEST_REPORT.md) · [Known limitations](docs/KNOWN_LIMITATIONS.md)
