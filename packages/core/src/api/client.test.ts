import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from './client.js';

const never = () => new Promise<never>(() => undefined);
const client = (options: { fetch?: typeof fetch; getToken?: () => Promise<string | null> }) =>
  createApiClient({
    baseUrl: 'https://api.test',
    mode: 'bearer',
    getToken: async () => 'token',
    ...options,
  });
const failed = { name: 'AppError', status: 0, code: 'network_error' };

describe('time limit', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it.each([
    ['the connection is dead', { fetch: never }],
    ['the sign-in token never comes', { fetch: vi.fn(), getToken: never }],
    [
      'the reply stops halfway',
      { fetch: async () => ({ status: 200, ok: true, text: never }) as unknown as Response },
    ],
  ])('fails when %s', async (_name, options) => {
    const result = expect(client(options).get('/recipes/1')).rejects.toMatchObject(failed);
    await vi.advanceTimersByTimeAsync(20_000);
    await result;
  });

  it('lets a slow call have longer, then cancels it', async () => {
    let signal: AbortSignal | null | undefined;
    const settled = vi.fn();
    const call = client({
      fetch: (_url, init) => {
        signal = init?.signal;
        return never();
      },
    })
      .post('/meal-suggestions', {}, { timeLimitMs: 70_000 })
      .catch(settled);
    await vi.advanceTimersByTimeAsync(69_000);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    await call;
    expect(settled).toHaveBeenCalledOnce();
    expect(signal?.aborted).toBe(true);
  });

  it('leaves no timer behind', async () => {
    const done = client({ fetch: async () => new Response(null, { status: 204 }) });
    await done.delete('/tasks/1');
    expect(vi.getTimerCount()).toBe(0);
  });
});

it('stops when the caller cancels', async () => {
  const caller = new AbortController();
  const result = expect(
    client({ fetch: never }).get('/recipes/1', { signal: caller.signal }),
  ).rejects.toMatchObject(failed);
  caller.abort();
  await result;
});
