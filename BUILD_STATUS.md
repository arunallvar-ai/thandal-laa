# BUILD_STATUS

Last updated: 2026-12-02. Only items with evidence are marked verified.

## Environments

| Item | Value |
|---|---|
| Supabase project | Thandal Laa, ref `clflpcyguowihheorwct`, region ap-south-1 (Mumbai) |
| Vercel project | `thandal-laa` (team Arun Vercel), id `prj_32zWE51NB91T7kRKRCVGRgkIgZQ4`, Vercel Authentication on |
| GitHub | https://github.com/arunallvar-ai/thandal-laa, branch `main` (public repo; contains no secrets). Pushed; Vercel project linked to it. |
| Production deployment | `dpl_eQVk5v2QTpnyrB5QxfpSKPL3HsZV` (commit `15904ae`): **READY**, target production. Aliases: `thandal-laa.vercel.app`, `thandal-laa-arun-vercel1.vercel.app`, `thandal-laa-git-main-arun-vercel1.vercel.app` (Vercel Authentication is on, so the public must log in to Vercel unless this is turned off or a custom domain is added). |
| Earlier failed deployments | 3 ERROR builds, kept for the record: a config-only probe (no `app/`), and two builds of commit `abbc620` that failed at type check (implicit `any` in the Supabase cookie handlers, fixed in `15904ae`). |

## Phase status

| Phase | Status | Evidence |
|---|---|---|
| 0 Discovery | Done | Supabase + Vercel reachable; GitHub not linked |
| 1 Design docs | Done | `docs/*` |
| 3 Schema, RLS, RPC | **Verified** | 8 migrations applied (`list_migrations`); 26+ tables, RLS on all; advisors: only intentional findings |
| SQL test suite | **Verified** | `supabase/tests/001_core_rules.sql`: 138/138 checks passed after 0007; DB confirmed clean afterwards (rolled back). Migration 0008 (views, `profiles.email`) was applied afterwards; every column the app reads was checked against the live DB, the full suite was not re-run after 0008 |
| Next.js app build | **Verified** | Vercel `next build` on `15904ae`: compiled, linted and type-checked with real Next/React types, build succeeded |
| Unit tests | **Verified locally** | `npm test`: 12/12 pass (money maths, i18n parity, key usage, RPC error coverage). Not run on Vercel; GitHub Actions run status not checked |
| Live smoke test | **Verified (limited)** | `/login` returns 200 with form, EN/TA switch, security headers; `/app` without a session lands on `/login`; no runtime errors logged. **Not tested:** sign-up, login, any signed-in page, any RPC from the UI, Tamil rendering in a browser, mobile layout |
| Vercel deploy of the app | **Done** | Git-linked; a push to `main` deploys to production |
| GitHub repo / CI link | **Done** | repo pushed; `.github/workflows/ci.yml` present |

## Platform super admin (migration 0009, decision E-10)

| Item | Status |
|---|---|
| Table + policies on live DB | **Verified**: rolled-back test showed outsider sees 0 agencies, platform admin sees them, direct inserts and self-grant blocked; 24 `platform_read` policies; no test data left behind |
| App (all-agency switcher, read-only banner) | Written; verified only by the Vercel build result below, not in a browser |
| Super admin account | **Not created.** Owner signs up with an e-mail and a strong password of their own, then the role is granted by SQL |

## Demo data (live DB) - delete before real use

| Item | Detail |
|---|---|
| Demo agency | "Demo Agency (sample data)": 3 borrowers, 2 loans, 3 collections, 1 penalty; rules approved with **placeholder DEMO values** (not the owner's decision) |
| Demo logins | `demo.admin@example.com` (Admin), `demo.agent@example.com` (Agent). Password was given to the owner in chat only, never stored in Git |
| Created via | SQL (auth.users + identities) then the real RPCs; **login through the website not yet verified** |
| End-to-end DB test | 22/22 checks passed in a rolled-back transaction (rules gate, schedule maths, idempotency, role limits, settlement lock, reversal, isolation, platform read-only) |
| Remove | `delete from auth.users where email like 'demo.%@example.com'; delete from public.organizations where name like 'Demo Agency%';` (agency tables are append-only, so deleting the agency may need the dashboard/service role; check first) |

## Open items that need the user

0. Sign up the super admin account (own e-mail + strong password) and tell me the e-mail so I can grant the role.
1. Add the Vercel URL(s) to Supabase Auth → URL Configuration (Site URL and redirect URLs), otherwise e-mail confirmation and password-reset links will not return to the app.
2. Decide whether the site should be public: Vercel Authentication is currently on for all deployments except custom domains.
3. Choose an SMS provider for borrower OTP (billing decision).
4. Decide the business rules listed in `docs/DECISIONS.md` (D-01..D-11) and have them reviewed legally (interest, penalties, Aadhaar). Until an Admin approves them, loans and collections are blocked by design.
5. Native Tamil review of `src/lib/i18n/ta.ts`.
6. Review Supabase Auth settings (leaked-password protection, e-mail confirmation).
7. Decide whether the repo stays public.

## Known gaps

See `docs/KNOWN_LIMITATIONS.md`.
