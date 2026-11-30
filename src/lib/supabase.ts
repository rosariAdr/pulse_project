import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const REQUEST_TIMEOUT_MS = 15_000

// A request that never answers would freeze the hand-in; after 15 s it fails as a cut and the student can retry.
export const fetchWithTimeout: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS) })

// Null until the EU Supabase project exists and .env.local is filled in.
export const supabase = url && anonKey ? createClient(url, anonKey, { global: { fetch: fetchWithTimeout } }) : null
