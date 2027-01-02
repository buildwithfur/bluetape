import { useAuth, useClerk } from '@clerk/clerk-react'
import { queryClient } from '@/data/queryClient'

/**
 * Small compatibility wrapper around Clerk so the app shell and screens do not
 * import Clerk directly. This mirrors the shape the old Convex auth provider
 * exposed (`isLoading`, `isAuthenticated`, `signOut`).
 */
export function useSession() {
  const { isLoaded, isSignedIn } = useAuth()
  return {
    isLoading: !isLoaded,
    isAuthenticated: Boolean(isSignedIn),
  }
}

export function useAuthActions() {
  const { signOut } = useClerk()
  return {
    async signOut() {
      await signOut({ redirectUrl: '/login' })
      queryClient.clear()
    },
  }
}
