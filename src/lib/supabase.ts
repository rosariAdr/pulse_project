import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const REQUEST_TIMEOUT_MS = 15_000

// A request that never answers would freeze the hand-in; each attempt gives up after 15 s and fails as a cut (a read may be retried a few times first), so the student can try again.
export const fetchWithTimeout: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS) })

// Whoever requests an email link chooses where it lands and what precedes the server's part, so every such link goes to the choose-password screen carrying only the server's part of the hash (the last one); auth-js lets a query token win over the hash, so no query survives (D1).
export function landEmailLinksOnPasswordScreen(loc: Location | undefined = globalThis.location, hist: History | undefined = globalThis.history): void {
  if (!loc || !hist) return
  const tail = loc.hash.slice(Math.max(0, loc.hash.lastIndexOf('#')))
  const inHash = /(^#|&)access_token=/.test(tail)
  if (!inHash && !new URLSearchParams(loc.search).has('access_token')) return
  const to = `/reset-password${inHash ? tail : ''}`
  if (`${loc.pathname}${loc.search}${loc.hash}` !== to) hist.replaceState(null, '', to)
}

landEmailLinksOnPasswordScreen()

// Null until the EU Supabase project exists and .env.local is filled in.
export const supabase = url && anonKey ? createClient(url, anonKey, { global: { fetch: fetchWithTimeout } }) : null
