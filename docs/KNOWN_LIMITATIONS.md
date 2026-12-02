# Known limitations

1. Next.js build passes on Vercel (one type error fixed after the first build). Local `tsc`/`eslint` were never run outside Vercel.
2. **No browser/E2E testing yet.** The deployed app was only smoke-tested (login page, auth redirect); signed-in flows are unverified end to end.
3. Borrower OTP needs an SMS provider; until configured, borrower portal sign-in cannot verify a mobile.
4. Financial rules are blocked until an Admin approves them; the 30-day-month day-count (D-02) is an assumption; holiday handling is not implemented (D-03).
5. No full offline mode; retry safety only (D-10). No push notifications; no scheduled reminders/overdue jobs.
6. Loan term-change RPC not built (table exists). No Aadhaar handling (legal review).
7. Ledger is single-entry append-only, not double-entry.
8. No CSP header, rate limiting, CAPTCHA or Admin MFA yet.
9. Tamil translations are drafted and unreviewed by a native speaker.
10. Backdate input is interpreted as India time; browser time-zone differences are not handled.
11. Self-serve agency creation is open to any signed-in user; the platform super admin (E-10) is read-only and cannot yet create, suspend or edit agencies.
12. Repo copy of `0005_rpc.sql` may differ in comments/ordering from the SQL applied live; dump the live schema (`supabase db dump`) before treating the file as an exact record.
13. No edit screen for loan terms, no CSV export, no search beyond name/mobile/loan number, lists capped to 25 per page.
