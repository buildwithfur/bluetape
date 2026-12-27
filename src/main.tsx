import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ClerkProvider } from '@clerk/clerk-react'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import './i18n'
import App from './App.tsx'
import { queryClient } from '@/data/queryClient'

const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as
  | string
  | undefined

const root = createRoot(document.getElementById('root')!)

if (!publishableKey) {
  root.render(
    <div className="min-h-screen flex items-center justify-center p-8">
      <div className="max-w-md text-center">
        <img
          src="/bluetape-mark.png"
          alt=""
          aria-hidden="true"
          className="mx-auto size-24 object-contain"
        />
        <h1 className="mt-6 text-2xl font-semibold text-ink">
          Authentication is not configured
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-text-secondary">
          Set <code className="mono-sm">VITE_CLERK_PUBLISHABLE_KEY</code> in the
          web environment, then reload.
        </p>
      </div>
    </div>,
  )
} else {
  root.render(
    <StrictMode>
      <ClerkProvider publishableKey={publishableKey} afterSignOutUrl="/login">
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </QueryClientProvider>
      </ClerkProvider>
    </StrictMode>,
  )
}
