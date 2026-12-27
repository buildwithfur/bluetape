import type { Context } from 'hono';

/**
 * The provider-agnostic authentication boundary. A provider answers only
 * "who is this"; family roles and scoping live in the service layer.
 */
export interface AuthPrincipal {
  userId: string;
  sessionId?: string;
}

export interface AuthProvider {
  authenticate(c: Context): Promise<AuthPrincipal | null>;
}
