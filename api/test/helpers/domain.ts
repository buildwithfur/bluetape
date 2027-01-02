import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { AI_CONSENT_VERSION } from '@bluetape/core/contracts';
import type { Database } from '../../src/db/client.js';
import type { AppEnv } from '../../src/auth/middleware.js';
import {
  families,
  familyMembers,
  userProfiles,
  users,
} from '../../src/db/schema.js';
import { AppError } from '../../src/lib/errors.js';
import { TEST_USER_HEADER } from './auth.js';

/**
 * Seeding + harness helpers for the L3 domain tests. L3 routes read the
 * caller's active family from their profile (the same rule `/sync` uses), so
 * the seed creates a profile with `currentFamilyId` set for every actor.
 */

export interface FamilySetup {
  familyId: string;
  ownerId: string;
  adminId: string;
  memberId: string;
  outsiderId: string;
  outsiderFamilyId: string;
}

const NOW = Date.now();

async function insertUser(db: Database, userId: string): Promise<void> {
  await db.insert(users).values({ id: userId, createdAt: NOW }).onConflictDoNothing();
}

export async function addMember(
  db: Database,
  input: {
    familyId: string;
    userId: string;
    role: 'admin' | 'user';
    displayName?: string;
    activeFamilyId?: string;
  },
): Promise<void> {
  await insertUser(db, input.userId);
  await db.insert(familyMembers).values({
    id: randomUUID(),
    familyId: input.familyId,
    userId: input.userId,
    role: input.role,
    displayName: input.displayName ?? input.userId,
    joinedAt: NOW,
  });
  await db.insert(userProfiles).values({
    id: randomUUID(),
    userId: input.userId,
    displayName: input.displayName ?? input.userId,
    locale: 'en',
    timezone: 'Asia/Singapore',
    currentFamilyId: input.activeFamilyId ?? input.familyId,
    autoTranslateEnabled: false,
    aiConsentAt: NOW,
    aiConsentVersion: AI_CONSENT_VERSION,
    username: null,
  });
}

async function createFamily(
  db: Database,
  ownerId: string,
  name: string,
): Promise<string> {
  await insertUser(db, ownerId);
  const familyId = randomUUID();
  await db.insert(families).values({
    id: familyId,
    name,
    ownerUserId: ownerId,
    inviteToken: randomUUID(),
    createdAt: NOW,
  });
  await addMember(db, { familyId, userId: ownerId, role: 'admin' });
  return familyId;
}

/**
 * Owner + admin + plain member in family A, and an unrelated owner/family B.
 * `adminId` is a stored `admin`; `ownerId` gets `owner` from derivation.
 */
export async function seedFamily(
  db: Database,
  prefix = 'l3',
): Promise<FamilySetup> {
  const ownerId = `${prefix}_owner`;
  const adminId = `${prefix}_admin`;
  const memberId = `${prefix}_member`;
  const outsiderId = `${prefix}_outsider`;

  const familyId = await createFamily(db, ownerId, 'Household A');
  await addMember(db, { familyId, userId: adminId, role: 'admin' });
  await addMember(db, { familyId, userId: memberId, role: 'user' });
  const outsiderFamilyId = await createFamily(db, outsiderId, 'Household B');

  return {
    familyId,
    ownerId,
    adminId,
    memberId,
    outsiderId,
    outsiderFamilyId,
  };
}

/** Creates a second plain member in an existing family. */
export async function addPlainMember(
  db: Database,
  familyId: string,
  userId: string,
): Promise<void> {
  await addMember(db, { familyId, userId, role: 'user' });
}

export function createTestApp(
  mount: (app: Hono<AppEnv>) => void,
): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use('*', async (c, next) => {
    const userId = c.req.header(TEST_USER_HEADER)?.trim();
    if (userId) c.set('userId', userId);
    await next();
  });

  app.onError((error, c) => {
    if (error instanceof AppError) {
      return c.json(
        { error: { code: error.code, message: error.message } },
        error.status,
      );
    }
    console.error(error);
    return c.json(
      { error: { code: 'internal_error', message: error.message } },
      500,
    );
  });

  mount(app);
  return app;
}

export function request(
  app: Hono<AppEnv>,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  userId?: string,
  body?: unknown,
): Promise<Response> {
  const headers = new Headers();
  if (userId) {
    headers.set(TEST_USER_HEADER, userId);
  }
  if (body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  return Promise.resolve(
    app.request(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
}

export async function bodyOf<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}
