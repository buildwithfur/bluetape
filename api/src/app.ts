import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { requestId } from 'hono/request-id';
import type { AuthProvider } from './auth/provider.js';
import type { ClerkLogins, DeleteClerkUser } from './auth/clerkAdmin.js';
import { authMiddleware, type AppEnv } from './auth/middleware.js';
import type { Database } from './db/client.js';
import { AppError } from './lib/errors.js';
import { limitPerUser } from './lib/rateLimit.js';
import { createAccountRoutes } from './routes/account.js';
import {
  createAlarmRoutes,
  createPhoneReportRoutes,
  createPhoneRoutes,
} from './routes/alarms.js';
import { createApiKeyRoutes } from './routes/apiKeys.js';
import { createBringRoutes } from './routes/bring.js';
import { createClerkWebhookRoutes } from './routes/clerkWebhook.js';
import {
  createFamilyRoutes,
  createInviteLookupRoutes,
  createInviteRoutes,
} from './routes/families.js';
import { createMemberRoutes } from './routes/members.js';
import { createFileRoutes } from './routes/files.js';
import { createPageRoutes } from './routes/pages.js';
import { createRoutineRoutes } from './routes/routines.js';
import { createCompletionRoutes, createRoutineCompletionRoutes } from './routes/completions.js';
import { createTaskRoutes } from './routes/tasks.js';
import { createGroceryRoutes } from './routes/grocery.js';
import { createMealSuggestionRoutes } from './routes/mealSuggestions.js';
import { createPlannedDishRoutes } from './routes/plannedDishes.js';
import { createProfileRoutes } from './routes/profile.js';
import { createItemPhotoRoutes } from './routes/itemPhotos.js';
import { createPantryRoutes } from './routes/pantry.js';
import { createPublicApiRoutes } from './routes/publicApi.js';
import {
  createRecipeWorkerRoutes,
  RECIPE_WORKER_ROUTE_PREFIX,
} from './routes/recipeWorker.js';
import { createRecipeRoutes } from './routes/recipes.js';
import { createSearchRoutes } from './routes/search.js';
import { createWikiRoutes } from './routes/wiki.js';
import { createSyncRoutes, createTodayRoutes } from './routes/today.js';
import { createTranslationRoutes } from './routes/translations.js';
import { createTalkRoutes } from './routes/talks.js';
import type { R2Storage } from './storage/r2.js';
import { createTalks } from './services/talks.js';
import type { Talks } from './talk/talks.js';
import { APP_VERSION } from './version.js';

/** Resolves when the database answers; rejects when it does not. */
export type CheckDb = () => Promise<void>;

/** Each plan is two to four paid AI calls. */
const MEAL_PLAN_LIMIT = { max: 20, windowMs: 60 * 60 * 1000 };

/** An import can download a video and pay for several AI calls. */
const RECIPE_IMPORT_LIMIT = { max: 20, windowMs: 60 * 60 * 1000 };

/** Listening is paid for by the minute. */
const TALK_LIMIT = { max: 30, windowMs: 60 * 60 * 1000 };

/** Making logins could otherwise be used to look for taken usernames. */
const LOGIN_LIMIT = { max: 20, windowMs: 60 * 60 * 1000 };

export interface AppOptions {
  checkDb: CheckDb;
  db: Database;
  authProvider: AuthProvider;
  /** Optional until R2 is configured; file routes are omitted without it. */
  fileStorage?: R2Storage;
  /**
   * Clerk Backend API delete used by `DELETE /api/v1/account`. Injected so
   * tests never call Clerk; omitted when Clerk admin is not configured.
   */
  deleteClerkUser?: DeleteClerkUser;
  /** Makes and resets username logins; omitted when Clerk admin is not configured. */
  clerkLogins?: ClerkLogins;
  /**
   * Svix signing secret for the Clerk webhook. Falls back to
   * `CLERK_WEBHOOK_SIGNING_SECRET` at request time when omitted.
   */
  clerkWebhookSigningSecret?: string;
  /**
   * Directory holding the built web app (Vite `dist/`). When set, the API
   * serves the SPA from the same origin; when omitted the app is API-only.
   */
  webRoot?: string;
  /** The live talks; tests bring their own speech service. */
  talks?: Talks;
  version?: string;
}

