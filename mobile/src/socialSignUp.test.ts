import { describe, expect, it, vi } from 'vitest';
import { finishSocialSignUp, suggestUsername } from './socialSignUp';

const pending = (missingFields: string[]) => ({
  status: 'missing_requirements',
  missingFields,
  emailAddress: 'Dana.Lee+home@example.com',
  createdSessionId: null,
  update: vi.fn(async () => ({ ...pending([]), status: 'complete', createdSessionId: 'sess_1' })),
});

describe('suggestUsername', () => {
  it('uses the start of the email', () => {
    expect(suggestUsername('Dana.Lee+home@example.com', 0)).toBe('dana_lee_home_1000');
    expect(suggestUsername('dana@example.com', 0.9999)).toBe('dana_9999');
  });

  it('falls back when the email has no letters or is missing', () => {
    expect(suggestUsername('1234@example.com', 0)).toBe('user_1000');
    expect(suggestUsername(null, 0)).toBe('user_1000');
  });
});

describe('finishSocialSignUp', () => {
  it('fills in the username and returns the session', async () => {
    const signUp = pending(['username']);
    expect(await finishSocialSignUp(signUp)).toBe('sess_1');
    expect(signUp.update).toHaveBeenCalledOnce();
  });

  it('leaves a sign-up that needs anything else', async () => {
    const signUp = pending(['username', 'password']);
    expect(await finishSocialSignUp(signUp)).toBeNull();
    expect(signUp.update).not.toHaveBeenCalled();
  });
});
