import { z } from 'zod';
import { visibleText } from '../wiki/authoring.js';

/**
 * Portable primitives shared by every Bluetape client (web, Expo, API
 * consumers). No React, DOM, or Node APIs may be imported here.
 */

// ─── Branded IDs ────────────────────────────────────────────────────

export type Brand<TValue, TName extends string> = TValue & {
  readonly __brand: TName;
};

/** External auth user ID (Clerk / better-auth). */
export type UserId = Brand<string, 'UserId'>;
export type FamilyId = Brand<string, 'FamilyId'>;
export type FamilyMemberId = Brand<string, 'FamilyMemberId'>;
export type PageId = Brand<string, 'PageId'>;
export type LinkId = Brand<string, 'LinkId'>;
export type RoutineId = Brand<string, 'RoutineId'>;
export type RoutineCompletionId = Brand<string, 'RoutineCompletionId'>;
export type TaskId = Brand<string, 'TaskId'>;
export type RecipeId = Brand<string, 'RecipeId'>;
export type RecipeIngredientId = Brand<string, 'RecipeIngredientId'>;
export type RecipeStepId = Brand<string, 'RecipeStepId'>;
export type RecipeImportJobId = Brand<string, 'RecipeImportJobId'>;
export type GroceryItemId = Brand<string, 'GroceryItemId'>;
export type UserProfileId = Brand<string, 'UserProfileId'>;
export type ContentTranslationId = Brand<string, 'ContentTranslationId'>;
export type ApiKeyId = Brand<string, 'ApiKeyId'>;
/** Convex storage ID preserved verbatim; also the R2 object key. */
export type FileId = Brand<string, 'FileId'>;
export type DeletionRequestId = Brand<string, 'DeletionRequestId'>;

export const idSchema = z.string().min(1);

/** Calendar date in the household timezone (Asia/Singapore by default). */
export const sgDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected a YYYY-MM-DD calendar date');

/** Unix epoch milliseconds, matching the Postgres BIGINT columns. */
export const unixMsSchema = z.number().int().nonnegative();

/** Stored membership role; `owner` is derived and never persisted. */
export type FamilyRole = 'admin' | 'user';
export const familyRoleSchema = z.enum(['admin', 'user']);

/** Role as exposed to clients; `owner` comes from `families.owner_user_id`. */
export type FamilyRoleWithOwner = 'owner' | FamilyRole;
export const familyRoleWithOwnerSchema = z.enum(['owner', 'admin', 'user']);

/**
 * Text that may hold links. The limit counts what people read; a stored link
 * also carries an ID, which gets room of its own.
 */
export const linkedTextSchema = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength * 10)
    .refine((text) => visibleText(text).length <= maxLength, `At most ${maxLength} characters`);

// ─── API envelope + errors ──────────────────────────────────────────

export const API_ERROR_CODES = [
  'bad_request',
  'unauthorized',
  'forbidden',
  /** The person has not allowed AI yet, so nothing was sent. */
  'ai_consent_required',
  'not_found',
  'conflict',
  /** The family has used what it gets this month. */
  'allowance_used',
  'unprocessable_entity',
  'rate_limited',
  'not_implemented',
  'auth_not_configured',
  'network_error',
  'request_failed',
  'internal_error',
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];
export const apiErrorCodeSchema = z.enum(API_ERROR_CODES);

export interface ApiErrorPayload {
  code: ApiErrorCode;
  message: string;
  requestId?: string;
  details?: unknown;
}

export interface ApiErrorResponse {
  error: ApiErrorPayload;
}

export interface ApiSuccessResponse<T> {
  data: T;
}

/**
 * Standard body for API errors. Successful routes return their own payload
 * shape; both sides share `ApiErrorResponse` for failures.
 */
export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export const apiErrorResponseSchema = z.object({
  error: z.object({
    code: apiErrorCodeSchema,
    message: z.string(),
    requestId: z.string().optional(),
    details: z.unknown().optional(),
  }),
});

// ─── Health ─────────────────────────────────────────────────────────

export const healthResponseSchema = z.object({
  ok: z.boolean(),
  db: z.enum(['ok', 'error']),
  version: z.string(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

// ─── Boot ───────────────────────────────────────────────────────────

export type AuthProviderName = 'password' | 'google' | 'apple';

export interface BootProfile {
  userId: UserId;
  displayName: string;
  locale: string;
  timezone: string;
  currentFamilyId: FamilyId | null;
  username?: string;
}

export interface BootFamily {
  id: FamilyId;
  name: string;
  role: FamilyRole;
}

/** Response of `GET /api/v1/boot`: everything a client needs to start. */
export interface BootResponse {
  profile: BootProfile | null;
  families: BootFamily[];
  authProviders: AuthProviderName[];
}
