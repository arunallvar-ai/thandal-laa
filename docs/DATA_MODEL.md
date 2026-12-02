# Data model

Source of truth: `supabase/migrations/0001..0008`. All tenant-owned tables carry `organization_id` and are protected by RLS; deletion is restricted (no client DELETE; append-only tables are trigger-blocked).

```mermaid
erDiagram
  organizations ||--|| organization_settings : has
  organizations ||--o{ organization_memberships : has
  auth_users ||--o{ organization_memberships : "is member"
  organizations ||--o{ agency_borrowers : owns
  borrower_identities ||--o{ borrower_agency_links : consents
  agency_borrowers ||--o{ borrower_agency_links : "linked by mobile"
  agency_borrowers ||--o{ loans : borrows
  loans ||--o{ loan_installments : schedule
  loans ||--o{ collections : receives
  collections ||--o{ collection_allocations : "allocated to"
  collections ||--o{ ledger_entries : posts
  collections ||--o| collection_reversals : "reversed by"
  loans ||--o{ penalties : charged
  penalties ||--o{ penalty_adjustments : adjusted
  agent_settlements ||--o{ agent_settlement_items : includes
  collections ||--o{ agent_settlement_items : "settled via"
  agency_borrowers ||--o{ collection_attempts : visited
  organizations ||--o{ audit_logs : audited
  borrower_identities ||--o{ notifications : notified
```

| Table | Purpose | Notes |
|---|---|---|
| organizations, organization_settings | agency profile; financial rules (status pending/approved) | rules snapshotted onto each loan |
| profiles, organization_memberships | users and roles (admin/agent) | role read from memberships only |
| agency_borrowers | one row per borrower per agency | unique (org, mobile); GPS pair constraint |
| borrower_identities, borrower_agency_links | verified mobile identity and consent | nothing disclosed until approved |
| loans, loan_installments | loan terms snapshot and schedule | integer paise; unique (org, loan_number) |
| collections, collection_allocations, ledger_entries, collection_reversals | payments and exact allocation | append-only except status; reversal = compensating rows |
| penalties, penalty_adjustments | manual penalties and waivers | never deleted |
| agent_settlements, agent_settlement_items, agent_settlement_events | agent hand-over | unique active item per collection prevents double settlement |
| collection_attempts | visits without payment | not payments |
| notifications, notification_outbox | in-app events; outbox reserved for push/SMS | push not configured |
| audit_logs, idempotency_keys, file_metadata | audit, retry safety, file records | |
| loan_status_history, loan_term_changes | history | append-only |

Views (security_invoker, caller's RLS applies): `loan_overview`, `collection_feed`, `penalty_feed`, `settlement_feed`, `member_directory`.

Storage: private buckets `agency-logos`, `borrower-photos`, `settlement-evidence`.
