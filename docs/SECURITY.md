# Security

## Model

* **Authentication**: Supabase Auth (e-mail + password for agency staff; mobile OTP for borrowers). Server code uses `auth.getUser()` (validated), never `getSession()`, for decisions. Middleware refreshes sessions and redirects anonymous users.
* **Authorisation**: Row Level Security on every `public` table. Helper functions live in the non-exposed `private` schema. Authenticated users have SELECT only; INSERT/UPDATE/DELETE are revoked. `anon` has no table privileges. `idempotency_keys` and `notification_outbox` have RLS on and no policy (no direct access).
* **Writes**: `SECURITY DEFINER` RPCs with fixed `search_path`. Each checks the caller's role in the target organisation. `borrower_dashboard()` is `SECURITY INVOKER` (a definer version leaked cross-agency totals; caught by the test suite, fixed in migration 0007).
* **Tenant integrity**: `organization_id` on tenant rows and composite FKs `(organization_id, id)`.
* **Tamper resistance**: append-only tables (audit, ledger, allocations, penalty adjustments, status history, term changes, settlement events) blocked by trigger. Reversal = compensating entries.
* **Money safety**: integer paise; idempotency keys with request hashing (same key + different payload is rejected); row locks on loans during posting; whole operation atomic.
* **Storage**: all buckets private (`agency-logos`, `borrower-photos`, `settlement-evidence`); path `{org_id}/...` enforced by policy; evidence additionally scoped `{org_id}/{agent_uid}/...`. Files are shown via 10-minute signed URLs.
* **Secrets**: only the project URL and publishable key reach the browser. No service-role key or DB password is used by the app or stored in Git (`.gitignore` blocks `.env*`).
* **Headers**: nosniff, frame deny, HSTS, restricted Permissions-Policy. A strict CSP is not set yet (see limitations).
* **Redirects**: auth callback only follows same-site relative paths.
* **Errors**: users see translated messages; raw database errors are not shown. Unknown errors are logged without payloads.
* **Audit**: every financial/administrative RPC writes `audit_logs` (actor, role, action, entity, reason, details).

## Advisor findings (Supabase)

* WARN: 22 `SECURITY DEFINER` functions executable by `authenticated` - intentional (they are the write API and check roles internally).
* INFO: 2 tables with RLS and no policy - intentional (`idempotency_keys`, `notification_outbox`).

## Not done / needs a decision

Aadhaar handling (legal review), CAPTCHA/rate limiting on signup, leaked-password protection toggle (Supabase Auth setting), MFA for Admins, CSP, penetration test.
