import { MIN_PASSWORD_LENGTH } from '@bluetape/core/contracts';
import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-crypto', () => ({
  getRandomValues: (bytes: Uint8Array<ArrayBuffer>) => crypto.getRandomValues(bytes),
}));

const { newPassword, WORDS } = await import('./password');

describe('made passwords', () => {
  it('picks every word equally often', () => {
    expect(WORDS).toHaveLength(256);
    expect(new Set(WORDS).size).toBe(256);
  });

  it('is always long enough', () => {
    const shortest = Math.min(...WORDS.map((word) => word.length));
    expect(3 * shortest + '---10'.length).toBeGreaterThanOrEqual(MIN_PASSWORD_LENGTH);
    expect(newPassword()).toMatch(/^[a-z]+-[a-z]+-[a-z]+-\d\d$/);
  });
});
