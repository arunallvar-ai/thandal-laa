# BUILD_STATUS

Last updated: 2026-12-02. Only items with evidence are marked verified.

## Environments

| Item | Value |
|---|---|
| Supabase project | Thandal Laa, ref `clflpcyguowihheorwct`, region ap-south-1 (Mumbai) |
| Vercel project | `thandal-laa` (team Arun Vercel), id `prj_32zWE51NB91T7kRKRCVGRgkIgZQ4`, Vercel Authentication on |
| GitHub | **Not connected** (no account linked to the session). Repo `thandal-laa` not created. |
| Production deployment | **None.** One deployment exists: a config-only probe that failed as expected (no `app/` directory). It proves Vercel installs dependencies (324 packages) and detects Next.js 15.5.29. |

## Phase status

| Phase | Status | Evidence |
|---|---|---|
| 0 Discovery | Done | Supabase + Vercel reachable; GitHub not linked |
| 1 Design docs | Done | `docs/*` |
| 3 Schema, RLS, RPC | **Verified** | 8 migrations applied (`list_migrations`); 26+ tables, RLS on all; advisors: only intentional findings |
| SQL test suite | **Verified** | `supabase/tests/001_core_rules.sql`: 138/138 checks passed after 0007; DB confirmed clean afterwards (rolled back). Migration 0008 (views, `profiles.email`) was applied afterwards; every column the app reads was checked against the live DB, the full suite was not re-run after 0008 |
| Next.js app | **Written, not built** | `npm test`: 12/12 pass (money maths, i18n parity, key usage, RPC error coverage). Type check against stand-in declarations: no errors except stub artefacts. Real `next build`, `tsc`, `eslint` have **not** run |
| Vercel deploy of the app | **Blocked** | needs GitHub link (inline upload of ~205 KB source is not practical) |
| GitHub repo / CI link | **Blocked** | user must connect GitHub |

## Open items that need the user

1. Connect GitHub in claude.ai connectors (then: create repo, push, link to Vercel, confirm a push deploys).
2. Allow package installs in network settings (to run lint/typecheck/build locally).
3. Choose an SMS provider for borrower OTP (billing decision).
4. Decide the business rules listed in `docs/DECISIONS.md` (D-01..D-11) and have them reviewed legally (interest, penalties, Aadhaar).

## Known gaps

See `docs/KNOWN_LIMITATIONS.md`.
