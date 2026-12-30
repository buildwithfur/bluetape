import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { authErrorMessage } from './authErrors';

/** Runs one step of a sign-in form at a time and keeps the message to show. */
export function useAuthStep() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** The step returns a message when it could not finish. */
  const run = async (step: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      setError(await step());
    } catch (cause) {
      setError(authErrorMessage(cause, t));
    } finally {
      setBusy(false);
    }
  };

  /** Turns the result of a Clerk call into a message, or null when it worked. */
  const failure = (result: { error: unknown }) =>
    result.error ? authErrorMessage(result.error, t) : null;

  return { busy, error, run, failure, clearError: () => setError(null) };
}
