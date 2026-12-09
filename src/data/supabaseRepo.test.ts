import { AuthApiError, AuthRetryableFetchError, AuthSessionMissingError, type SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { createSupabaseRepo } from './supabaseRepo'
import { PulseError } from './types'

/**
 * Only the answers the local stack cannot give: email confirmation is off in
 * supabase/config.toml and on pulse-dev, and may be turned on in prod (decided
 * before the first class). The client is a stand-in for what Supabase Auth
 * returns when it is on. The rest of the Supabase repository is proven by the
 * integration layer (Task 6 of the v0-finish plan), not here.
 */
type SignUpAnswer = {
  data: { user: { id: string } | null; session: { access_token: string } | null }
  error: { message: string; status?: number } | null
}

function clientWhoseSignUpReturns(answer: SignUpAnswer) {
  return {
    auth: {
      signUp: async () => answer,
      // Without a session nobody is signed in.
      getUser: async () => ({ data: { user: null }, error: null }),
    },
  } as unknown as SupabaseClient
}

const codeOf = async (run: () => Promise<unknown>) => {
  try {
    await run()
    return 'no-error'
  } catch (e) {
    return e instanceof PulseError ? e.code : 'not-a-pulse-error'
  }
}

describe('claiming a profile on a project with email confirmation on', () => {
  it('asks the student to check their inbox when the account exists but no session follows', async () => {
    const repo = createSupabaseRepo(
      clientWhoseSignUpReturns({ data: { user: { id: 'new-user' }, session: null }, error: null }),
    )

    expect(await codeOf(() => repo.auth.claimProfile('a.benkirane@idrac.example', 'a-good-password'))).toBe(
      'CHECK_INBOX',
    )
  })

  it('still says NO_PROFILE when the database refuses the email', async () => {
    // The PULSE_NO_PROFILE trigger surfaces through Auth as a generic message.
    const repo = createSupabaseRepo(
      clientWhoseSignUpReturns({
        data: { user: null, session: null },
        error: { message: 'Database error saving new user', status: 500 },
      }),
    )

    expect(await codeOf(() => repo.auth.claimProfile('stranger@nowhere.example', 'a-good-password'))).toBe(
      'NO_PROFILE',
    )
  })
})

/**
 * What a student reads when Supabase Auth or the network says no (PU-06). On
 * the test day, 25 phones share the school's IP address and its wifi: a rate
 * limit, an unconfirmed address or a cut must each say what to do, never "wrong
 * password", "no profile" or "already handed in". The errors below are the
 * ones supabase-js returns; the client around them is a stand-in.
 */
const STUDENT_ROW = { id: 'profile-1', full_name: 'Student (fictional)', email: 'student@school.example' }

type Returned = { data: unknown; error: unknown }

function clientThatAnswers(answers: {
  signIn?: Returned
  signUp?: Returned
  getUser?: Returned
  rpc?: Returned
  /** The read of this table that comes after `after` successful ones never reaches the server. */
  cutOn?: { table: string; after?: number }
}) {
  const reads: Record<string, number> = {}
  const table = (name: string, rows: unknown) => {
    reads[name] = (reads[name] ?? 0) + 1
    const cut = answers.cutOn?.table === name && reads[name] > (answers.cutOn.after ?? 0)
    const answer = cut ? databaseCut('TypeError: Failed to fetch') : { data: rows, error: null }
    const query = {
      select: () => query,
      eq: () => query,
      in: () => query,
      maybeSingle: async () => (cut ? answer : { data: null, error: null }),
      single: async () => (cut ? answer : { data: null, error: null }),
      then: (resolve: (r: Returned) => unknown) => Promise.resolve(answer).then(resolve),
    }
    return query
  }
  return {
    auth: {
      signInWithPassword: async () => answers.signIn ?? { data: { session: {} }, error: null },
      signUp: async () => answers.signUp ?? { data: { session: {} }, error: null },
      getUser: async () => answers.getUser ?? { data: { user: { id: 'user-1' } }, error: null },
    },
    // A signed-in student: no staff row, one profile.
    from: (name: string) => table(name, name === 'student_profiles' ? [STUDENT_ROW] : null),
    rpc: async () => answers.rpc ?? { data: '2026-11-19T09:20:00Z', error: null },
  } as unknown as SupabaseClient
}

const authRefusal = (message: string, status: number, code: string) => ({
  data: { user: null, session: null },
  error: new AuthApiError(message, status, code),
})
const authCut = { data: { user: null, session: null }, error: new AuthRetryableFetchError('Failed to fetch', 0) }
// How postgrest-js reports a request that never reached the server, per browser and Node.
const cutMessages = [
  'TypeError: Failed to fetch',
  'TypeError: NetworkError when attempting to fetch resource.',
  'TypeError: Load failed',
  'TypeError: fetch failed',
  'TimeoutError: signal timed out', // Chrome, when AbortSignal.timeout fires
  'TimeoutError: The operation timed out.', // Firefox, Safari
]
const databaseCut = (message: string) => ({ data: null, error: { message, details: '', hint: '', code: '' } })

describe('signing in when Supabase Auth refuses', () => {
  it('asks to open the confirmation link when the address is not confirmed yet', async () => {
    const repo = createSupabaseRepo(
      clientThatAnswers({ signIn: authRefusal('Email not confirmed', 400, 'email_not_confirmed') }),
    )
    expect(await codeOf(() => repo.auth.signIn('student@school.example', 'a-good-password'))).toBe(
      'EMAIL_NOT_CONFIRMED',
    )
  })

  it('asks to wait when too many sign-ins come from the same network', async () => {
    const repo = createSupabaseRepo(
      clientThatAnswers({ signIn: authRefusal('Request rate limit reached', 429, 'over_request_rate_limit') }),
    )
    expect(await codeOf(() => repo.auth.signIn('student@school.example', 'a-good-password'))).toBe('RATE_LIMITED')
  })

  it('says the connection failed when the request never reached Supabase', async () => {
    const repo = createSupabaseRepo(clientThatAnswers({ signIn: authCut }))
    expect(await codeOf(() => repo.auth.signIn('student@school.example', 'a-good-password'))).toBe('OFFLINE')
  })

  it('still says the email and password do not match when they do not', async () => {
    const repo = createSupabaseRepo(
      clientThatAnswers({ signIn: authRefusal('Invalid login credentials', 400, 'invalid_credentials') }),
    )
    expect(await codeOf(() => repo.auth.signIn('student@school.example', 'a-wrong-password'))).toBe(
      'BAD_CREDENTIALS',
    )
  })

  it('does not blame the password for an error it cannot read', async () => {
    const repo = createSupabaseRepo(
      clientThatAnswers({ signIn: authRefusal('Database error querying schema', 500, 'unexpected_failure') }),
    )
    expect(await codeOf(() => repo.auth.signIn('student@school.example', 'a-good-password'))).toBe('UNKNOWN')
  })
})

describe('creating the password when Supabase Auth refuses', () => {
  it('asks to wait rather than saying the profile does not exist', async () => {
    const repo = createSupabaseRepo(
      clientThatAnswers({ signUp: authRefusal('Email rate limit exceeded', 429, 'over_email_send_rate_limit') }),
    )
    expect(await codeOf(() => repo.auth.claimProfile('student@school.example', 'a-good-password'))).toBe(
      'RATE_LIMITED',
    )
  })

  it('says the connection failed rather than saying the profile does not exist', async () => {
    const repo = createSupabaseRepo(clientThatAnswers({ signUp: authCut }))
    expect(await codeOf(() => repo.auth.claimProfile('student@school.example', 'a-good-password'))).toBe('OFFLINE')
  })

  it('says NO_PROFILE when the database trigger refuses an unknown email', async () => {
    // The PULSE_NO_PROFILE trigger makes GoTrue answer HTTP 500 "Database error
    // saving new user". auth-js 2.116 files every 5xx as an AuthRetryableFetchError
    // (lib/fetch.js, NETWORK_ERROR_CODES), with the status kept: an answer from
    // the server, not a cut. This is what the CI `database` job received.
    const refused = {
      data: { user: null, session: null },
      error: new AuthRetryableFetchError('Database error saving new user', 500),
    }
    const repo = createSupabaseRepo(clientThatAnswers({ signUp: refused }))
    expect(await codeOf(() => repo.auth.claimProfile('stranger@nowhere.example', 'a-good-password'))).toBe(
      'NO_PROFILE',
    )
  })

  it('still says the connection failed when a gateway answers instead of Supabase', async () => {
    // 502, 503, 504 and the Cloudflare 52x: the project could not be reached.
    for (const status of [502, 503, 504, 522]) {
      const gateway = { data: { user: null, session: null }, error: new AuthRetryableFetchError('Bad Gateway', status) }
      const repo = createSupabaseRepo(clientThatAnswers({ signUp: gateway }))
      expect(await codeOf(() => repo.auth.claimProfile('student@school.example', 'a-good-password'))).toBe('OFFLINE')
    }
  })
})

describe('the test day, when the connection drops', () => {
  it.each(cutMessages)('says a hand-in did not go through on a cut (%s)', async (message) => {
    const repo = createSupabaseRepo(clientThatAnswers({ rpc: databaseCut(message) }))
    expect(await codeOf(() => repo.student.handIn('attempt-1'))).toBe('OFFLINE')
  })

  it('does not call an error it cannot read "already handed in"', async () => {
    const repo = createSupabaseRepo(
      clientThatAnswers({ rpc: { data: null, error: { message: 'PULSE_NOT_FOUND: no such attempt', code: 'P0001' } } }),
    )
    expect(await codeOf(() => repo.student.handIn('attempt-1'))).toBe('UNKNOWN')
  })

  it('still says "already handed in" when the database says so', async () => {
    const closed = { message: 'PULSE_ATTEMPT_CLOSED: you have already handed this test in', code: 'P0001' }
    const repo = createSupabaseRepo(clientThatAnswers({ rpc: { data: null, error: closed } }))
    expect(await codeOf(() => repo.student.handIn('attempt-1'))).toBe('ATTEMPT_CLOSED')
  })

  it('says the connection failed when the cut comes while checking who is signed in', async () => {
    const repo = createSupabaseRepo(clientThatAnswers({ getUser: authCut }))
    expect(await codeOf(() => repo.student.modules())).toBe('OFFLINE')
  })

  it.each(cutMessages)('tells a failed save from a refusal on a cut (%s)', async (message) => {
    const repo = createSupabaseRepo(clientThatAnswers({ rpc: databaseCut(message) }))
    expect(await codeOf(() => repo.student.saveAnswer('attempt-1', 'question-1', 'An answer'))).toBe('OFFLINE')
  })

  it('says the connection failed rather than "this test is not open"', async () => {
    const repo = createSupabaseRepo(clientThatAnswers({ cutOn: { table: 'tests' } }))
    expect(await codeOf(() => repo.student.test('module-1'))).toBe('OFFLINE')
  })

  it('says the connection failed rather than showing no module at all', async () => {
    // The first read of the profiles is who is signed in; the second, their classes.
    const repo = createSupabaseRepo(clientThatAnswers({ cutOn: { table: 'student_profiles', after: 1 } }))
    expect(await codeOf(() => repo.student.modules())).toBe('OFFLINE')
  })

  it('still treats nobody signed in as nobody signed in', async () => {
    const signedOut = { data: { user: null }, error: new AuthSessionMissingError() }
    const repo = createSupabaseRepo(clientThatAnswers({ getUser: signedOut }))
    expect(await repo.auth.current()).toBeNull()
    expect(await codeOf(() => repo.student.modules())).toBe('NOT_AUTHORISED')
  })
})

describe('the owner of the mailbox sets the password (D1)', () => {
  it('sends the confirmation link to the choose-password screen', async () => {
    let options: unknown
    const client = {
      auth: {
        signUp: async (args: { options?: unknown }) => {
          options = args.options
          return { data: { user: { id: 'new-user' }, session: null }, error: null }
        },
        getUser: async () => ({ data: { user: null }, error: null }),
      },
    } as unknown as SupabaseClient
    await codeOf(() => createSupabaseRepo(client).auth.claimProfile('a.benkirane@idrac.example', 'a-good-password'))
    expect(options).toEqual({ emailRedirectTo: `${globalThis.location.origin}/reset-password` })
  })

  function clientForPassword(updateError: unknown, signOutError: unknown = null) {
    const calls: unknown[] = []
    const client = {
      auth: {
        updateUser: async () => (calls.push('updateUser'), { data: { user: null }, error: updateError }),
        signOut: async (opts: unknown) => (calls.push(['signOut', opts]), { error: signOutError }),
      },
    } as unknown as SupabaseClient
    return { repo: createSupabaseRepo(client), calls }
  }

  it('signs every other session out once the password is set', async () => {
    const { repo, calls } = clientForPassword(null)
    await repo.auth.updatePassword('a-good-password')
    expect(calls).toEqual(['updateUser', ['signOut', { scope: 'others' }]])
  })

  it('accepts the password the account already has — typed at the door, then again here', async () => {
    const same = new AuthApiError('New password should be different from the old password.', 422, 'same_password')
    const { repo, calls } = clientForPassword(same)
    await expect(repo.auth.updatePassword('a-good-password')).resolves.toBeUndefined()
    expect(calls).toContainEqual(['signOut', { scope: 'others' }])
  })

  it('says the connection failed when the other sessions could not be signed out', async () => {
    const { repo } = clientForPassword(null, new AuthRetryableFetchError('Failed to fetch', 0))
    expect(await codeOf(() => repo.auth.updatePassword('a-good-password'))).toBe('OFFLINE')
  })
})

describe('saving and handing in, on the test day', () => {
  function recordingClient() {
    const calls: string[] = []
    const query = { select: () => query, eq: () => query, single: async () => ({ data: null, error: null }) }
    const client = {
      auth: { getUser: async () => (calls.push('getUser'), { data: { user: { id: 'user-1' } }, error: null }) },
      from: (name: string) => (calls.push(`from:${name}`), query),
      rpc: async (fn: string) => (calls.push(`rpc:${fn}`), { data: '2026-11-19T09:20:00Z', error: null }),
    } as unknown as SupabaseClient
    return { repo: createSupabaseRepo(client), calls }
  }

  it('saves an answer in one call — the database function checks who is calling', async () => {
    const { repo, calls } = recordingClient()
    await repo.student.saveAnswer('attempt-1', 'question-1', 'An answer')
    expect(calls).toEqual(['rpc:save_answer'])
  })

  it('hands in without asking who is signed in first', async () => {
    const { repo, calls } = recordingClient()
    await repo.student.handIn('attempt-1')
    expect(calls).toEqual(['rpc:hand_in_attempt', 'from:attempts'])
  })
})

/**
 * A stand-in that answers each table with fixed rows (a list, or one row),
 * records inserts, and cuts every read of one table.
 */
function clientWithTables(rows: Record<string, unknown>, options: { cut?: string; insertError?: unknown } = {}) {
  const inserts: Record<string, unknown> = {}
  const from = (name: string) => {
    const value = rows[name] ?? null
    const answer = options.cut === name ? databaseCut('TypeError: Failed to fetch') : { data: value, error: null }
    const one = options.cut === name ? answer : { data: Array.isArray(value) ? (value[0] ?? null) : value, error: null }
    const query: Record<string, unknown> = {}
    for (const step of ['select', 'eq', 'neq', 'in', 'not', 'order', 'limit', 'range', 'update', 'delete']) {
      query[step] = () => query
    }
    query.insert = (row: object) => {
      inserts[name] = row
      const result = options.insertError ? { data: null, error: options.insertError } : { data: { id: 'new', ...row }, error: null }
      return { select: () => ({ single: async () => result }) }
    }
    query.maybeSingle = async () => one
    query.single = async () => one
    query.then = (resolve: (r: unknown) => unknown) => Promise.resolve(answer).then(resolve)
    return query
  }
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }) },
    from,
    rpc: async () => ({ data: null, error: null }),
  } as unknown as SupabaseClient
  return { client, inserts }
}

