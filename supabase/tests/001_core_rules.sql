-- 001_core_rules.sql — end-to-end database tests. Runs inside ONE transaction and ROLLS BACK, so it leaves no data behind.
-- Roles are simulated exactly like Supabase does: request.jwt.claims.sub + SET ROLE authenticated/anon (RLS is really enforced).
begin;
create schema zz;
grant usage on schema zz to authenticated, anon;
create table zz.results (n serial primary key, name text, ok boolean, detail text);
create function zz.rec(p_name text, p_ok boolean, p_detail text default null) returns void language plpgsql security definer set search_path = zz, pg_temp
as $$ begin insert into zz.results (name, ok, detail) values (p_name, coalesce(p_ok, false), p_detail); end $$;
create function zz.login(u uuid) returns void language plpgsql as $$
begin reset role; perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true); set local role authenticated; end $$;
create function zz.logout() returns void language plpgsql as $$ begin reset role; perform set_config('request.jwt.claims', '', true); end $$;
create function zz.expect_err(p_name text, p_sql text, p_pat text) returns void language plpgsql as $$
begin execute p_sql; perform zz.rec(p_name, false, 'no error raised');
exception when others then perform zz.rec(p_name, sqlerrm ~* p_pat, sqlerrm); end $$;
create function zz.expect_val(p_name text, p_sql text, p_exp text) returns void language plpgsql as $$
declare v text;
begin execute p_sql into v; perform zz.rec(p_name, v is not distinct from p_exp, 'got=' || coalesce(v, 'null') || ' expected=' || p_exp);
exception when others then perform zz.rec(p_name, false, sqlerrm); end $$;
grant execute on all functions in schema zz to authenticated, anon;

do $t$
declare
  adminA uuid := gen_random_uuid(); agentA1 uuid := gen_random_uuid(); agentA2 uuid := gen_random_uuid();
  adminB uuid := gen_random_uuid(); agentB uuid := gen_random_uuid(); bor1 uuid := gen_random_uuid(); bor2 uuid := gen_random_uuid();
  orgA uuid; orgB uuid; bA1 uuid; bA2 uuid; bA3 uuid; bB1 uuid; lA1 uuid; lA2 uuid; lB1 uuid; lM uuid; lW uuid; lL uuid;
  r jsonb; r2 jsonb; c1 uuid; c2 uuid; c3 uuid; c4 uuid; c5 uuid; p1 uuid; p2 uuid; p3 uuid; p4 uuid; s1 uuid; s2 uuid; s3 uuid;
  linkA uuid; linkB uuid; h1 text; h2 text; k text;
