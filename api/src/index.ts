import 'dotenv/config';
import { serve } from '@hono/node-server';
import { WebSocketServer } from 'ws';
import { createApp } from './app.js';
import { createClerkAdmin } from './auth/clerkAdmin.js';
import { createClerkAuthProvider } from './auth/clerk.js';
import { createDb, pingDb } from './db/client.js';
import { runAlarms, runCron } from './cron.js';
import { loadEnv } from './env.js';
import { createSendPush } from './push/index.js';
import { createR2StorageFromEnv } from './storage/r2.js';
import { dropDeadSockets, MAX_MESSAGE_BYTES } from './talk/sockets.js';
import { createTalks } from './services/talks.js';

const env = loadEnv();
const { pool, db } = createDb(env.DATABASE_URL);

// The provider is constructed even when Clerk keys are absent so `/health`
// still boots; protected routes then fail closed with 503 auth_not_configured.
const authProvider = createClerkAuthProvider({
  secretKey: env.CLERK_SECRET_KEY,
  publishableKey: env.CLERK_PUBLISHABLE_KEY,
});

// Account deletion calls the Clerk Backend API; absent keys leave the route
// closed with 503 instead of failing the boot.
const clerkAdmin = createClerkAdmin({ secretKey: env.CLERK_SECRET_KEY });

let fileStorage: ReturnType<typeof createR2StorageFromEnv> | undefined;
try {
  fileStorage = createR2StorageFromEnv(env);
} catch {
  console.warn('R2 storage is not configured; file routes are disabled');
}

const talks = createTalks(db);
const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
dropDeadSockets(sockets);

const app = createApp({
  talks,
  checkDb: () => pingDb(pool),
  db,
  authProvider,
  ...(fileStorage ? { fileStorage } : {}),
  ...(clerkAdmin ? { deleteClerkUser: clerkAdmin.deleteClerkUser, clerkLogins: clerkAdmin } : {}),
  clerkWebhookSigningSecret: env.CLERK_WEBHOOK_SIGNING_SECRET,
  // The web build is copied next to the API in the production image; tests
  // and API-only runs call createApp without it.
  webRoot: env.WEB_ROOT ?? './dist',
});

const cronTimer = setInterval(() => {
  void runCron(db).catch((error) => {
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'cron_failed',
        message: error instanceof Error ? error.message : String(error),
      }),
    );
  });
}, 2 * 60 * 1000);
cronTimer.unref();

const sendPush = createSendPush(env);
let alarmsRunning = false;
const alarmTimer = setInterval(() => {
  // A slow push service must not pile turns up.
  if (alarmsRunning) return;
  alarmsRunning = true;
  void runAlarms(db, sendPush)
    .catch((error) => {
      console.error(
        JSON.stringify({
          level: 'error',
          msg: 'alarms_failed',
          message: error instanceof Error ? error.message : String(error),
        }),
      );
    })
    .finally(() => {
      alarmsRunning = false;
    });
}, 10 * 1000);
alarmTimer.unref();

const server = serve(
  { fetch: app.fetch, port: env.PORT, hostname: '0.0.0.0', websocket: { server: sockets } },
  (info) => {
    console.log(
      JSON.stringify({
        level: 'info',
        msg: 'listening',
        port: info.port,
        env: env.NODE_ENV,
      }),
    );
  },
);

let shuttingDown = false;

function shutdown(signal: string): void {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;

  console.log(JSON.stringify({ level: 'info', msg: 'shutting_down', signal }));
  clearInterval(cronTimer);
  clearInterval(alarmTimer);
  // Phones reconnect by themselves, and open sockets would hold the server.
  for (const socket of sockets.clients) socket.close(1012);

  server.close(() => {
    void pool
      .end()
      .then(() => process.exit(0))
      .catch(() => process.exit(1));
  });

  // Railway gives the process a grace period; never hang past it.
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
