import type { ApiErrorCode } from '@bluetape/core/contracts';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

/**
 * Typed domain error. Services throw these; the HTTP layer maps them to the
 * standard JSON envelope. `details` is serialized only when provided.
 */
export class AppError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: ApiErrorCode;
  readonly details?: unknown;

  constructor(
    status: ContentfulStatusCode,
    code: ApiErrorCode,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