const MASTER = { id: 'staff-1', display_name: 'Master (fictional)', email: 'master@pulse.example' }

describe('writing the questions of a draft', () => {
  const question = { kind: 'short' as const, prompt: 'After a removal', options: null, skill: null }

  it('numbers a new question after the highest one, gaps included', async () => {
    // Positions 1 and 3 are left: question 2 was removed.
    const { client, inserts } = clientWithTables({ staff_accounts: MASTER, test_questions: [{ position: 3 }] })
    await createSupabaseRepo(client).teacher.addQuestion('test-1', question)
    expect(inserts.test_questions).toMatchObject({ position: 4 })
  })

  it('never calls a clash between questions "already started"', async () => {
    const clash = { message: 'duplicate key value violates unique constraint', code: '23505', details: '', hint: '' }
    const { client } = clientWithTables({ staff_accounts: MASTER, test_questions: [{ position: 3 }] }, { insertError: clash })
    expect(await codeOf(() => createSupabaseRepo(client).teacher.addQuestion('test-1', question))).not.toBe('ATTEMPT_EXISTS')
  })
})

describe('a read that fails is said, never shown as empty', () => {
  const STUDENT_TABLES = {
    student_profiles: [{ ...STUDENT_ROW, classes: { name: 'B1 · Groupe 2' } }],
    tests: { id: 'test-1', time_limit_minutes: 20 },
    modules: { title: 'Statistiques commerciales' },
    test_questions: [],
    attempts: { id: 'attempt-1', test_id: 'test-1', student_profile_id: 'profile-1', started_at: '2026-11-19T09:00:00Z', submitted_at: null },
  }

  it('says the connection failed rather than reopening a test with no saved answers', async () => {
    const { client } = clientWithTables(STUDENT_TABLES, { cut: 'answers' })
    expect(await codeOf(() => createSupabaseRepo(client).student.test('module-1'))).toBe('OFFLINE')
  })

  it('says the connection failed rather than a test without questions', async () => {
    const { client } = clientWithTables(STUDENT_TABLES, { cut: 'test_questions' })
    expect(await codeOf(() => createSupabaseRepo(client).student.test('module-1'))).toBe('OFFLINE')
  })

  it('says the connection failed rather than "not handed in" for everyone', async () => {
    const { client } = clientWithTables(
      {
        staff_accounts: MASTER,
        modules: { id: 'module-1', title: 'Statistiques commerciales' },
        tests: [{ id: 'test-1', status: 'published', version: 1 }],
        test_questions: [],
        student_profiles: [],
      },
      { cut: 'attempts' },
    )
    expect(await codeOf(() => createSupabaseRepo(client).teacher.rawResults('module-1'))).toBe('OFFLINE')
  })
})

