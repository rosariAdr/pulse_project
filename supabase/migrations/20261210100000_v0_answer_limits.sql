-- =============================================================================
-- Pulse — answer limits and hand-in race (10 Dec 2026)
--
-- Two holes left by the audit (finding 20):
--   1. The 5,000-character cap lived only in save_answer(). A direct insert
--      or update on `answers` skipped it and could swell the 500 MB Free-plan
--      database. The same cap is now a CHECK on the column; save_answer keeps
--      its own test so the student still reads PULSE_ANSWER_TOO_LONG.
--   2. A save could slip in just after a hand-in: both read the attempt, then
--      one wrote. They now lock the attempt row (`for update`), so the second
--      call waits and then sees submitted_at.
-- The two functions are copied from 20261004120000_v0_hardening.sql; only the
-- lock clause changes.
-- =============================================================================

-- 1. the cap, at the table (existing rows are all within it: save_answer refused longer)
alter table public.answers
  add constraint answers_response_length check (length(response) <= 5000);

-- 2. save_answer, now locking the attempt
create or replace function public.save_answer(
  p_attempt_id uuid,
  p_question_id uuid,
  p_response text
)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile_id uuid;
  v_test_id uuid;
  v_submitted timestamptz;
  v_started timestamptz;
  v_limit int;
  v_status text;
  v_now timestamptz := now();
begin
  if p_response is null then
    raise exception 'PULSE_BAD_REQUEST: response must not be null' using errcode = 'P0001';
  end if;

  -- Checked here first so the message can be read; answers_response_length also guards direct writes.
  if length(p_response) > 5000 then
    raise exception 'PULSE_ANSWER_TOO_LONG: an answer is limited to 5000 characters'
      using errcode = 'P0001';
  end if;

  select a.student_profile_id, a.test_id, a.submitted_at, a.started_at, t.time_limit_minutes, t.status
    into v_profile_id, v_test_id, v_submitted, v_started, v_limit, v_status
    from public.attempts a
    join public.tests t on t.id = a.test_id
   where a.id = p_attempt_id
     for update of a;

  if v_profile_id is null then
    raise exception 'PULSE_NOT_FOUND: no such attempt' using errcode = 'P0001';
  end if;

  -- The attempt must belong to the caller. The master account does not write
  -- answers on a student's behalf: that would make the raw results untrue.
  if not exists (
    select 1 from public.student_profiles p
     where p.id = v_profile_id and p.user_id = auth.uid()
  ) then
    raise exception 'PULSE_NOT_YOURS: this attempt belongs to another student' using errcode = 'P0001';
  end if;

  if v_submitted is not null then
    raise exception 'PULSE_ATTEMPT_CLOSED: you have already handed this test in' using errcode = 'P0001';
  end if;

  if v_status <> 'published' then
    raise exception 'PULSE_TEST_CLOSED: this test is closed' using errcode = 'P0001';
  end if;

  if v_now > v_started + make_interval(mins => v_limit + 2) then
    raise exception 'PULSE_TIME_UP: the time for this test has run out' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.test_questions q
     where q.id = p_question_id and q.test_id = v_test_id
  ) then
    raise exception 'PULSE_WRONG_QUESTION: that question is not part of this test' using errcode = 'P0001';
  end if;

  insert into public.answers (student_profile_id, attempt_id, question_id, response)
  values (v_profile_id, p_attempt_id, p_question_id, p_response)
  on conflict (attempt_id, question_id) where question_id is not null
  do update set response = excluded.response, updated_at = v_now;

  return v_now;
end;
$$;

revoke all on function public.save_answer(uuid, uuid, text) from public;
grant execute on function public.save_answer(uuid, uuid, text) to authenticated;

-- 3. hand_in_attempt, now locking the attempt
create or replace function public.hand_in_attempt(p_attempt_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile_id uuid;
  v_submitted timestamptz;
  v_now timestamptz := now();
begin
  select a.student_profile_id, a.submitted_at
    into v_profile_id, v_submitted
    from public.attempts a
   where a.id = p_attempt_id
     for update;

  if v_profile_id is null then
    raise exception 'PULSE_NOT_FOUND: no such attempt' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.student_profiles p
     where p.id = v_profile_id and p.user_id = auth.uid()
  ) then
    raise exception 'PULSE_NOT_YOURS: this attempt belongs to another student' using errcode = 'P0001';
  end if;

  if v_submitted is not null then
    raise exception 'PULSE_ATTEMPT_CLOSED: you have already handed this test in' using errcode = 'P0001';
  end if;

  update public.attempts set submitted_at = v_now where id = p_attempt_id;
  return v_now;
end;
$$;

revoke all on function public.hand_in_attempt(uuid) from public;
grant execute on function public.hand_in_attempt(uuid) to authenticated;

-- privileges as the advisor migration left them: anon out, signed-in users in
revoke execute on function public.save_answer(uuid, uuid, text), public.hand_in_attempt(uuid) from anon, public;
