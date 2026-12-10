# supabase/

1. `config.toml` is committed: `npm run db:start` starts the local stack (Docker), `npm run db:reset` applies `migrations/` then `seed.sql` (fictional demo class).
2. `npm run db:test` (`supabase test db`) runs every file in `tests/` (pgTAP: RLS, hardening, coverage, advisor fixes, answer limits). CI runs it on every pull request, then the repository contract against the same stack.
3. Hosted projects get migrations only — **never** `seed.sql` in prod. Apply a new migration to dev first, then prod, and record it in `supabase_migrations.schema_migrations` (`supabase db push` does both).

To sign in locally as the master account: sign up in the app with `master@pulse.example`. Students: any email in `seed.sql` (e.g. `l.fontaine@idrac.example`). Any other email is refused by design (`PULSE_NO_PROFILE`).

Storage: not used in V0. Session materials (a private `session-materials` bucket, master writes, students read) arrive with sessions in V1.

## Free plan (decided 3 Oct 2026)

Two projects only: **dev** and **prod**, both in an EU region.

- **Pausing**: a project pauses after 1 week without activity. `.github/workflows/keep-alive.yml` calls `rpc/ping` on both every day (`public.ping()` returns the time and reads no data). Also open the app yourself the day before each class.
- **Backups**: the Free plan has none. `.github/workflows/backup.yml` dumps prod every night (roles, schema, data), encrypts it with GPG and keeps it 30 days as a workflow artifact. Rehearse one restore on the dev project before the pilot (the restore command is at the top of the workflow).
- **Limits**: 500 MB database, 1 GB storage, 5 GB egress, 50,000 monthly active users. Far above a pilot, but keep materials light.

GitHub secrets (Settings → Secrets and variables → Actions):

| Secret | Value |
|---|---|
| `SUPABASE_URL_DEV`, `SUPABASE_URL_PROD` | Project URL |
| `SUPABASE_ANON_KEY_DEV`, `SUPABASE_ANON_KEY_PROD` | anon / publishable key |
| `SUPABASE_DB_URL_PROD` | Session pooler connection string with the password |
| `BACKUP_PASSPHRASE` | Long passphrase, kept offline by both founders |

*Nightly backup (prod)* refuses to run (a red run) while `SUPABASE_DB_URL_PROD` or `BACKUP_PASSPHRASE` is missing, or while the passphrase is shorter than 20 characters. *Keep Supabase awake* still skips an environment quietly while its URL secret is missing, so a green run proves nothing until the **Ping PROD** step of the *ping (PROD)* job shows the time returned by `ping()` (day-before check in `docs/pilot/runbook.md`).

## Late exercise answers

`answers.late` is set by the `answers_exercise_guard` trigger. The deadline is the start of the next session's `scheduled_on` day (Europe/Paris). Late answers are accepted and stay editable. On-time answers freeze once the deadline passes (`PULSE_REPORT_FROZEN`). The master account can still correct. `raw_results` exposes `late`.

## Hardening (4 Oct 2026)

`20261004120000_v0_hardening.sql` closes five defects found reviewing the v10 schema:

- `attempts.started_at` is now stamped by the server on insert, so the time limit can be enforced.
- An answer can no longer be retargeted at another question or exercise after it is written.
- `save_answer(attempt, question, response)` and `hand_in_attempt(attempt)` are the write path: one call, and a named error (`PULSE_ATTEMPT_CLOSED`, `PULSE_TIME_UP`, `PULSE_WRONG_QUESTION`, `PULSE_ANSWER_TOO_LONG`, `PULSE_NOT_YOURS`) instead of a silent success with no rows.
- Deleting a class, module, test or session no longer reaches the answers: the foreign keys on `answers` and `attempts` are `on delete restrict`, and a published test cannot be deleted at all — version it.
- `alter default privileges … revoke … from anon` keeps tables created by later migrations closed to `anon`.

`tests/hardening.test.sql` proves each one.

## Advisor fixes and answer limits (10 Dec 2026)

- `20261210090000_v0_advisor_hardening.sql`: `anon` can no longer execute the ten SECURITY DEFINER functions (`ping()` stays open for the keep-alive), and seven functions get a fixed `search_path`.
- `20261210100000_v0_answer_limits.sql`: the 5,000-character cap is a CHECK on `answers.response`, not only a test in `save_answer`; `save_answer` and `hand_in_attempt` lock the attempt row, so a save cannot slip in after a hand-in.
- `20261210110000_v0_trigger_functions_closed.sql`: signed-in users cannot execute the three trigger functions either (triggers still fire). The other SECURITY DEFINER functions stay open to `authenticated` on purpose: the student's RPCs and the RLS helpers. The advisor keeps warning about them, and about `citext` in `public` (left alone).

`tests/advisors.test.sql` and `tests/limits.test.sql` prove them.

**Still a dashboard setting, not SQL:** sign-up matches a profile on an email the
visitor types. In prod, **email confirmation is ON**, and the confirmation link
lands on the choose-password screen, which sets the password and signs every
other session out — so the owner of the mailbox always holds the password
(decided 28 Nov 2026). The founders' accounts are created already confirmed in
the dashboard, right after provisioning. pulse-dev keeps confirmation OFF for its
fictional addresses: anyone can claim a dev profile, which is why dev holds no
real data.
