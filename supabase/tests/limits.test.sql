-- =============================================================================
-- Pulse — answer limits and hand-in lock (pgTAP). Run: `supabase test db`
-- Covers 20261210100000_v0_answer_limits.sql: the 5,000-character cap holds on
-- a direct write as well as through save_answer, and save_answer / hand_in_attempt
-- lock the attempt row. Relies on supabase/seed.sql. Everything rolls back.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(5);

create or replace function pg_temp.act_as(p_uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;

insert into auth.users (id, email) values
  ('10000000-0000-4000-8000-0000000000a1', 'l.fontaine@idrac.example');

select pg_temp.act_as('10000000-0000-4000-8000-0000000000a1');
insert into attempts (id, test_id, student_profile_id) values
  ('70000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-0000000000a1');

select throws_ok(
  $$ insert into answers (student_profile_id, attempt_id, question_id, response)
     values ('00000000-0000-4000-8000-0000000000a1', '70000000-0000-4000-8000-000000000001',
             '00000000-0000-4000-8000-000000000301', repeat('x', 5001)) $$,
  '23514', null, 'a direct insert of a 5,001-character answer is refused');

select throws_like(
  $$ select save_answer('70000000-0000-4000-8000-000000000001',
                        '00000000-0000-4000-8000-000000000301', repeat('x', 5001)) $$,
  '%PULSE_ANSWER_TOO_LONG%', 'save_answer still names a too-long answer');

select ok(pg_get_functiondef('public.save_answer(uuid,uuid,text)'::regprocedure) ilike '%for update%',
  'save_answer locks the attempt row');
select ok(pg_get_functiondef('public.hand_in_attempt(uuid)'::regprocedure) ilike '%for update%',
  'hand_in_attempt locks the attempt row');

select ok(not has_function_privilege('anon', 'public.save_answer(uuid,uuid,text)', 'execute'),
  'anon still cannot execute save_answer after the replace');

select * from finish();
rollback;
