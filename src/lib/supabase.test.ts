import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchWithTimeout } from './supabase'

afterEach(() => vi.unstubAllGlobals())

describe('fetchWithTimeout', () => {
  it('gives every request a deadline', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('{}'))
    vi.stubGlobal('fetch', fetch)
    await fetchWithTimeout('https://project.example/rest/v1/answers', { method: 'POST' })
    expect(fetch.mock.calls[0][1]).toMatchObject({ method: 'POST', signal: expect.any(AbortSignal) })
  })

  it('keeps a signal the caller already gave', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('{}'))
    vi.stubGlobal('fetch', fetch)
    const own = new AbortController().signal
    await fetchWithTimeout('https://project.example/auth/v1/user', { signal: own })
    expect(fetch.mock.calls[0][1].signal).toBe(own)
  })
})
