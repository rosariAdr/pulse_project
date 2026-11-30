import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { PulseRepo } from '../data/repo'
import { PulseError, type Viewer } from '../data/types'
import { en, messageForError } from '../i18n/en'

/**
 * Who is signed in, for the whole app. The repo is passed in rather than
 * imported, so tests and the preview can run on the in-memory implementation.
 */
type SessionValue = {
  repo: PulseRepo
  viewer: Viewer | null
  /** True until the first read of the current session has finished. */
  loading: boolean
  /** Why the first read failed (Pulse could not be reached, say), or null. */
  error: string | null
  /** Clears the error and reads the session again. */
  retry: () => void
  signIn: (email: string, password: string) => Promise<Viewer>
  claimProfile: (email: string, password: string) => Promise<Viewer>
  signOut: () => Promise<void>
}

const SessionContext = createContext<SessionValue | null>(null)

export function SessionProvider({ repo, children }: { repo: PulseRepo; children: ReactNode }) {
  const [viewer, setViewer] = useState<Viewer | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  const retry = useCallback(() => {
    setError(null)
    setLoading(true)
    setAttempt((n) => n + 1)
  }, [])

  useEffect(() => {
    let cancelled = false
    repo.auth
      .current()
      .then((v) => {
        if (!cancelled) setViewer(v)
      })
      // A failed read is not a signed-out visitor: say so, and keep the viewer.
      .catch((e) => {
        if (!cancelled) setError(e instanceof PulseError ? messageForError(e.code) : en.common.error)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [repo, attempt])

  const signIn = useCallback(
    async (email: string, password: string) => {
      const v = await repo.auth.signIn(email, password)
      setViewer(v)
      return v
    },
    [repo],
  )

  const claimProfile = useCallback(
    async (email: string, password: string) => {
      const v = await repo.auth.claimProfile(email, password)
      setViewer(v)
      return v
    },
    [repo],
  )

  const signOut = useCallback(async () => {
    await repo.auth.signOut()
    setViewer(null)
  }, [repo])

  const value = useMemo<SessionValue>(
    () => ({ repo, viewer, loading, error, retry, signIn, claimProfile, signOut }),
    [repo, viewer, loading, error, retry, signIn, claimProfile, signOut],
  )

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession() {
  const value = useContext(SessionContext)
  if (!value) throw new Error('useSession must be used inside a SessionProvider')
  return value
}
