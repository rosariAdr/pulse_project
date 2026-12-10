import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Self-hosted fonts (no request to Google: GDPR)
import '@fontsource-variable/source-serif-4/opsz.css'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-500.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import '@fontsource/ibm-plex-sans/latin-700.css'
import '@fontsource/ibm-plex-sans/latin-ext-400.css'
import '@fontsource/ibm-plex-sans/latin-ext-500.css'
import '@fontsource/ibm-plex-sans/latin-ext-600.css'
import '@fontsource/ibm-plex-sans/latin-ext-700.css'
import './index.css'
import App from './App.tsx'
import { ThemeProvider } from './ui/pulse-ui-kit/react'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider initial="hybrid">
      <App />
    </ThemeProvider>
  </StrictMode>,
)
