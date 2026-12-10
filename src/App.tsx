import { BrowserRouter } from 'react-router'
import { AppRoutes } from './app/AppRoutes'
import { ErrorBoundary } from './app/ErrorBoundary'
import { SessionProvider } from './app/session'
import { repo } from './data'

function App() {
  return (
    <BrowserRouter>
      <SessionProvider repo={repo}>
        <ErrorBoundary>
          <AppRoutes />
        </ErrorBoundary>
      </SessionProvider>
    </BrowserRouter>
  )
}

export default App
