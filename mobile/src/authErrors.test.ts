import { describe, expect, it, vi } from 'vitest';

vi.mock('@clerk/expo', () => ({ isClerkAPIResponseError: () => false }));
const { authErrorMessage } = await import('./authErrors');
const t = ((key: string) => key) as unknown as Parameters<typeof authErrorMessage>[1];

describe('authErrorMessage', () => {
  it('keeps why something typed was refused', () => {
    const error = { code: 'form_password_pwned', longMessage: 'Use another password.' };
    expect(authErrorMessage(error, t)).toBe('Use another password.');
  });
  it('never shows what is written for developers', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = { code: 'invalid_url_scheme', longMessage: 'The current redirect url passed in' };
    expect(authErrorMessage(error, t)).toBe('login.failed');
    expect(authErrorMessage(new Error('undefined is not a function'), t)).toBe('login.failed');
    warn.mockRestore();
  });
});