const API_ROUTE_PREFIXES = ['/api', '/recipe-worker'] as const;

/** True for `/api`, `/api/...`, `/recipe-worker` and `/recipe-worker/...`. */
function isApiPath(path: string): boolean {
  return API_ROUTE_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

/**
 * Paths with a file extension are asset requests. A missing asset must not
 * fall back to `index.html`, or a deleted chunk would return HTML with a 200.
 */
function looksLikeFile(path: string): boolean {
  const lastSegment = path.slice(path.lastIndexOf('/') + 1);
  return lastSegment.includes('.');
}

interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    requestId?: string;
    details?: unknown;
  };
}

const STATUS_CODES: Record<number, string> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  422: 'unprocessable_entity',
  429: 'rate_limited',
  501: 'not_implemented',
};

function errorCodeFor(status: number): string {
  return (
    STATUS_CODES[status] ??
    (status >= 500 ? 'internal_error' : 'request_failed')
  );
}

function errorBody(
  code: string,
  message: string,
  requestIdValue: string | undefined,
  details?: unknown,
): ApiErrorBody {
  return {
    error: {
      code,
      message,
      ...(requestIdValue ? { requestId: requestIdValue } : {}),
      ...(details !== undefined ? { details } : {}),
    },
  };
}

/**
 * Builds the HTTP app. Database access and the auth provider are injected so
 * tests can use a real test database and a test-only provider.
 */
