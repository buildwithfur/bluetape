import type { MiddlewareHandler } from 'hono';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { AppError } from './errors.js';

/**
 * Caps how often one person can use a route that costs money per call. Counts
 * live in memory, so they restart with the server and are per instance.
 */
export function limitPerUser(
  { max, windowMs }: { max: number; windowMs: number },
  now: () => number = Date.now,
): MiddlewareHandler<AppEnv> {
  const calls = new Map<string, number[]>();

  return async (c, next) => {
    const userId = requireUserId(c);
    const since = now() - windowMs;
    for (const [id, times] of calls) {
      if (times[times.length - 1] <= since) calls.delete(id);
    }
    const recent = (calls.get(userId) ?? []).filter((time) => time > since);
    if (recent.length >= max) {
      throw new AppError(429, 'rate_limited', 'Too many requests, try again later');
    }
    calls.set(userId, [...recent, now()]);
    await next();
  };
}
