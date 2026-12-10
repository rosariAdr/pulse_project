import { beforeEach, describe, expect, it } from 'vitest'
import { DEMO_PASSWORD, demo } from './demoData'
import { createFakeRepo } from './fakeRepo'
import { PulseError } from './types'

const LEA = 'l.fontaine@idrac.example' // class B1 · Groupe 2 → Statistiques commerciales
const YANIS = 'y.cherif@idrac.example' // same class
const LINA = 'l.benali@abs.example' // other class → Data-Driven Marketing
const MASTER = 'master@pulse.example'
const STAT = demo.modules[0].id
const DDM = demo.modules[1].id

let repo: ReturnType<typeof createFakeRepo>

beforeEach(() => {
  repo = createFakeRepo()
})

const codeOf = async (run: () => Promise<unknown>) => {
  try {
    await run()
    return 'no-error'
  } catch (e) {
    return e instanceof PulseError ? e.code : 'not-a-pulse-error'
  }
}

describe('the door', () => {
  it('signs a seeded student in', async () => {
    const viewer = await repo.auth.signIn(LEA, DEMO_PASSWORD)
    expect(viewer.kind).toBe('student')
    expect(viewer.name).toBe('Léa Fontaine')
  })

  it('refuses an email with no pre-created profile — no self-enrollment', async () => {
    expect(await codeOf(() => repo.auth.claimProfile('stranger@nowhere.example', 'whatever-123'))).toBe('NO_PROFILE')
  })

  it('creates the account but signs nobody in while the address is unconfirmed', async () => {
    const AYA = 'a.benkirane@idrac.example'
    const confirming = createFakeRepo(undefined, { requireEmailConfirmation: true })
    // Aya exists as a profile; give her a brand new account.
    confirming.state.accounts = confirming.state.accounts.filter((a) => a.email !== AYA)

    expect(await codeOf(() => confirming.auth.claimProfile(AYA, 'a-good-password'))).toBe('CHECK_INBOX')
    expect(await confirming.auth.current()).toBeNull()
    // As Supabase Auth does: no sign-in before the link is opened.
    expect(await codeOf(() => confirming.auth.signIn(AYA, 'a-good-password'))).toBe('EMAIL_NOT_CONFIRMED')
    expect(await confirming.auth.current()).toBeNull()

    confirming.confirmEmail(AYA)
    expect((await confirming.auth.signIn(AYA, 'a-good-password')).name).toBe('Aya Benkirane')
  })

  it('lets the owner of the mailbox take back a profile someone else registered first', async () => {
    const AYA = 'a.benkirane@idrac.example'
    const confirming = createFakeRepo(undefined, { requireEmailConfirmation: true })
    confirming.state.accounts = confirming.state.accounts.filter((a) => a.email !== AYA)

    expect(await codeOf(() => confirming.auth.claimProfile(AYA, 'squatter-password'))).toBe('CHECK_INBOX') // someone else, first
    expect(await codeOf(() => confirming.auth.claimProfile(AYA, 'aya-own-password'))).toBe('CHECK_INBOX') // Aya, in class

    confirming.confirmEmail(AYA) // Aya opens the link: it signs her in, for one thing only
    await confirming.auth.updatePassword('aya-own-password')
    await confirming.auth.signOut()

    expect(await codeOf(() => confirming.auth.signIn(AYA, 'squatter-password'))).toBe('BAD_CREDENTIALS')
    expect((await confirming.auth.signIn(AYA, 'aya-own-password')).name).toBe('Aya Benkirane')
  })

  it('answers a second claim of the same profile as the real project does', async () => {
    // Confirmation off (local stack, pulse-dev): Supabase refuses the second
    // sign-up, which reads as NO_PROFILE. Confirmation on: it answers as for a
    // new account, without a session, so as not to reveal that one exists.
    expect(await codeOf(() => repo.auth.claimProfile(LEA, 'another-password'))).toBe('NO_PROFILE')
    const confirming = createFakeRepo(undefined, { requireEmailConfirmation: true })
    expect(await codeOf(() => confirming.auth.claimProfile(LEA, 'another-password'))).toBe('CHECK_INBOX')

    // Neither replaces the password of the account that exists.
    expect((await repo.auth.signIn(LEA, DEMO_PASSWORD)).email).toBe(LEA)
    expect((await confirming.auth.signIn(LEA, DEMO_PASSWORD)).email).toBe(LEA)
  })

  it('matches the profile email whatever the case', async () => {
    const viewer = await repo.auth.signIn('L.Fontaine@IDRAC.example', DEMO_PASSWORD)
    expect(viewer.email).toBe(LEA)
  })

  it('says nothing about whether an email exists when resetting a password', async () => {
    await expect(repo.auth.requestPasswordReset('stranger@nowhere.example')).resolves.toBeUndefined()
  })
})