describe('asking for a reset link', () => {
  const clientWhoseResetReturns = (error: unknown) =>
    ({ auth: { resetPasswordForEmail: async () => ({ data: {}, error }) } }) as unknown as SupabaseClient

  it('says so when too many requests come from the network', async () => {
    const limited = new AuthApiError('Email rate limit exceeded', 429, 'over_email_send_rate_limit')
    const repo = createSupabaseRepo(clientWhoseResetReturns(limited))
    expect(await codeOf(() => repo.auth.requestPasswordReset('student@school.example'))).toBe('RATE_LIMITED')
  })

  it('says the connection failed when the request never left', async () => {
    const repo = createSupabaseRepo(clientWhoseResetReturns(new AuthRetryableFetchError('Failed to fetch', 0)))
    expect(await codeOf(() => repo.auth.requestPasswordReset('student@school.example'))).toBe('OFFLINE')
  })

  it('still says nothing about whether the email exists', async () => {
    const repo = createSupabaseRepo(clientWhoseResetReturns(null))
    await expect(repo.auth.requestPasswordReset('stranger@nowhere.example')).resolves.toBeUndefined()
  })
})

describe('a reset link that has expired, on the choose-password screen', () => {
  it('says the link is invalid and signs nobody out', async () => {
    const calls: string[] = []
    const client = {
      auth: {
        updateUser: async () => ({ data: { user: null }, error: new AuthSessionMissingError() }),
        signOut: async () => (calls.push('signOut'), { error: null }),
      },
    } as unknown as SupabaseClient
    expect(await codeOf(() => createSupabaseRepo(client).auth.updatePassword('a-good-password'))).toBe('RESET_LINK_INVALID')
    expect(calls).toEqual([])
  })
})

describe('starting the test twice', () => {
  it('says the attempt exists when the database refuses a second one', async () => {
    const clash = { message: 'duplicate key value violates unique constraint', code: '23505', details: '', hint: '' }
    const { client } = clientWithTables(
      { student_profiles: [{ ...STUDENT_ROW, classes: { name: 'B1' } }], tests: { id: 'test-1', time_limit_minutes: 30 } },
      { insertError: clash },
    )
    expect(await codeOf(() => createSupabaseRepo(client).student.startAttempt('module-1'))).toBe('ATTEMPT_EXISTS')
  })
})
