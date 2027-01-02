import type { Context } from 'hono';
import type { z } from 'zod';
import type { AppEnv } from '../auth/middleware.js';
import { AppError } from './errors.js';

/**
 * Parses and validates a JSON body. An absent body is treated as `{}` so
 * "ensure"/"accept invite"-style routes can run without one; malformed JSON
 * and schema failures are always 400 `bad_request`.
 */
export async function parseJsonBody<TSchema extends z.ZodType>(
  c: Context<AppEnv>,
  schema: TSchema,
): Promise<z.infer<TSchema>> {
  const text = await c.req.text();

  let raw: unknown = {};
  if (text.trim() !== '') {
    try {
      raw = JSON.parse(text);
    } catch {
      throw new AppError(
        400,
        'bad_request',
        'Request body must be valid JSON',
      );
    }
  }

  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new AppError(
      400,
      'bad_request',
      'Invalid request body',
      result.error.issues,
    );
  }

  return result.data;
}

/** Parses and validates query parameters; failures are 400 `bad_request`. */
export function parseQuery<TSchema extends z.ZodType>(
  c: Context,
  schema: TSchema,
): z.infer<TSchema> {
  const result = schema.safeParse(c.req.query());
  if (!result.success) {
    throw new AppError(
      400,
      'bad_request',
      'Invalid query parameters',
      result.error.issues,
    );
  }
  return result.data;
}
