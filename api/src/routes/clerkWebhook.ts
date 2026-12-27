import { createHmac, timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import type { AppEnv } from '../auth/middleware.js';
import type { Database } from '../db/client.js';
import { AppError } from '../lib/errors.js';
import { deleteUserAccount, upsertUserFromClerk } from '../services/users.js';

/** Svix replay window: a signature older (or newer) than 5 minutes is stale. */
const SIGNATURE_TOLERANCE_SECONDS = 5 * 60;

export interface ClerkWebhookOptions {
  /** `whsec_…` signing secret; falls back to the environment when omitted. */
  signingSecret?: string;
}

interface ClerkWebhookEvent {
  type?: unknown;
  data?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `whsec_` secrets are base64; tolerate an unprefixed secret in local tests. */
function decodeSigningSecret(secret: string): Buffer | null {
  const value = secret.startsWith('whsec_')
    ? secret.slice('whsec_'.length)
    : secret;
  const decoded = Buffer.from(value, 'base64');
  return decoded.length > 0 ? decoded : null;
}

interface SignatureHeaders {
  id: string;
  timestamp: string;
  signature: string;
}

function signatureHeaders(
  id: string | undefined,
  timestamp: string | undefined,
  signature: string | undefined,
): SignatureHeaders {
  if (!id || !timestamp || !signature) {
    throw new AppError(
      401,
      'unauthorized',
      'Missing Clerk webhook signature headers',
    );
  }
  return { id, timestamp, signature };
}

function assertTimestampFresh(timestamp: string): void {
  const seconds = Number(timestamp);
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (
    !Number.isInteger(seconds) ||
    Math.abs(nowSeconds - seconds) > SIGNATURE_TOLERANCE_SECONDS
  ) {
    throw new AppError(
      401,
      'unauthorized',
      'Clerk webhook timestamp is outside the allowed tolerance',
    );
  }
}

/** Accepts any `v1,<base64>` entry in the space-separated signature header. */
function hasValidSignature(
  headers: SignatureHeaders,
  body: string,
  key: Buffer,
): boolean {
  const expected = createHmac('sha256', key)
    .update(`${headers.id}.${headers.timestamp}.${body}`)
    .digest();

  return headers.signature.split(' ').some((entry) => {
    const separator = entry.indexOf(',');
    if (separator === -1) return false;
    const version = entry.slice(0, separator);
    if (version !== 'v1') return false;

    const provided = Buffer.from(entry.slice(separator + 1), 'base64');
    return (
      provided.length === expected.length &&
      timingSafeEqual(provided, expected)
    );
  });
}

function primaryEmail(data: Record<string, unknown>): string | null {
  // Clerk's canonical payload nests addresses; tolerate a flat `email` too so
  // a hand-built event (tests, scripts) still mirrors correctly.
  const flat = typeof data.email === 'string' ? data.email.trim() : '';
  if (flat) return flat;

  const addresses = Array.isArray(data.email_addresses)
    ? data.email_addresses.filter(isRecord)
    : [];
  const primaryId =
    typeof data.primary_email_address_id === 'string'
      ? data.primary_email_address_id
      : null;
  const chosen =
    addresses.find((address) => address.id === primaryId) ?? addresses[0];
  const email = chosen?.email_address;
  return typeof email === 'string' && email.trim() ? email.trim() : null;
}

function displayName(data: Record<string, unknown>): string | null {
  const flat = typeof data.name === 'string' ? data.name.trim() : '';
  if (flat) return flat;

  const first = typeof data.first_name === 'string' ? data.first_name.trim() : '';
  const last = typeof data.last_name === 'string' ? data.last_name.trim() : '';
  const full = [first, last].filter(Boolean).join(' ');
  if (full) return full;

  const username = typeof data.username === 'string' ? data.username.trim() : '';
  return username || null;
}

function eventData(event: ClerkWebhookEvent): {
  type: string;
  data: Record<string, unknown> & { id: string };
} {
  if (typeof event.type !== 'string' || !isRecord(event.data)) {
    throw new AppError(400, 'bad_request', 'Malformed Clerk webhook payload');
  }
  const { id } = event.data;
  if (typeof id !== 'string' || !id) {
    throw new AppError(400, 'bad_request', 'Malformed Clerk webhook payload');
  }
  return { type: event.type, data: event.data as Record<string, unknown> & { id: string } };
}

/**
 * Clerk → local identity sync, mounted at `/api/v1/webhooks/clerk` **before**
 * the Clerk session middleware: Clerk calls this server-to-server and signs
 * the raw request body with Svix, so there is no session to authenticate.
 *
 * Verification is implemented with `node:crypto` (HMAC-SHA256 over
 * `${id}.${timestamp}.${body}`) to avoid adding the Svix dependency. Missing
 * configuration is a 503; a bad/expired signature is a 401.
 */
export function createClerkWebhookRoutes(
  db: Database,
  options: ClerkWebhookOptions = {},
): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.post('/', async (c) => {
    const signingSecret =
      options.signingSecret ?? process.env.CLERK_WEBHOOK_SIGNING_SECRET;
    const key = signingSecret ? decodeSigningSecret(signingSecret) : null;
    if (!key) {
      throw new AppError(
        503,
        'auth_not_configured',
        'Clerk webhook signing secret is not configured',
      );
    }

    // Raw text, never parsed JSON: the signature covers the exact bytes.
    const body = await c.req.text();
    const headers = signatureHeaders(
      c.req.header('svix-id'),
      c.req.header('svix-timestamp'),
      c.req.header('svix-signature'),
    );

    assertTimestampFresh(headers.timestamp);
    if (!hasValidSignature(headers, body, key)) {
      throw new AppError(401, 'unauthorized', 'Invalid Clerk webhook signature');
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      throw new AppError(400, 'bad_request', 'Malformed Clerk webhook payload');
    }
    if (!isRecord(parsed)) {
      throw new AppError(400, 'bad_request', 'Malformed Clerk webhook payload');
    }

    const event = eventData(parsed as ClerkWebhookEvent);

    if (event.type === 'user.created' || event.type === 'user.updated') {
      await upsertUserFromClerk(db, {
        id: event.data.id,
        email: primaryEmail(event.data),
        name: displayName(event.data),
        createdAt:
          typeof event.data.created_at === 'number'
            ? event.data.created_at
            : undefined,
      });
      return c.json({ received: true });
    }

    if (event.type === 'user.deleted') {
      const result = await deleteUserAccount(db, event.data.id);
      if (result.ownedFamilyIds.length > 0) {
        // A dashboard deletion can race an owner who never transferred
        // ownership. Deleting the family would destroy household history, and
        // `families.owner_user_id` blocks removing the identity mirror, so the
        // family and its `users` row are intentionally left for manual cleanup.
        console.warn(
          JSON.stringify({
            level: 'warn',
            msg: 'clerk_user_deleted_owns_family',
            userId: event.data.id,
            familyIds: result.ownedFamilyIds,
          }),
        );
      }
      return c.json({ received: true });
    }

    // Every other Clerk event (sessions, emails, ...) is acknowledged and
    // ignored so Clerk does not retry it.
    return c.json({ received: true });
  });

  return routes;
}