describe('a student and their modules', () => {
  it('sees the modules of their own class only', async () => {
    await repo.auth.signIn(LEA, DEMO_PASSWORD)
    const modules = await repo.student.modules()
    expect(modules.map((m) => m.title)).toEqual(['Statistiques commerciales'])
  })

  it('cannot reach a module attached to another class', async () => {
    await repo.auth.signIn(LEA, DEMO_PASSWORD)
    expect(await repo.student.module(DDM)).toBeNull()
    expect(await repo.student.test(DDM)).toBeNull()
    expect(await codeOf(() => repo.student.startAttempt(DDM))).toBe('TEST_NOT_AVAILABLE')
  })

  it('reports the test state as the student moves through it', async () => {
    await repo.auth.signIn(LEA, DEMO_PASSWORD)
    expect((await repo.student.modules())[0].testStatus).toBe('not-started')

    const attempt = await repo.student.startAttempt(STAT)
    expect((await repo.student.modules())[0].testStatus).toBe('in-progress')

    await repo.student.handIn(attempt.id)
    expect((await repo.student.modules())[0].testStatus).toBe('handed-in')
  })

  it('shows a module with no published test as having none', async () => {
    await repo.auth.signIn(LINA, DEMO_PASSWORD)
    const modules = await repo.student.modules()
    expect(modules).toHaveLength(1)
    expect(modules[0].testStatus).toBe('none')
  })
})

describe('taking the test', () => {
  it('saves an answer and reads it back — autosave and resume', async () => {
    await repo.auth.signIn(LEA, DEMO_PASSWORD)
    const attempt = await repo.student.startAttempt(STAT)
    const [q1] = (await repo.student.test(STAT))!.questions

    await repo.student.saveAnswer(attempt.id, q1.id, 'Des étalements différents')
    await repo.student.saveAnswer(attempt.id, q1.id, 'Une erreur de calcul') // changed their mind

    const test = (await repo.student.test(STAT))!
    expect(test.answers[q1.id]).toBe('Une erreur de calcul')
    expect(test.attempt?.id).toBe(attempt.id)
  })

  it('allows one attempt only', async () => {
    await repo.auth.signIn(LEA, DEMO_PASSWORD)
    await repo.student.startAttempt(STAT)
    expect(await codeOf(() => repo.student.startAttempt(STAT))).toBe('ATTEMPT_EXISTS')
  })

  it('refuses a late answer out loud rather than silently dropping it', async () => {
    await repo.auth.signIn(LEA, DEMO_PASSWORD)
    const attempt = await repo.student.startAttempt(STAT)
    const [q1] = (await repo.student.test(STAT))!.questions
    await repo.student.handIn(attempt.id)

    expect(await codeOf(() => repo.student.saveAnswer(attempt.id, q1.id, 'too late'))).toBe('ATTEMPT_CLOSED')
  })

  it('cannot be handed in twice', async () => {
    await repo.auth.signIn(LEA, DEMO_PASSWORD)
    const attempt = await repo.student.startAttempt(STAT)
    const first = await repo.student.handIn(attempt.id)
    expect(await codeOf(() => repo.student.handIn(attempt.id))).toBe('ATTEMPT_CLOSED')
    expect((await repo.student.test(STAT))!.attempt?.submittedAt).toBe(first.submittedAt)
  })

  it('refuses an answer longer than the database accepts', async () => {
    await repo.auth.signIn(LEA, DEMO_PASSWORD)
    const attempt = await repo.student.startAttempt(STAT)
    const [q1] = (await repo.student.test(STAT))!.questions
    expect(await codeOf(() => repo.student.saveAnswer(attempt.id, q1.id, 'x'.repeat(5001)))).toBe('ANSWER_TOO_LONG')
  })

  it('refuses a save once the time limit plus its grace has passed', async () => {
    await repo.auth.signIn(LEA, DEMO_PASSWORD)
    const attempt = await repo.student.startAttempt(STAT)
    const [q1] = (await repo.student.test(STAT))!.questions
    // The test lasts 20 minutes; pretend it started half an hour ago.
    attempt.startedAt = new Date(Date.now() - 30 * 60_000).toISOString()
    expect(await codeOf(() => repo.student.saveAnswer(attempt.id, q1.id, 'late'))).toBe('TIME_UP')
  })

  it('refuses a question that belongs to another test', async () => {
    await repo.auth.signIn(LEA, DEMO_PASSWORD)
    const attempt = await repo.student.startAttempt(STAT)
    expect(await codeOf(() => repo.student.saveAnswer(attempt.id, 'some-other-question', 'x'))).toBe('NOT_AUTHORISED')
  })
})

