import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchWithTimeout, landEmailLinksOnPasswordScreen } from './supabase'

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

describe('landEmailLinksOnPasswordScreen', () => {
  const at = (url: string) => {
    history.replaceState(null, '', url)
    return vi.spyOn(history, 'replaceState')
  }
  afterEach(() => {
    vi.restoreAllMocks()
    history.replaceState(null, '', '/')
  })

  it('sends an email link that lands on the root to the choose-password screen', () => {
    at('/#access_token=abc&type=signup')
    landEmailLinksOnPasswordScreen()
    expect(location.pathname).toBe('/reset-password')
    expect(location.hash).toBe('#access_token=abc&type=signup')
  })

  it('sends an email link that lands on any other page there too', () => {
    at('/modules#refresh_token=x&access_token=abc&type=recovery')
    landEmailLinksOnPasswordScreen()
    expect(location.pathname).toBe('/reset-password')
    expect(location.hash).toBe('#refresh_token=x&access_token=abc&type=recovery')
  })

  it('leaves a link already on the choose-password screen alone', () => {
    const spy = at('/reset-password#access_token=abc')
    landEmailLinksOnPasswordScreen()
    expect(spy).not.toHaveBeenCalled()
  })

  it('leaves an ordinary page alone', () => {
    const spy = at('/modules')
    landEmailLinksOnPasswordScreen()
    history.replaceState(null, '', '/#error=access_denied&error_description=x')
    spy.mockClear()
    landEmailLinksOnPasswordScreen()
    expect(spy).not.toHaveBeenCalled()
    expect(location.pathname).toBe('/')
  })
})
