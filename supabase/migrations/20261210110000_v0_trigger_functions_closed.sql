-- =============================================================================
-- Pulse — trigger functions closed to signed-in users (10 Dec 2026)
--
-- After 20261210090000 the advisor still listed three SECURITY DEFINER trigger
-- functions as callable by `authenticated`. They only run as triggers (a direct
-- call fails), and Postgres checks EXECUTE when a trigger is created, not when
-- it fires, so taking the right away changes nothing for the app: sign-up still
-- claims its profile, published questions and tests stay guarded.
-- The other seven stay open to `authenticated` on purpose: save_answer and
-- hand_in_attempt are the student's RPCs, the rest are read by RLS policies.
-- =============================================================================

revoke execute on function
  public.claim_profile_on_signup(),
  public.guard_published_test_questions(),
  public.guard_test_delete()
from authenticated;
