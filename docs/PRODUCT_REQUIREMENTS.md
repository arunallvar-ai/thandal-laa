# Product requirements (summary of the master prompt, with implementation status)

| Area | Requirement | Status |
|---|---|---|
| Roles | Admin, Agent, Borrower | Built (DB verified; UI written, not built) |
| Tenancy | Strict agency isolation | Built, DB-tested (isolation + leak regression) |
| Borrowers | Register with mobile, address, GPS (optional fallback), photo, referred-by | Built (UI untested in browser) |
| Loans | Create with schedule; status changes with reason | Built |
| Collections | Fast entry, idempotent, atomic, allocation, reversal, backdating (Admin) | Built, DB-tested; UI untested |
| Visits without payment | Recorded separately | Built |
| Penalties | Manual add, waive, reverse; never deleted | Built |
| Settlements | Agent hand-over, Admin review, no double settlement | Built, DB-tested |
| Borrower portal | Consent link, loans, payment history, notifications | Built; needs SMS provider for OTP |
| Language | Tamil/English everywhere | Built; Tamil needs native review |
| Dashboards | Cards/lists only, no charts | Built |
| Out of scope (release 1) | Charts, receipts/printing, in-app payment, Aadhaar, branches, full offline | Deliberately absent |
| Business rules | Interest, period, holidays, allocation, advance, overdue, agent authority | Configurable, `pending` until approved; see DECISIONS.md |
