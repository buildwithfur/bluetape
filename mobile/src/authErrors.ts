import { isClerkAPIResponseError } from '@clerk/expo';
import type { TFunction } from 'i18next';

const MESSAGE_KEYS: Record<string, string> = {
  network_error: 'common.offline',
  form_password_incorrect: 'auth.invalidCredentials',
  form_password_or_identifier_incorrect: 'auth.invalidCredentials',
  form_identifier_not_found: 'auth.accountNotFound',
  form_code_incorrect: 'login.invalidCode',
  verification_expired: 'login.invalidCode',
  verification_failed: 'login.invalidCode',
  too_many_requests: 'login.tooManyAttempts',
  user_locked: 'login.tooManyAttempts',
};

type ErrorDetail = { code?: string; message?: string; longMessage?: string };

/** Clerk returns some errors as the wrapper and others as the inner detail. */
function errorDetail(error: unknown): ErrorDetail | undefined {
  if (isClerkAPIResponseError(error)) return error.errors[0];
  return typeof error === 'object' && error !== null ? (error as ErrorDetail) : undefined;
}

export const authErrorCode = (error: unknown): string | undefined => errorDetail(error)?.code;

/**
 * Turns a Clerk error into text for the person signing in. Common cases are
 * translated. What is wrong with something typed, such as why a new password
 * was refused, keeps Clerk's own explanation; the rest is written for developers.
 */
export function authErrorMessage(error: unknown, t: TFunction): string {
  const { code, longMessage, message } = errorDetail(error) ?? {};
  const key = code ? MESSAGE_KEYS[code] : undefined;
  if (key) return t(key);
  if (code?.startsWith('form_')) return longMessage ?? message ?? t('login.error');
  console.warn('Sign-in failed', code, longMessage ?? message);
  return t('login.failed');
}
