import { z } from 'zod';

/** Youngest a person may be to get a login that someone else makes for them. */
export const MIN_LOGIN_AGE = 13;
/** Under this age, a parent or guardian has to agree. */
export const ADULT_AGE = 18;

/** Clerk's minimum for this app. */
export const MIN_PASSWORD_LENGTH = 15;

const passwordSchema = z.string().min(MIN_PASSWORD_LENGTH).max(72);

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_-]{3,32}$/);

export const createLoginSchema = z.object({
  /** Made once per form, so sending the form again gives the same login. */
  requestId: z.uuid(),
  displayName: z.string().trim().min(1).max(100),
  username: usernameSchema,
  password: passwordSchema,
  /** The age the maker confirmed. An app that asked about another age is refused. */
  confirmedAge: z.literal(MIN_LOGIN_AGE),
  /** The waiting person this login is for, whose place it takes. */
  waitingUserId: z.string().min(1).optional(),
});

export type CreateLoginInput = z.input<typeof createLoginSchema>;

export const resetPasswordSchema = z.object({ password: passwordSchema });

/** Why a login was refused, in the error's `details.reason`. */
export type LoginRefusal = 'usernameTaken' | 'username' | 'password';
