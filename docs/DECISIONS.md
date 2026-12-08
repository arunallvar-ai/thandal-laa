# Decisions

## Unresolved business decisions (NOT guessed; built as configuration, status `pending`)

| ID | Decision | How the system handles it today |
|---|---|---|
| D-01 | Interest method and rate basis | Per-agency setting. Supported: flat, monthly_flat, reducing_balance, fixed_total. Loans are blocked until the Admin approves rules. Each loan snapshots the method/basis it was created with |
| D-02 | Meaning of a "period" (day-count) | **Assumption:** 30-day month (daily = 1/30, weekly = 7/30 month). Flagged; needs confirmation |
| D-03 | Holiday / weekend / month-end rules | Only `none` (no adjustment) is implemented |
| D-04 | Allocation order | Per-agency, any order of penalty/interest/principal; snapshotted per loan; interest and principal are applied to the oldest instalment first |
| D-05 | Advance payments | Per-agency: `credit_balance` (kept on the loan) or `reject` |
| D-06 | Unpaid vs overdue | Overdue = an instalment unpaid more than `overdue_grace_days` after its due date (configurable, default 0) |
| D-07 | Agent authority | Agents: collect on assigned loans, record visits, settle. Registering borrowers and adding penalties are Admin-toggled. Agents cannot backdate, reverse, waive, create loans, change status |
| D-08 | Aadhaar retention | **Not implemented** (legal review required first) |
| D-09 | In-app borrower payment | Not in release 1. Borrower portal is read-only (no payments, no receipts) |
| D-10 | Full offline collections | Not in release 1 (online-first; idempotency keys make retry safe). Documented as deferred |
| D-11 | Branches | Not modelled. One agency = one tenant |

## Engineering decisions

* **E-01 Writes via RPC only.** Clients have SELECT only. Role is read from `organization_memberships`, never from client claims.
* **E-02 Self-serve agency creation** is open to any signed-in user (needed for onboarding). Revisit if you want invite-only.
* **E-03 Agents are added by e-mail** after they sign up themselves, so no service-role key is required.
* **E-04 Ledger is single-entry, append-only** (not full double-entry). Reversals are compensating rows.
* **E-05 `reducing_balance` with `per_term` rate basis is rejected** (ambiguous).
* **E-06 Borrower identity = a verified mobile number** (OTP-confirmed in Supabase Auth). An agency sees nothing of a borrower's other agencies; a borrower sees an agency's loans only after approving the link.
* **E-07 Which payment methods need agent hand-over** is not defined; all collections by an agent can be settled.
* **E-08 Backdating**: Admin only, reason required, never future-dated. Zero-value visits are `collection_attempts`, not payments.
* **E-09 Time zone**: business dates are Asia/Kolkata.

## E-10 Platform super admin (read-only)

- Requested by the owner: one super admin who can access every agency.
- Implemented as table `platform_admins` + additive SELECT policies (`platform_read`) on all tenant tables (migration 0009). Not covered: `borrower_identities` and `notifications` (personal cross-agency borrower data) and private storage objects (files are shown via the agency's own signed URLs only).
- **Read-only.** Every write goes through RPCs that need an active agency membership, so the platform admin cannot record collections, edit loans or approve rules in any agency. If cross-agency writes are wanted, that is a separate decision (it affects audit and tenant isolation).
- Reads by the platform admin are not written to `audit_logs` (Postgres cannot log SELECTs through RLS). Open item if access logging is required.
- No API can grant the role. Grant with SQL only: `insert into public.platform_admins (user_id, note) select id, 'super admin' from auth.users where email = '<email>';`
- The account is a normal Supabase Auth user (e-mail + a strong password chosen by the owner). Weak shared passwords are not acceptable for this role.

## Loan types and loan numbers (migration 0010)

| ID | Decision |
|---|---|
| D-11 | Each loan has a type chosen by the Admin: **standard** (agency's approved method), **upfront_interest** (interest = principal x rate% kept when the loan is given; borrower receives principal - interest; instalments repay principal only) and **interest_only** (monthly only; each month principal x rate% interest; full principal with the last instalment; payments always go penalty -> interest -> principal). Early principal repayment of an interest-only loan (foreclosure without the remaining months' interest) is **not built yet**. |
| D-12 | Loan numbers are optional. Empty -> the database assigns `<prefix>-0001`, `<prefix>-0002` ... per agency. Prefix = `organization_settings.loan_number_prefix` if set, else the initials of the agency name (max 3 Latin letters), else `L`. |
| D-13 | **Full delete** (owner's decision, migration 0013): deleting a borrower or loan reverses every payment on it (compensating entries, audit kept) and hides it, so it leaves every total and the agent hand-over. Refused only while a payment is inside a settlement. Settlements can be deleted while pending; team members can be removed when they hold no un-handed-over cash. |

## D-14 Per-loan interest rules (0014)
The agency's financial rules are the default for every new loan. When creating a loan the Admin may choose a different
interest method, rate basis (Standard loans) and payment order (Standard and Interest-at-start loans) for that loan only.
Monthly-interest loans always use penalty → interest → principal. The database validates every choice; the choice is
stored on the loan and in the audit log, and existing loans never change.

## D-15 Payments clear instalments oldest first (2026-12-07)
A payment is applied instalment by instalment (lowest seq first). The loan's allocation order
(penalty / interest / principal) applies inside each instalment; "penalty" pays all open penalties
once at that point. Previously "interest first" paid the interest of every future instalment before
any principal, so a full instalment payment left instalment 1 unpaid. Migration 0016; only new
payments are affected; old allocations are never rewritten (reverse and re-record to fix one).

## D-16 — Unlimited borrower photos (2026-12-08)
- Besides the face photo and one ID proof, a borrower can have any number of extra photos (`borrower_documents`, migration 0017): Aadhaar, licence, voter ID, PAN, ration card, house, agreement, guarantor, other, with an optional short note.
- Gallery allows multi-select with no count limit; each photo may be up to 50 MB and HEIC/HEIF is accepted (migration 0018).
- Staff add through `add_borrower_document` (agents only for borrowers they can read; path must be in the agency folder). Only admins remove, as a soft delete with an audit entry. No direct table writes.
- Aadhaar rule unchanged: store the image only, never the number; prefer masked Aadhaar.