describe('own results only', () => {
  it('refuses to write into a classmate’s attempt', async () => {
    await repo.auth.signIn(LEA, DEMO_PASSWORD)
    const lea = await repo.student.startAttempt(STAT)
    const [q1] = (await repo.student.test(STAT))!.questions
    await repo.student.saveAnswer(lea.id, q1.id, 'Léa’s answer')

    await repo.auth.signIn(YANIS, DEMO_PASSWORD)
    expect(await codeOf(() => repo.student.saveAnswer(lea.id, q1.id, 'Yanis overwriting'))).toBe('NOT_AUTHORISED')
    expect(await codeOf(() => repo.student.handIn(lea.id))).toBe('NOT_AUTHORISED')
  })

  it('never shows a classmate’s answers', async () => {
    await repo.auth.signIn(LEA, DEMO_PASSWORD)
    const lea = await repo.student.startAttempt(STAT)
    const [q1] = (await repo.student.test(STAT))!.questions
    await repo.student.saveAnswer(lea.id, q1.id, 'Léa’s answer')

    await repo.auth.signIn(YANIS, DEMO_PASSWORD)
    const test = (await repo.student.test(STAT))!
    expect(test.attempt).toBeNull()
    expect(test.answers).toEqual({})
  })

  it('keeps the raw results away from students', async () => {
    await repo.auth.signIn(LEA, DEMO_PASSWORD)
    expect(await codeOf(() => repo.teacher.rawResults(STAT))).toBe('NOT_AUTHORISED')
    expect(await codeOf(() => repo.teacher.modules())).toBe('NOT_AUTHORISED')
  })
})

describe('what the teacher reads', () => {
  it('lists every student of the attached classes and what they answered', async () => {
    await repo.auth.signIn(LEA, DEMO_PASSWORD)
    const attempt = await repo.student.startAttempt(STAT)
    const questions = (await repo.student.test(STAT))!.questions
    await repo.student.saveAnswer(attempt.id, questions[0].id, 'Des étalements différents')
    await repo.student.saveAnswer(attempt.id, questions[2].id, 'Un niveau de satisfaction')
    await repo.student.handIn(attempt.id)

    await repo.auth.signIn(MASTER, DEMO_PASSWORD)
    const raw = await repo.teacher.rawResults(STAT)

    expect(raw.students).toHaveLength(5) // the whole class, including those who did nothing
    expect(raw.questions).toHaveLength(4)
    expect(raw.answers).toHaveLength(4) // one row per question for the one student who took it

    const lea = raw.answers.filter((a) => a.studentName === 'Léa Fontaine')
    expect(lea.find((a) => a.questionPosition === 1)?.response).toBe('Des étalements différents')
    expect(lea.find((a) => a.questionPosition === 2)?.response).toBe('') // left blank
    expect(lea.every((a) => a.submittedAt !== null)).toBe(true)
  })

  it('counts hand-ins per module', async () => {
    await repo.auth.signIn(LEA, DEMO_PASSWORD)
    const attempt = await repo.student.startAttempt(STAT)
    await repo.student.handIn(attempt.id)

    await repo.auth.signIn(MASTER, DEMO_PASSWORD)
    const modules = await repo.teacher.modules()
    const stat = modules.find((m) => m.id === STAT)!
    expect(stat.studentCount).toBe(5)
    expect(stat.handedIn).toBe(1)
    expect(stat.testStatus).toBe('published')
  })
})

describe('the demo survives a refresh', () => {
  it('reloads the session and the answers when persistence is on', async () => {
    const first = createFakeRepo(undefined, { persist: true })
    await first.auth.signIn(LEA, DEMO_PASSWORD)
    const attempt = await first.student.startAttempt(STAT)
    const [q1] = (await first.student.test(STAT))!.questions
    await first.student.saveAnswer(attempt.id, q1.id, 'written before the refresh')

    // A new tab, a reload, a phone that went to sleep: same browser, same demo.
    const second = createFakeRepo(undefined, { persist: true })
    expect((await second.auth.current())?.email).toBe(LEA)
    expect((await second.student.test(STAT))!.answers[q1.id]).toBe('written before the refresh')
  })

  it('keeps tests isolated: without persistence nothing is remembered', async () => {
    const isolated = createFakeRepo()
    expect(await isolated.auth.current()).toBeNull()
  })
})

describe('choosing a new password', () => {
  it('sets a new password for whoever the reset link signed in', async () => {
    await repo.auth.signIn(LEA, DEMO_PASSWORD)
    await repo.auth.updatePassword('a-brand-new-password')
    await repo.auth.signOut()

    expect(await codeOf(() => repo.auth.signIn(LEA, DEMO_PASSWORD))).toBe('BAD_CREDENTIALS')
    expect((await repo.auth.signIn(LEA, 'a-brand-new-password')).email).toBe(LEA)
  })

  it('refuses when nobody is signed in — the link expired or was used', async () => {
    expect(await codeOf(() => repo.auth.updatePassword('a-brand-new-password'))).toBe('RESET_LINK_INVALID')
  })
})
