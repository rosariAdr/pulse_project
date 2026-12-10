-- =============================================================================
-- Pulse — advisor hardening (10 Dec 2026)
--
-- The Supabase security advisor flagged two things on dev and prod:
--   1. `anon` could call ten SECURITY DEFINER functions through
--      /rest/v1/rpc/... Signed out they return nothing useful, but anon has no
--      business reaching them (exercise_deadline() leaked a session date to
--      anyone holding an exercise id). Authenticated keeps what it had.
--      ping() stays open to anon: the keep-alive workflow calls it.
--   2. Seven functions had no fixed search_path.
-- Left alone on purpose: citext lives in `public`; moving it is risky for a WARN.
-- =============================================================================

-- 1. anon out (the default privileges grant it explicitly, so name it as well as public)
revoke execute on function
  public.is_master(),
  public.my_profile_ids(),
  public.my_module_ids(),
  public.attempt_is_mine_and_open(uuid),
  public.exercise_deadline(uuid),
  public.save_answer(uuid, uuid, text),
  public.hand_in_attempt(uuid),
  public.claim_profile_on_signup(),
  public.guard_published_test_questions(),
  public.guard_test_delete()
from anon, public;

-- 2. search_path pinned
alter function public.guard_attempt_update()  set search_path = public;
alter function public.stamp_test_publish()    set search_path = public;
alter function public.touch_answer()          set search_path = public;
alter function public.guard_exercise_answer() set search_path = public;
alter function public.guard_answer_target()   set search_path = public;
alter function public.ping()                  set search_path = public;
alter function public.guard_attempt_insert()  set search_path = public;
