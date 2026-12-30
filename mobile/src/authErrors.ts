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
 * translated; anything else keeps Clerk's own explanation, such as why a new
 * password was refused.
 */
export function authErrorMessage(error: unknown, t: TFunction): string {
  const detail = errorDetail(error);
  const key = detail?.code ? MESSAGE_KEYS[detail.code] : undefined;
  if (key) return t(key);
  return detail?.longMessage ?? detail?.message ?? t('login.error');
}
