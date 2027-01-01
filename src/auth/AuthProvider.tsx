import { useAuth, useClerk, useUser } from '@clerk/clerk-react'
import { queryClient } from '@/data/queryClient'

/**
 * Small compatibility wrapper around Clerk so the app shell and screens do not
 * import Clerk directly. This mirrors the shape the old Convex auth provider
 * exposed (`isLoading`, `isAuthenticated`, `signOut`).
 */
export function useSession() {
  const { isLoaded, isSignedIn } = useAuth()
  const { user } = useUser()
  return {
    isLoading: !isLoaded,
    isAuthenticated: Boolean(isSignedIn),
    /** From Google or Apple, for someone who signed up with them. */
    firstName: user?.firstName ?? null,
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
