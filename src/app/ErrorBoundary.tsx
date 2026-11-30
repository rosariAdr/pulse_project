import { Component, type ReactNode } from 'react'
import { en } from '../i18n/en'
import { Button } from '../ui/pulse-ui-kit/react'

/** A screen that throws shows a message and a way out, never a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="grid min-h-screen place-items-center gap-4 p-6">
        <p className="pl-error" role="alert">{en.common.error}</p>
        <Button variant="primary" onClick={() => window.location.reload()}>{en.common.reload}</Button>
      </main>
    )
  }
}
