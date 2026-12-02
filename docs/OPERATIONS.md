# Operations

* **Backups**: Supabase daily backups depend on the plan; enable Point-in-Time Recovery before real money is handled.
* **Monitoring**: Vercel runtime logs; Supabase logs and advisors (re-run `get_advisors` after every migration).
* **Migrations**: add a new numbered file; never edit an applied one. Test with `supabase/tests/001_core_rules.sql` on a non-production project first.
* **Corrections**: never edit financial rows. Reverse a payment (Admin) and re-enter. Penalties are waived/reversed, not deleted.
* **Support checks**: `audit_logs` records who did what and why; `idempotency_keys` explains replays.
* **Changing financial rules**: affects only new loans/payments; each loan keeps its snapshot. Changing rules status needs a reason (audited).
* **Scheduled jobs (not yet built)**: due/overdue reminders, outbox delivery, idempotency-key cleanup.
* **Rotating keys**: the publishable key can be rotated in Supabase and updated in Vercel; no secret keys are in use.
