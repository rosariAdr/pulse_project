# Dry run — before the first real class

Goal: find out, before the students do, whether 25 phones on one wifi can sign
in, take the test and hand it in.

## Set-up (on the **dev** project, never prod)

- [ ] A fictional class of 25 profiles in a CSV (`dryrun01` … `dryrun25` — addresses you can receive mail at, e.g. `+tags` on one inbox: `<you>+dryrun01@<your-domain>`), provisioned on dev with `scripts/provision.mjs`. Keep that CSV out of the repository.
- [ ] The real entrance test, published on dev.
- [ ] Turn **email confirmation ON on dev** for the run (prod's setting), with the same SMTP as prod. Turn it OFF again afterwards: dev's fictional `.example` addresses cannot confirm.
- [ ] As many real phones as you can gather, in the room where the class will be.

## The run

- [ ] Everyone does the first visit at the same time. Note: time to sign in for the slowest phone, emails that arrived late.
- [ ] Everyone takes the test. Midway, put one phone in airplane mode for a minute, then back. After the hand-in, check that phone's answers in raw results, not on its screen: an answer can stay on the screen without having been saved.
- [ ] One student opens the confirmation link on a device other than the one they signed up on, and one opens it twice: both end up able to sign in.
- [ ] **The squat check** (finding 6). From a second browser, sign up `dryrun25` first with a throwaway password. Then the real `dryrun25` does the normal first visit, link and password. Afterwards the throwaway password is refused and only the second works. Note what Supabase sent each time. Variant: after the real `dryrun25`'s first visit and before they open the link, the squatter re-sends the confirmation email **without the app**, so the link has no redirect (the app's own form always sets one): `POST https://<dev project>.supabase.co/auth/v1/resend` with the anon key and `{"type":"signup","email":"<dryrun25's address>"}`. Check that the newest link's `redirect_to` is the site root. The student opens that newest email: they must still land on the choose-password screen, and afterwards the throwaway password is refused.
- [ ] Note which Supabase rate limits were reached, and when.
- [ ] Everyone hands in within the same minute.
- [ ] Raw results show 25 hand-ins; the CSV opens in a spreadsheet with accents intact.

## Pass / fail

Pass when: every phone signed in within ten minutes, no answer was lost, 25 hand-ins arrived.
Anything else is a finding: write it in the Decision Log and fix it before the real class.
