# Test report

| Suite | Command | Result | Notes |
|---|---|---|---|
| Database rules | run `supabase/tests/001_core_rules.sql` (rolled back) | **138/138 passed** (run before migration 0008) | Covers agency isolation, role limits, idempotent replay and key reuse, atomic rollback, allocation, reversal, backdating, penalty lifecycle, settlement no-double-count and self-review block, closed-loan history, private buckets, borrower consent, invariants (ledger = payments, installments = allocations, no negative balances) |
| Unit tests | `npm test` | **12/12 passed** | Money parse/format (float traps), date formatting, Tamil/English key parity and placeholders, every `t()` key used in source exists, every RPC error code has a translation |
| Column check | SQL `select ... limit 0` for each query the app issues | passed | Validates view/table columns after migration 0008 |
| Type check | stand-in declarations for Next/React/Supabase | no errors except stub artefacts | Not a substitute for `tsc` with real types |
| `next build` (compile + eslint + tsc on real types) | Vercel | **PASS** on `15904ae` | first build of `abbc620` failed on an implicit-any type error (cookie handlers); fixed and rebuilt |
| Browser / E2E | - | **NOT RUN** | no app build available |

## Defects found by testing
1. `respond_to_link` text→enum cast error (fixed, migration 0006).
2. `borrower_dashboard()` leaked cross-agency totals because it ran as definer over a security-invoker view (fixed, 0007, regression test added).

## Not covered
Concurrent same-key requests (only sequential replays tested), load, offline behaviour, SMS OTP, Tamil rendering on real devices.
