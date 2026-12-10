import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const REQUEST_TIMEOUT_MS = 15_000

// A request that never answers would freeze the hand-in; each attempt gives up after 15 s and fails as a cut (a read may be retried a few times first), so the student can try again.
export const fetchWithTimeout: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS) })

// Whoever requests an email chooses where its link lands, so every email link is sent to the screen where the owner of the mailbox sets the password (D1).
export function landEmailLinksOnPasswordScreen(loc: Location | undefined = globalThis.location, hist: History | undefined = globalThis.history): void {
  if (!loc || !hist) return
  if (/(^#|&)access_token=/.test(loc.hash) && loc.pathname !== '/reset-password')
    hist.replaceState(null, '', `/reset-password${loc.search}${loc.hash}`)
}

landEmailLinksOnPasswordScreen()

// Null until the EU Supabase project exists and .env.local is filled in.
export const supabase = url && anonKey ? createClient(url, anonKey, { global: { fetch: fetchWithTimeout } }) : null
