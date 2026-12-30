import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';

/** Goes to the app, closing what was opened over it. A redirect would open it a second time. */
export function GoHome() {
  const router = useRouter();
  useFocusEffect(useCallback(() => router.dismissTo('/'), [router]));
  return null;
}
