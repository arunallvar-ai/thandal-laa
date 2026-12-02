# API contracts

The write API is Postgres RPC (`supabase.rpc(name, args)`), executed as the signed-in user. Errors are raised as short codes (e.g. `financial_rules_pending`); the app maps each to a translated message (`err.<code>` in `src/lib/i18n`). A test asserts every code raised in `0005_rpc.sql` has a translation.

| RPC | Who | Arguments (p_ prefix) | Returns |
|---|---|---|---|
| create_organization | any signed-in user | name, language | org id |
| update_organization | Admin | org, name, address, phone, email, language, logo_path | - |
| update_org_settings | Admin | org, settings jsonb, reason (required when changing rules status) | - |
| add_member_by_email | Admin | org, email, role | user id |
| set_member_status | Admin | org, user, status | - (keeps >= 1 active Admin) |
| register_borrower | Admin; Agent if allowed | org, full_name, mobile, house, street, village, latitude, longitude, gps_captured_at, photo_path, referred_by_text, referred_by_borrower_id, assigned_agent_id | borrower id |
| update_borrower | Admin | org, borrower, name/address/photo/referred_by/agent/status | - |
| claim_borrower_identity | Borrower | (none; needs OTP-confirmed phone) | identity id |
| respond_to_link | Borrower | link, approve | - |
| create_loan | Admin | org, borrower, loan_number, principal_paise, frequency, installment_count, disbursed_on, first_due_date, interest_rate_percent, fixed_total_paise, assigned_agent_id | loan id |
| set_loan_status | Admin | loan, to, reason, authorize_balance | - |
| record_collection | Admin; assigned Agent | org, loan, amount_paise, method, idempotency_key, reference, notes, collected_at, backdate_reason | `{collection_id, allocated{penalty,interest,principal,advance_credit}, outstanding_paise, loan_closed, replayed}` |
| reverse_collection | Admin | collection, reason | - |
| record_attempt | staff | org, borrower, outcome, loan, promised_date, note | id |
| add_penalty | Admin; Agent if allowed | org, loan, amount_paise, reason, effective_date | id |
| adjust_penalty | Admin | penalty, action (`waive`/`reverse`), reason | - |
| submit_settlement | Agent | org, collection_ids[], amount_paise, method, idempotency_key, reference, remarks, evidence_path | `{settlement_id, expected_amount_paise, discrepancy_paise, replayed}` |
| review_settlement | Admin (not own) | settlement, decision, accepted_amount_paise, reason | - |
| admin_dashboard / agent_dashboard | Admin / Agent | org | jsonb counters |
| borrower_dashboard | Borrower | - | jsonb counters |
| mark_notifications_read, set_language | signed-in | ids / language | - |

Read API (RLS-filtered views and tables): `loan_overview`, `collection_feed`, `penalty_feed`, `settlement_feed`, `member_directory`, plus base tables.

Idempotency: `record_collection` and `submit_settlement` take a client key. Replays return the stored result with `replayed:true`; the same key with a different payload raises `idempotency_key_reuse`.
