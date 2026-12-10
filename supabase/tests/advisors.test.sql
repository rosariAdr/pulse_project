-- =============================================================================
-- Pulse — advisor hardening tests (pgTAP). Run: `supabase test db`
-- Covers 20261210090000_v0_advisor_hardening.sql: anon cannot execute the
-- privileged functions, signed-in users and the keep-alive still can, and the
-- trigger functions have a pinned search_path. Also covers
-- 20261210110000_v0_trigger_functions_closed.sql: signed-in users cannot call
-- the three trigger functions either. Everything rolls back.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(23);

select ok(not has_function_privilege('anon', 'public.is_master()', 'execute'), 'anon cannot execute is_master');
select ok(not has_function_privilege('anon', 'public.my_profile_ids()', 'execute'), 'anon cannot execute my_profile_ids');
select ok(not has_function_privilege('anon', 'public.my_module_ids()', 'execute'), 'anon cannot execute my_module_ids');
select ok(not has_function_privilege('anon', 'public.attempt_is_mine_and_open(uuid)', 'execute'), 'anon cannot execute attempt_is_mine_and_open');
select ok(not has_function_privilege('anon', 'public.exercise_deadline(uuid)', 'execute'), 'anon cannot execute exercise_deadline');
select ok(not has_function_privilege('anon', 'public.save_answer(uuid,uuid,text)', 'execute'), 'anon cannot execute save_answer');
select ok(not has_function_privilege('anon', 'public.hand_in_attempt(uuid)', 'execute'), 'anon cannot execute hand_in_attempt');
select ok(not has_function_privilege('anon', 'public.claim_profile_on_signup()', 'execute'), 'anon cannot execute claim_profile_on_signup');
select ok(not has_function_privilege('anon', 'public.guard_published_test_questions()', 'execute'), 'anon cannot execute guard_published_test_questions');
select ok(not has_function_privilege('anon', 'public.guard_test_delete()', 'execute'), 'anon cannot execute guard_test_delete');

select ok(not has_function_privilege('authenticated', 'public.claim_profile_on_signup()', 'execute'), 'a signed-in user cannot execute claim_profile_on_signup');
select ok(not has_function_privilege('authenticated', 'public.guard_published_test_questions()', 'execute'), 'a signed-in user cannot execute guard_published_test_questions');
select ok(not has_function_privilege('authenticated', 'public.guard_test_delete()', 'execute'), 'a signed-in user cannot execute guard_test_delete');

select ok(has_function_privilege('anon', 'public.ping()', 'execute'), 'the keep-alive can still ping');
select ok(has_function_privilege('authenticated', 'public.save_answer(uuid,uuid,text)', 'execute'), 'a signed-in student can still save');
select ok(has_function_privilege('authenticated', 'public.hand_in_attempt(uuid)', 'execute'), 'a signed-in student can still hand in');

select ok((select proconfig from pg_proc where oid = 'public.guard_attempt_update()'::regprocedure) @> array['search_path=public'], 'guard_attempt_update has a fixed search_path');
select ok((select proconfig from pg_proc where oid = 'public.stamp_test_publish()'::regprocedure) @> array['search_path=public'], 'stamp_test_publish has a fixed search_path');
select ok((select proconfig from pg_proc where oid = 'public.touch_answer()'::regprocedure) @> array['search_path=public'], 'touch_answer has a fixed search_path');
select ok((select proconfig from pg_proc where oid = 'public.guard_exercise_answer()'::regprocedure) @> array['search_path=public'], 'guard_exercise_answer has a fixed search_path');
select ok((select proconfig from pg_proc where oid = 'public.guard_answer_target()'::regprocedure) @> array['search_path=public'], 'guard_answer_target has a fixed search_path');
select ok((select proconfig from pg_proc where oid = 'public.ping()'::regprocedure) @> array['search_path=public'], 'ping has a fixed search_path');
select ok((select proconfig from pg_proc where oid = 'public.guard_attempt_insert()'::regprocedure) @> array['search_path=public'], 'guard_attempt_insert has a fixed search_path');

select * from finish();
rollback;
