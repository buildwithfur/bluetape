import { Redirect, useRouter } from 'expo-router';
import { useEffect } from 'react';

/**
 * Google sign-in returns to the app through `bluetape://sso-callback`, which
 * Android also opens as a screen. The welcome screen underneath is still
 * finishing the sign-in, so go straight back to it.
 */
export default function SsoCallbackScreen() {
  const router = useRouter();
  const canGoBack = router.canGoBack();

  useEffect(() => {
    if (canGoBack) router.back();
  }, [canGoBack, router]);

  // Android can close the app while the browser is open; then nothing is underneath.
  return canGoBack ? null : <Redirect href="/sign-in" />;
}
