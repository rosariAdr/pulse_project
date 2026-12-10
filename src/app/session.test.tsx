import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { createFakeRepo } from '../data/fakeRepo'
import { PulseError } from '../data/types'
import { AppRoutes } from './AppRoutes'
import { SessionProvider } from './session'

describe('opening Pulse while it cannot be reached', () => {
  it('offers to try again instead of sending the student to the door', async () => {
    const fake = createFakeRepo()
    const current = vi.fn().mockRejectedValueOnce(new PulseError('OFFLINE')).mockResolvedValue(null)
    render(
      <SessionProvider repo={{ ...fake, auth: { ...fake.auth, current } }}>
        <MemoryRouter>
          <AppRoutes />
        </MemoryRouter>
      </SessionProvider>,
    )

    expect(await screen.findByRole('alert')).toHaveTextContent('could not be reached')
    expect(screen.queryByRole('heading', { name: /^sign in$/i })).not.toBeInTheDocument()

    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: /^sign in$/i })).toBeInTheDocument()
  })
})
