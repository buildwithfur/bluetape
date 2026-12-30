import { QueryClient } from '@tanstack/react-query'

/**
 * One client for the whole web app. Freshness is handled per-hook with
 * `refetchInterval`; these defaults keep background tabs quiet and retries
 * bounded.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 2,
      refetchOnWindowFocus: true,
    },
    mutations: {
      retry: 0,
    },
  },
})