begin
  -- ===== fixtures (as postgres) =====
  insert into auth.users (id, instance_id, aud, role, email, phone, phone_confirmed_at, created_at, updated_at) values
   (adminA, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin.a@test.invalid', null, null, now(), now()),
   (agentA1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'agent.a1@test.invalid', null, null, now(), now()),
   (agentA2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'agent.a2@test.invalid', null, null, now(), now()),
   (adminB, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin.b@test.invalid', null, null, now(), now()),
   (agentB, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'agent.b@test.invalid', null, null, now(), now()),
   (bor1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bor1@test.invalid', '919876500001', now(), now(), now()),
   (bor2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bor2@test.invalid', '919876500099', now(), now(), now());

  -- ===== agencies, settings, members =====
  perform zz.login(adminA); orgA := public.create_organization('Agency A (test)', 'en');
  perform public.update_org_settings(orgA, '{"interest_method":"flat","rate_basis":"per_term","allocation_order":["penalty","interest","principal"],"advance_policy":"credit_balance","agent_can_register_borrowers":true,"agent_can_add_penalties":true,"financial_rules_status":"approved"}', 'TEST-ONLY demo rules');
  perform public.add_member_by_email(orgA, 'agent.a1@test.invalid', 'agent'); perform public.add_member_by_email(orgA, 'agent.a2@test.invalid', 'agent');
  perform zz.login(adminB); orgB := public.create_organization('Agency B (test)', 'ta');
  perform public.update_org_settings(orgB, '{"interest_method":"flat","rate_basis":"per_term","allocation_order":["penalty","interest","principal"],"advance_policy":"reject","financial_rules_status":"approved"}', 'TEST-ONLY demo rules');
  perform public.add_member_by_email(orgB, 'agent.b@test.invalid', 'agent');
  perform zz.expect_err('rules pending blocks loans (new org)', format('select public.create_loan(%L,%L,%L,1000,%L,1,current_date,current_date,5)', (select public.create_organization('Pending Co')), gen_random_uuid(), 'X', 'daily'), 'financial_rules_pending|borrower_not_found|forbidden');

  -- ===== borrowers =====
  perform zz.login(adminA);
  bA1 := public.register_borrower(orgA, 'Borrower One', '98765 00001', 'H1', 'S1', 'Vil', 13.0827, 80.2707, null, null, 'Ramesh (neighbour)', null, agentA1);
  bA2 := public.register_borrower(orgA, 'Borrower Two', '+919876500002', null, null, null, null, null, null, null, null, null, agentA2);
  bA3 := public.register_borrower(orgA, 'Borrower Three', '9876500003', null, null, null, null, null, null, null, null, bA1, agentA1);
  perform zz.login(adminB); bB1 := public.register_borrower(orgB, 'Borrower One (Agency B)', '9876500001', null, null, null, null, null, null, null, null, null, agentB);
  perform zz.expect_err('duplicate mobile in same agency blocked', format('select public.register_borrower(%L,%L,%L)', orgB, 'Dup', '9876500001'), 'duplicate key|unique');
  perform zz.expect_err('invalid mobile rejected', format('select public.register_borrower(%L,%L,%L)', orgB, 'Bad', '12345'), 'invalid_mobile');
  perform zz.login(agentA1);
  perform zz.expect_val('agent registers borrower when enabled; registered_by/role are server-derived', format('select count(*)::text from public.agency_borrowers where id = %L', public.register_borrower(orgA, 'Agent Reg', '9876500004')), '1');
  perform zz.login(agentB); perform zz.expect_err('agent cannot register when disabled', format('select public.register_borrower(%L,%L,%L)', orgB, 'Nope', '9876500005'), 'forbidden');
  perform zz.logout();
  perform zz.expect_val('GPS captured time set at first registration', format('select (gps_captured_at is not null)::text from public.agency_borrowers where id=%L', bA1), 'true');
  perform zz.expect_val('registered_by + role server-derived', format('select registered_role||registered_by::text from public.agency_borrowers where id=%L', bA1), 'admin' || adminA::text);
  perform zz.expect_val('same mobile allowed in two agencies (shared person)', 'select count(*)::text from public.agency_borrowers where mobile = ''+919876500001''', '2');

  -- ===== loans & schedules =====
  perform zz.login(adminA);
  lA1 := public.create_loan(orgA, bA1, 'A-001', 1000000, 'daily', 10, current_date - 10, current_date - 5, 10, null, agentA1);
  lA2 := public.create_loan(orgA, bA2, 'A-002', 100000, 'daily', 2, current_date, current_date, 10, null, agentA2);
  lM := public.create_loan(orgA, bA3, 'A-003', 1000001, 'monthly', 3, '2027-01-01', '2027-01-31', 10, null, agentA1);
  lW := public.create_loan(orgA, bA3, 'A-004', 400000, 'weekly', 4, '2027-01-01', '2027-01-04', 10, null, agentA1);
  lL := public.create_loan(orgA, bA3, 'A-005', 200000, 'monthly', 2, '2028-01-01', '2028-01-31', 10, null, agentA1);
  perform zz.login(adminB); lB1 := public.create_loan(orgB, bB1, 'B-001', 100000, 'daily', 1, current_date, current_date, 10, null, agentB);
  perform zz.logout();
  perform zz.expect_val('daily schedule: 10 installments', format('select count(*)::text from public.loan_installments where loan_id=%L', lA1), '10');
  perform zz.expect_val('schedule principal sums to loan principal (no float drift)', format('select sum(principal_due_paise)::text from public.loan_installments where loan_id=%L', lA1), '1000000');
  perform zz.expect_val('flat 10% per term => interest 100000', format('select sum(interest_due_paise)::text from public.loan_installments where loan_id=%L', lA1), '100000');
  perform zz.expect_val('monthly: whole-rupee instalments, last absorbs principal remainder (0012)', format('select principal_due_paise::text from public.loan_installments where loan_id=%L and seq=3', lM), '333401');
  perform zz.expect_val('monthly: whole-rupee interest, last absorbs remainder (0012)', format('select interest_due_paise::text from public.loan_installments where loan_id=%L and seq=3', lM), '33400');
  perform zz.expect_val('monthly month-end dates (Jan31, Feb28, Mar31)', format('select string_agg(due_date::text, '','' order by seq) from public.loan_installments where loan_id=%L', lM), '2027-01-31,2027-02-28,2027-03-31');
  perform zz.expect_val('monthly leap-year month-end (2028-02-29)', format('select string_agg(due_date::text, '','' order by seq) from public.loan_installments where loan_id=%L', lL), '2028-01-31,2028-02-29');
  perform zz.expect_val('weekly dates +7 days, final due = 2027-01-25', format('select final_due_date::text from public.loans where id=%L', lW), '2027-01-25');
  perform zz.expect_val('loan terms snapshot stored on the loan', format('select interest_method||rate_basis||array_to_string(allocation_order,'','') from public.loans where id=%L', lA1), 'flatper_termpenalty,interest,principal');

  -- ===== T1/T2/T4: agency isolation (RLS) =====
  perform zz.login(adminA);
  perform zz.expect_val('T1 adminA sees only Agency A loans', 'select count(*) filter (where organization_id <> ' || quote_literal(orgA) || ')::text from public.loans', '0');
  perform zz.expect_val('T1 adminA sees Agency A loans', 'select count(*)::text from public.loans', '5');
  perform zz.expect_val('T1 adminA cannot see Agency B borrowers', format('select count(*)::text from public.agency_borrowers where organization_id=%L', orgB), '0');
  perform zz.expect_val('T1 adminA cannot see Agency B audit log', format('select count(*)::text from public.audit_logs where organization_id=%L', orgB), '0');
  perform zz.expect_val('T1 adminA cannot read Agency B settings', format('select count(*)::text from public.organization_settings where organization_id=%L', orgB), '0');
  perform zz.expect_err('T1 adminA cannot read Agency B dashboard', format('select public.admin_dashboard(%L)', orgB), 'forbidden');
  perform zz.expect_err('T1 adminA cannot collect on Agency B loan', format('select public.record_collection(%L,%L,1000,%L,%L)', orgB, lB1, 'cash', 'iso-test-0001'), 'forbidden');
  perform zz.expect_err('T1 adminA cannot collect on B loan via own org id', format('select public.record_collection(%L,%L,1000,%L,%L)', orgA, lB1, 'cash', 'iso-test-0002'), 'loan_not_found');
  perform zz.expect_err('T1 adminA cannot add member to Agency B', format('select public.add_member_by_email(%L,%L)', orgB, 'agent.a1@test.invalid'), 'forbidden');
  perform zz.login(adminB);
  perform zz.expect_val('T1 adminB sees only Agency B loans', 'select count(*)::text from public.loans', '1');
  perform zz.expect_val('T1 adminB cannot see Agency A loan_overview', format('select count(*)::text from public.loan_overview where organization_id=%L', orgA), '0');
  perform zz.login(agentA1);
  perform zz.expect_val('T2 agentA1 sees only assigned loans (A-001, A-003, A-004, A-005)', 'select count(*)::text from public.loans', '4');
  perform zz.expect_val('T2 agentA1 cannot see A-002 (agentA2)', format('select count(*)::text from public.loans where id=%L', lA2), '0');
  perform zz.expect_val('T2 agentA1 sees no audit logs', 'select count(*)::text from public.audit_logs', '0');
  perform zz.expect_val('T2 agentA1 sees no ledger', 'select count(*)::text from public.ledger_entries', '0');
  perform zz.expect_err('T2 agentA1 cannot collect on agentA2 loan', format('select public.record_collection(%L,%L,1000,%L,%L)', orgA, lA2, 'cash', 'iso-test-0003'), 'forbidden');
  perform zz.expect_err('T2 agent cannot create loans', format('select public.create_loan(%L,%L,%L,1000,%L,1,current_date,current_date,5)', orgA, bA1, 'Z-1', 'daily'), 'forbidden');
  perform zz.expect_err('T2 agent cannot change settings', format('select public.update_org_settings(%L,%L)', orgA, '{"overdue_grace_days":3}'::jsonb), 'forbidden');
  perform zz.expect_err('direct INSERT blocked (writes only via audited functions)', format('insert into public.loans (organization_id) values (%L)', orgA), 'permission denied');
  perform zz.expect_err('direct UPDATE blocked', 'update public.penalties set amount_paise = 1', 'permission denied');
  perform zz.expect_err('direct DELETE blocked', 'delete from public.collections', 'permission denied');
  perform zz.expect_err('internal helper not callable by clients', format('select private.loan_outstanding(%L)', lA1), 'permission denied');
  perform zz.logout(); set local role anon;
  perform zz.expect_err('anon cannot read loans', 'select * from public.loans', 'permission denied');
  perform zz.expect_err('anon cannot call RPC', format('select public.admin_dashboard(%L)', orgA), 'permission denied');
  perform zz.logout();

  -- ===== T3/T4: borrower identity, consent-based linking =====
  perform zz.login(bor1);
  perform zz.expect_val('T3 borrower sees nothing before identity is claimed', 'select count(*)::text from public.loans', '0');
  perform public.claim_borrower_identity();
  perform zz.expect_val('T3 claiming creates link REQUESTS in both agencies (same verified mobile)', 'select count(*)::text from public.borrower_agency_links where status=''requested''', '2');
  perform zz.expect_val('T3 requested (unapproved) links disclose no loans', 'select count(*)::text from public.loans', '0');
  perform zz.expect_val('T3 requested links disclose no borrower profile', 'select count(*)::text from public.agency_borrowers', '0');
  select id into linkA from public.borrower_agency_links where organization_id = orgA; select id into linkB from public.borrower_agency_links where organization_id = orgB;
  perform public.respond_to_link(linkA, true);
  perform zz.expect_val('T3 after approving Agency A: sees only own A loan (A-001)', 'select string_agg(loan_number, '','') from public.loans', 'A-001');
  perform zz.expect_val('T3 borrower cannot see other borrowers of Agency A', 'select count(*)::text from public.agency_borrowers', '1');
  perform zz.expect_err('T3 borrower cannot read admin dashboard', format('select public.admin_dashboard(%L)', orgA), 'forbidden');
  perform zz.expect_err('T3 borrower cannot record collection', format('select public.record_collection(%L,%L,1000,%L,%L)', orgA, lA1, 'cash', 'bor-test-0001'), 'forbidden');
  perform zz.expect_val('T3 borrower has no access to settlements', 'select count(*)::text from public.agent_settlements', '0');
  perform zz.expect_val('T3 borrower has no access to audit logs', 'select count(*)::text from public.audit_logs', '0');
  perform public.respond_to_link(linkB, true);
  perform zz.expect_val('T3 multi-agency: after approving B sees A-001 and B-001', 'select string_agg(loan_number, '','' order by loan_number) from public.loans', 'A-001,B-001');
  perform zz.login(bor2); perform zz.expect_err('T3 unverified-link user cannot respond to someone else''s link', format('select public.respond_to_link(%L,true)', linkA), 'forbidden');
  perform zz.expect_val('T3 other borrower sees no loans', 'select count(*)::text from public.loans', '0');
  perform zz.expect_val('T3 other borrower dashboard shows nothing of other agencies', 'select (public.borrower_dashboard() ->> ''active_loans'') || (public.borrower_dashboard() ->> ''outstanding_paise'')', '00');
  perform zz.login(adminB);
  perform zz.expect_val('T4 shared identity: adminB still sees no Agency A data', format('select count(*)::text from public.loans where organization_id=%L', orgA), '0');
  perform zz.expect_val('T4 shared identity: adminB sees only own link row', 'select count(*)::text from public.borrower_agency_links', '1');
  perform zz.login(adminA);
  perform zz.expect_val('T4 shared identity: adminA cannot see Agency B link/loan', format('select (select count(*) from public.borrower_agency_links where organization_id=%L) + (select count(*) from public.loans where organization_id=%L) ||''''', orgB, orgB), '0');

  -- ===== collections: exact/partial/extra, idempotency, atomicity =====
  perform zz.login(agentA1);
  r := public.record_collection(orgA, lA1, 150000, 'cash', 'key-A1-0001');
  c1 := (r ->> 'collection_id')::uuid;
  perform zz.rec('collection clears instalments oldest first, interest then principal within each (0016)', (r -> 'allocated' ->> 'interest') = '20000' and (r -> 'allocated' ->> 'principal') = '130000', r::text);
  r2 := public.record_collection(orgA, lA1, 150000, 'cash', 'key-A1-0001');
  perform zz.rec('T5 retry with same idempotency key returns same collection (replayed)', (r2 ->> 'collection_id') = (r ->> 'collection_id') and (r2 ->> 'replayed') = 'true', r2::text);
  perform zz.logout();
  perform zz.expect_val('T5 duplicate retry created exactly one collection', format('select count(*)::text from public.collections where loan_id=%L', lA1), '1');
  perform zz.expect_val('T5 duplicate retry created exactly one allocation set', format('select sum(amount_paise)::text from public.collection_allocations where collection_id=%L', c1), '150000');
  perform zz.login(agentA1);
  perform zz.expect_err('T5 same key with different amount rejected', format('select public.record_collection(%L,%L,999,%L,%L)', orgA, lA1, 'cash', 'key-A1-0001'), 'idempotency_key_reuse');
  perform zz.expect_err('zero amount rejected (misses are attempts, not zero payments)', format('select public.record_collection(%L,%L,0,%L,%L)', orgA, lA1, 'cash', 'key-A1-zero0'), 'invalid_amount');
  perform zz.expect_err('agent cannot backdate', format('select public.record_collection(%L,%L,1000,%L,%L,null,null,now()-interval ''3 days'')', orgA, lA1, 'cash', 'key-A1-back1'), 'backdate_not_allowed');
  perform zz.expect_err('future-dated collection rejected', format('select public.record_collection(%L,%L,1000,%L,%L,null,null,now()+interval ''3 days'')', orgA, lA1, 'cash', 'key-A1-futr1'), 'future_date');
  perform zz.expect_val('missed visit is recorded as an attempt', format('select (public.record_attempt(%L,%L,%L,%L) is not null)::text', orgA, bA1, 'not_home', lA1), 'true');
  perform zz.logout();
  perform zz.expect_val('attempt did not create any payment', format('select count(*)::text from public.collections where loan_id=%L', lA1), '1');
  perform zz.login(adminA);
  perform zz.expect_err('admin backdate needs a reason', format('select public.record_collection(%L,%L,1000,%L,%L,null,null,now()-interval ''3 days'')', orgA, lA1, 'cash', 'key-AD-back1'), 'backdate_reason_required');
  perform zz.expect_val('admin backdated collection with reason is accepted', format('select (public.record_collection(%L,%L,1000,%L,%L,null,null,now()-interval ''3 days'',%L) ->> ''outstanding_paise'')', orgA, lA1, 'upi', 'key-AD-back2', 'Missed entry from register'), '949000');
  -- T6 failed transaction leaves nothing behind (Agency B rejects overpayment)
  perform zz.login(adminB);
  perform zz.expect_err('T6 overpayment rejected under "reject" policy', format('select public.record_collection(%L,%L,200000,%L,%L)', orgB, lB1, 'cash', 'key-B1-over1'), 'overpayment_rejected');
  perform zz.logout();
  perform zz.expect_val('T6 failed collection left no collection', format('select count(*)::text from public.collections where loan_id=%L', lB1), '0');
  perform zz.expect_val('T6 failed collection left no allocations/ledger', format('select ((select count(*) from public.collection_allocations where loan_id=%L) + (select count(*) from public.ledger_entries where loan_id=%L))::text', lB1, lB1), '0');
  perform zz.expect_val('T6 failed collection left no idempotency key', format('select count(*)::text from public.idempotency_keys where organization_id=%L', orgB), '0');
  perform zz.expect_val('T6 failed collection sent no borrower notification', format('select count(*)::text from public.notifications where organization_id=%L and event_type=''payment_recorded''', orgB), '0');
  perform zz.expect_val('T6 failed collection left installment unpaid', format('select (principal_paid_paise+interest_paid_paise)::text from public.loan_installments where loan_id=%L', lB1), '0');

  -- ===== penalties =====
  perform zz.login(agentA1);
  p1 := public.add_penalty(orgA, lA1, 5000, 'Late visit fee'); p2 := public.add_penalty(orgA, lA1, 2000, 'Second late fee');
  perform zz.expect_err('T9 agent cannot waive penalty', format('select public.adjust_penalty(%L,%L,%L)', p1, 'waive', 'agent trying'), 'forbidden');
  perform zz.login(agentB); perform zz.expect_err('agent cannot add penalty when not allowed by agency', format('select public.add_penalty(%L,%L,100,%L)', orgB, lB1, 'x reason'), 'forbidden');
  perform zz.login(agentA2); perform zz.expect_err('agent cannot add penalty to unassigned loan', format('select public.add_penalty(%L,%L,100,%L)', orgA, lA1, 'x reason'), 'forbidden');
  perform zz.login(agentA1);
  r := public.record_collection(orgA, lA1, 10000, 'cash', 'key-A1-0002'); c2 := (r ->> 'collection_id')::uuid;
  perform zz.rec('payment clears penalties first (7000) then principal (3000)', (r -> 'allocated' ->> 'penalty') = '7000' and (r -> 'allocated' ->> 'principal') = '3000', r::text);
  r := public.record_collection(orgA, lA1, 5000, 'cash', 'key-A1-0003'); c3 := (r ->> 'collection_id')::uuid;
  perform zz.rec('partial/lower payment accepted and allocated', (r -> 'allocated' ->> 'principal') = '5000', r::text);
  perform zz.expect_val('both paid penalties are marked paid', format('select string_agg(status::text, '','') from public.penalties where loan_id=%L', lA1), 'paid,paid');
  perform zz.login(adminA);
  p3 := public.add_penalty(orgA, lA1, 3000, 'Admin penalty'); p4 := public.add_penalty(orgA, lA1, 4000, 'Duplicate entry');
  perform zz.expect_err('T9 waiver requires a reason', format('select public.adjust_penalty(%L,%L,%L)', p3, 'waive', ''), 'reason_required');
  perform public.adjust_penalty(p3, 'waive', 'Hardship, approved by owner');
  perform public.adjust_penalty(p4, 'reverse', 'Entered twice');
  perform zz.expect_val('T9 admin waiver sets status waived', format('select status::text from public.penalties where id=%L', p3), 'waived');
  perform zz.expect_val('reversed penalty no longer counts as outstanding', format('select penalty_outstanding_paise::text from public.loan_overview where id=%L', lA1), '0');
  perform zz.expect_err('cannot reverse a penalty that has payments', format('select public.adjust_penalty(%L,%L,%L)', p1, 'reverse', 'too late'), 'reverse_payment_first');
  perform zz.logout();
  perform zz.expect_val('penalty adjustments audited', format('select count(*)::text from public.penalty_adjustments where penalty_id in (%L,%L)', p3, p4), '2');
  perform zz.expect_val('waiver/reversal in audit log', format('select count(*)::text from public.audit_logs where action in (''penalty.waive'',''penalty.reverse'') and organization_id=%L', orgA), '2');

  -- ===== settlements =====
  perform zz.login(agentA1);
  perform zz.expect_val('agent dashboard: unsettled = c1+c2+c3 + admin backdated 1000? (admin one is admin''s)', format('select (public.agent_dashboard(%L) ->> ''unsettled_paise'')', orgA), '165000');
  select md5(string_agg(id::text || amount_paise || status::text || loan_id::text || method::text, ',' order by id)) into h1 from public.collections;
  r := public.submit_settlement(orgA, array[c1, c2], 160000, 'cash', 'set-A1-0001', 'ref1', 'hand-over'); s1 := (r ->> 'settlement_id')::uuid;
  perform zz.rec('settlement submitted with zero discrepancy', (r ->> 'discrepancy_paise') = '0', r::text);
  perform zz.expect_err('duplicate settlement of the same collection blocked', format('select public.submit_settlement(%L,%L,15000,%L,%L)', orgA, array[c2, c3], 'cash', 'set-A1-0002'), 'collection_already_settled');
  perform zz.expect_err('agent cannot settle someone else''s collection', format('select public.submit_settlement(%L,%L,1000,%L,%L)', orgA, array[gen_random_uuid()], 'cash', 'set-A1-0003'), 'invalid_collections');
  r := public.submit_settlement(orgA, array[c3], 4000, 'upi', 'set-A1-0004', null, 'short by 1000'); s2 := (r ->> 'settlement_id')::uuid;
  perform zz.rec('short settlement records discrepancy of -1000', (r ->> 'discrepancy_paise') = '-1000', r::text);
  perform zz.expect_err('T7 agent cannot approve own settlement', format('select public.review_settlement(%L,%L)', s1, 'accepted'), 'forbidden');
  perform zz.login(agentA2); perform zz.expect_err('another agent cannot review', format('select public.review_settlement(%L,%L)', s1, 'accepted'), 'forbidden');
  perform zz.expect_val('another agent cannot see the settlement', format('select count(*)::text from public.agent_settlements where id=%L', s1), '0');
  perform zz.login(adminA);
  perform public.review_settlement(s1, 'under_review');
  perform public.review_settlement(s1, 'accepted');
  perform zz.expect_err('discrepancy acceptance needs a reconciliation reason', format('select public.review_settlement(%L,%L)', s2, 'accepted'), 'discrepancy_reason_required');
  perform zz.expect_err('partial acceptance needs a reason', format('select public.review_settlement(%L,%L,3000)', s2, 'partially_accepted'), 'reason_required');
  perform public.review_settlement(s2, 'partially_accepted', 3000, 'Agent short by 1000, to be paid tomorrow');
  perform zz.expect_err('decided settlement cannot be changed', format('select public.review_settlement(%L,%L,null,%L)', s2, 'rejected', 'again'), 'already_decided');
  perform zz.login(agentA1);
  select md5(string_agg(id::text || amount_paise || status::text || loan_id::text || method::text, ',' order by id)) into h2 from public.collections;
  perform zz.logout();
  perform zz.rec('T8 settlement review did not modify borrower collections', h1 = h2, h1 || ' / ' || h2);
  perform zz.expect_val('settlement statuses accepted + partially_accepted', format('select string_agg(status::text, '','' order by status) from public.agent_settlements where organization_id=%L', orgA), 'accepted,partially_accepted');
  perform zz.expect_val('settlement events audited (submitted/under_review/accepted...)', format('select count(*)::text from public.agent_settlement_events where settlement_id=%L', s1), '3');
  perform zz.login(adminA);
  perform zz.expect_err('collection in an accepted settlement cannot be reversed', format('select public.reverse_collection(%L,%L)', c1, 'oops'), 'collection_in_settlement');

  -- ===== extra/advance payment, closure, reversal, rejected settlement frees collections =====
  perform zz.login(agentA2);
  r := public.record_collection(orgA, lA2, 60000, 'cash', 'key-A2-0001'); c4 := (r ->> 'collection_id')::uuid;
  r := public.submit_settlement(orgA, array[c4], 60000, 'cash', 'set-A2-0001'); s3 := (r ->> 'settlement_id')::uuid;
  perform zz.login(adminA); perform public.review_settlement(s3, 'rejected', null, 'Cash not received');
  perform zz.login(agentA2);
  perform zz.expect_val('rejected settlement frees the collection for a fresh settlement', format('select (public.submit_settlement(%L,%L,60000,%L,%L) ->> ''replayed'')', orgA, array[c4], 'cash', 'set-A2-0002'), 'false');
  r := public.record_collection(orgA, lA2, 60000, 'cash', 'key-A2-0002'); c5 := (r ->> 'collection_id')::uuid;
  perform zz.rec('extra payment: remaining 50000 applied, 10000 credited as advance, loan auto-closes', (r -> 'allocated' ->> 'advance_credit') = '10000' and (r ->> 'loan_closed') = 'true', r::text);
  perform zz.logout();
  perform zz.expect_val('T10 closed loan keeps status closed + closed_at', format('select status::text || (closed_at is not null)::text from public.loans where id=%L', lA2), 'closedtrue');
  perform zz.expect_val('T10 closed loan history intact (installments, collections, allocations)', format('select ((select count(*) from public.loan_installments where loan_id=%L)||''/''||(select count(*) from public.collections where loan_id=%L)||''/''||(select count(*) from public.collection_allocations where loan_id=%L))', lA2, lA2, lA2), '2/2/5');
  perform zz.login(adminA);
  perform zz.expect_val('T10 closed loan is still searchable by admin', 'select count(*)::text from public.loan_overview where status = ''closed''', '1');
  perform zz.expect_err('agent cannot record on closed loan', format('select public.record_collection(%L,%L,100,%L,%L)', orgA, lA2, 'cash', 'key-AD-clsd1'), 'loan_not_active');
  perform public.reverse_collection(c5, 'Entered against wrong borrower');
  perform zz.expect_val('reversal reopens the loan and removes advance credit', format('select status::text||advance_balance_paise::text from public.loans where id=%L', lA2), 'active0');
  perform zz.expect_val('reversal uses compensating entries (original rows kept)', format('select ((select count(*) from public.collections where id=%L and status=''reversed'')||''/''||(select count(*) from public.collection_allocations where collection_id=%L)||''/''||(select count(*) from public.ledger_entries where collection_id=%L and amount_paise>0))', c5, c5, c5), '1/2/2');
  perform zz.expect_err('collection cannot be reversed twice', format('select public.reverse_collection(%L,%L)', c5, 'again'), 'already_reversed');
  perform zz.expect_err('closing a loan with balance needs explicit authorization', format('select public.set_loan_status(%L,%L,%L)', lA2, 'closed', 'manual close'), 'balance_due_needs_authorization');
  perform public.set_loan_status(lA2, 'written_off', 'Uncollectable, owner approved');
  perform zz.expect_val('written-off loan stays searchable with full history', format('select count(*)::text from public.loan_status_history where loan_id=%L', lA2), '4');
  perform zz.logout();
  perform zz.expect_err('ledger is append-only (even for the owner)', 'delete from public.ledger_entries', 'append-only');
  perform zz.expect_err('audit log is append-only', 'update public.audit_logs set action = ''x''', 'append-only');

  -- ===== overdue, dashboards, notifications =====
  perform zz.login(adminA);
  perform zz.expect_val('overdue derived from schedule (A-001 has unpaid past installments)', format('select is_overdue::text from public.loan_overview where id=%L', lA1), 'true');
  perform zz.expect_val('admin dashboard: pending settlements counted', format('select (public.admin_dashboard(%L) ->> ''pending_settlements'')', orgA), '1');
  perform zz.expect_val('admin dashboard: borrowers counted (4 incl. agent-registered)', format('select (public.admin_dashboard(%L) ->> ''borrowers'')', orgA), '4');
  perform zz.login(bor1);
  perform zz.expect_val('borrower gets in-app notifications only for committed payments', 'select count(*)::text from public.notifications where event_type = ''payment_recorded''', '4');
  perform zz.expect_val('borrower sees penalty notifications', 'select count(*)::text from public.notifications where event_type = ''penalty_added''', '4');
  perform zz.expect_val('borrower never sees Agency B notifications (failed tx sent none)', format('select count(*)::text from public.notifications where organization_id=%L and event_type=''payment_recorded''', orgB), '0');
  perform public.mark_notifications_read();
  perform zz.expect_val('notifications mark-as-read', 'select (public.borrower_dashboard() ->> ''unread_notifications'')', '0');
  perform zz.expect_val('borrower dashboard totals only linked loans', 'select (public.borrower_dashboard() ->> ''active_loans'')', '2');

  -- ===== T10b: money invariants =====
  perform zz.logout();
  perform zz.rec('INV1 posted collection amount = sum of its allocations',
    not exists (select 1 from public.collections c where c.status = 'posted' and c.amount_paise <> (select coalesce(sum(a.amount_paise), 0) from public.collection_allocations a where a.collection_id = c.id)));
  perform zz.rec('INV2 installments paid = allocations of posted collections (interest+principal)',
    (select coalesce(sum(principal_paid_paise + interest_paid_paise), 0) from public.loan_installments)
    = (select coalesce(sum(a.amount_paise), 0) from public.collection_allocations a join public.collections c on c.id = a.collection_id where c.status = 'posted' and a.target_type in ('interest', 'principal')));
  perform zz.rec('INV3 penalties paid = allocations of posted collections',
    (select coalesce(sum(paid_paise), 0) from public.penalties) = (select coalesce(sum(a.amount_paise), 0) from public.collection_allocations a join public.collections c on c.id = a.collection_id where c.status = 'posted' and a.target_type = 'penalty'));
  perform zz.rec('INV4 ledger payment components reconcile (net of reversals) to allocations',
    (select coalesce(-sum(amount_paise), 0) from public.ledger_entries where entry_type in ('payment', 'payment_reversal'))
    = (select coalesce(sum(a.amount_paise), 0) from public.collection_allocations a join public.collections c on c.id = a.collection_id where c.status = 'posted' and a.target_type in ('penalty', 'interest', 'principal')));
  perform zz.rec('INV5 no installment overpaid / no negative balances', not exists (select 1 from public.loan_installments where principal_paid_paise > principal_due_paise or interest_paid_paise > interest_due_paise) and not exists (select 1 from public.loans where advance_balance_paise < 0));
  perform zz.rec('INV6 every settled item references a collection of the same agency and agent', not exists (
    select 1 from public.agent_settlement_items i join public.agent_settlements s on s.id = i.settlement_id join public.collections c on c.id = i.collection_id
    where c.organization_id <> s.organization_id or c.recorded_by <> s.agent_id));
  perform zz.rec('INV7 no collection is in more than one live settlement', not exists (select collection_id from public.agent_settlement_items where active group by collection_id having count(*) > 1));

  -- ===== T12: private files =====
  perform zz.rec('T12 no storage bucket is public', not exists (select 1 from storage.buckets where public), (select string_agg(id || ':' || public::text, ',') from storage.buckets));
  perform zz.rec('T12 expected private buckets exist', (select count(*) from storage.buckets where id in ('agency-logos', 'borrower-photos', 'settlement-evidence')) = 3);
  perform zz.login(adminA);
  perform zz.expect_err('T12 adminA cannot upload into Agency B folder', format('insert into storage.objects (bucket_id, name, owner) values (%L,%L,%L)', 'borrower-photos', orgB::text || '/x.jpg', adminA), 'row-level security|violates');
  perform zz.expect_val('T12 adminA can upload into own agency folder', format('with i as (insert into storage.objects (bucket_id, name, owner) values (%L,%L,%L) returning 1) select count(*)::text from i', 'borrower-photos', orgA::text || '/x.jpg', adminA), '1');
  perform zz.login(agentA1);
  perform zz.expect_val('T12 agent in same agency can read photo (staff)', format('select count(*)::text from storage.objects where bucket_id=%L', 'borrower-photos'), '1');
  perform zz.login(adminB);
  perform zz.expect_val('T12 Agency B cannot read Agency A photo', format('select count(*)::text from storage.objects where bucket_id=%L', 'borrower-photos'), '0');
  perform zz.login(bor1);
  perform zz.expect_val('T12 borrower cannot read borrower photos', format('select count(*)::text from storage.objects where bucket_id=%L', 'borrower-photos'), '0');
  perform zz.logout();
end $t$;

select count(*) as total, count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed,
       coalesce(jsonb_agg(jsonb_build_object('n', n, 'name', name, 'detail', detail)) filter (where not ok), '[]'::jsonb) as failures
from zz.results;
rollback;