export function createApp({
  checkDb,
  db,
  authProvider,
  fileStorage,
  deleteClerkUser,
  clerkLogins,
  clerkWebhookSigningSecret,
  webRoot,
  talks = createTalks(db),
  version = APP_VERSION,
}: AppOptions) {
  const app = new Hono<AppEnv>();

  app.use(requestId());
  app.use(async (c, next) => {
    const startedAt = performance.now();
    let status = 500;

    try {
      await next();
      status = c.res.status;
    } catch (error) {
      status = error instanceof HTTPException ? error.status : 500;
      throw error;
    } finally {
      console.log(
        JSON.stringify({
          level: status >= 500 ? 'error' : 'info',
          msg: 'request',
          requestId: c.get('requestId'),
          method: c.req.method,
          path: c.req.path,
          status,
          durationMs: Math.round(performance.now() - startedAt),
        }),
      );
    }
  });

  app.get('/health', async (c) => {
    try {
      await checkDb();
      return c.json({ ok: true, db: 'ok' as const, version });
    } catch {
      return c.json({ ok: false, db: 'error' as const, version }, 503);
    }
  });

  // Public invite lookup: mounted before the auth middleware because it is a
  // bearer-capability lookup, not a family-scoped read.
  app.route('/api/v1/invites', createInviteLookupRoutes(db));

  // API-key surface: must bypass Clerk auth and resolve its own family.
  app.route('/api/v1/public', createPublicApiRoutes(db));

  // Phones report on their alarms with their own key, while the app is closed.
  app.route('/api/v1/phone', createPhoneReportRoutes(db));

  // Clerk calls this server-to-server. It verifies the Svix signature over the
  // raw body itself, so it must be mounted before the session middleware.
  app.route(
    '/api/v1/webhooks/clerk',
    createClerkWebhookRoutes(db, {
      signingSecret: clerkWebhookSigningSecret,
      fileStorage,
    }),
  );

  // Everything else under /api/v1 fails closed without an authenticated user.
  app.use('/api/v1/*', authMiddleware(authProvider));

  app.route('/api/v1/profile', createProfileRoutes(db));
  app.route('/api/v1/account', createAccountRoutes(db, { deleteClerkUser, fileStorage }));
  app.route('/api/v1/families', createFamilyRoutes(db, fileStorage));
  app.on(
    'POST',
    ['/api/v1/families/:id/logins', '/api/v1/families/:id/members/:userId/password'],
    limitPerUser(LOGIN_LIMIT),
  );
  app.route('/api/v1/families', createMemberRoutes(db, clerkLogins));
  app.route('/api/v1/invites', createInviteRoutes(db));
  app.route('/api/v1', createApiKeyRoutes(db));
  app.route('/api/v1', createSyncRoutes(db, talks));
  app.route('/api/v1/today', createTodayRoutes(db));
  app.route('/api/v1/pages', createPageRoutes(db));
  app.route('/api/v1/routines', createRoutineRoutes(db));
  app.route('/api/v1/routines', createRoutineCompletionRoutes(db));
  app.route('/api/v1/routine-completions', createCompletionRoutes(db));
  app.route('/api/v1/tasks', createTaskRoutes(db));
  app.route('/api/v1/alarms', createAlarmRoutes(db));
  app.route('/api/v1/phones', createPhoneRoutes(db));
  app.route('/api/v1/grocery-items', createGroceryRoutes(db));
  app.route('/api/v1/item-photos', createItemPhotoRoutes(db));
  app.route('/api/v1/pantry', createPantryRoutes(db));
  app.route('/api/v1/bring', createBringRoutes(db));
  app.route('/api/v1/planned-dishes', createPlannedDishRoutes(db));
  app.use('/api/v1/meal-suggestions', limitPerUser(MEAL_PLAN_LIMIT));
  app.route('/api/v1/meal-suggestions', createMealSuggestionRoutes(db));
  app.route('/api/v1/wiki', createWikiRoutes(db));
  app.route('/api/v1/search', createSearchRoutes(db));
  app.on(
    'POST',
    ['/api/v1/recipe-imports', '/api/v1/recipe-imports/:id/retry'],
    limitPerUser(RECIPE_IMPORT_LIMIT),
  );
  app.route('/api/v1', createRecipeRoutes(db));
  app.route('/api/v1/translations', createTranslationRoutes(db));
  app.on('POST', '/api/v1/talks', limitPerUser(TALK_LIMIT));
  app.route('/api/v1/talks', createTalkRoutes(db, talks));
  if (fileStorage) {
    app.route('/api/v1/files', createFileRoutes(db, { storage: fileStorage }));
    app.route(
      RECIPE_WORKER_ROUTE_PREFIX,
      createRecipeWorkerRoutes(db, { storage: fileStorage }),
    );
  }

  // Same-origin web hosting (production). Mounted after every API route so
  // `/api/*` and `/recipe-worker/*` win; the static middleware never touches
  // those prefixes, so an unknown API path keeps the JSON 404 below instead of
  // returning `index.html` with a 200.
  if (webRoot) {
    const serveFile = serveStatic({ root: webRoot });
    const serveSpaShell = serveStatic({ root: webRoot, path: 'index.html' });

    // Store-required public legal/support pages. These are plain HTML, not
    // the app shell, and stay reachable without authentication.
    app.get('/privacy', serveStatic({ root: webRoot, path: 'privacy.html' }));
    app.get('/support', serveStatic({ root: webRoot, path: 'support.html' }));
    app.get('/about', serveStatic({ root: webRoot, path: 'about.html' }));
    app.get('/terms', serveStatic({ root: webRoot, path: 'terms.html' }));

    app.use('*', async (c, next) => {
      if (isApiPath(c.req.path)) {
        return next();
      }
      return serveFile(c, next);
    });

    // Client-side routes (`/today`, `/shopping`, ...) get the SPA shell.
    // Asset requests that missed on disk deliberately fall through to a 404.
    app.on(['GET', 'HEAD'], '*', (c, next) => {
      if (isApiPath(c.req.path) || looksLikeFile(c.req.path)) {
        return next();
      }
      c.header('Cache-Control', 'no-cache');
      return serveSpaShell(c, next);
    });
  }

  app.notFound((c) => {
    const requestIdValue = c.get('requestId');
    c.header('X-Request-Id', requestIdValue);
    return c.json(errorBody('not_found', 'Route not found', requestIdValue), 404);
  });

  app.onError((error, c) => {
    const requestIdValue = c.get('requestId');
    c.header('X-Request-Id', requestIdValue);

    if (error instanceof AppError) {
      return c.json(
        errorBody(
          error.code,
          error.message,
          requestIdValue,
          error.details,
        ),
        error.status,
      );
    }

    if (error instanceof HTTPException) {
      return c.json(
        errorBody(errorCodeFor(error.status), error.message, requestIdValue),
        error.status,
      );
    }

    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'unhandled_error',
        requestId: requestIdValue,
        name: error.name,
        message: error.message,
        stack: error.stack,
      }),
    );

    return c.json(
      errorBody('internal_error', 'Internal server error', requestIdValue),
      500,
    );
  });

  return app;
}
