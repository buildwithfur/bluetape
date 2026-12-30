import { Hono } from 'hono';
import {
  alarmQuerySchema,
  phoneEventsSchema,
  registerPhoneSchema,
} from '@bluetape/core/contracts/alarms';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { parseJsonBody, parseQuery } from '../lib/validate.js';
import { findAlarm, getAlarm } from '../services/alarms.js';
import { recordEvents, registerPhone, removePhone, requirePhone } from '../services/phones.js';

/** How alarms went, mounted at `/alarms`. */
export function createAlarmRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  routes.get('/', async (c) =>
    c.json(await findAlarm(db, requireUserId(c), parseQuery(c, alarmQuerySchema))),
  );
  routes.get('/:id', async (c) => c.json(await getAlarm(db, requireUserId(c), c.req.param('id'))));
  return routes;
}

/** The caller's own phones, mounted at `/phones`. */
export function createPhoneRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  routes.put('/', async (c) => {
    const userId = requireUserId(c);
    return c.json(await registerPhone(db, userId, await parseJsonBody(c, registerPhoneSchema)));
  });
  return routes;
}

/**
 * What a phone says while the app is closed, mounted at `/phone` before sign-in
 * is checked: there is no session then, so the phone signs with its own key.
 */
export function createPhoneReportRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  const phoneOf = (header: string | undefined) =>
    requirePhone(db, /^Phone (.+)$/.exec(header ?? '')?.[1]);

  routes.post('/events', async (c) => {
    const phone = await phoneOf(c.req.header('authorization'));
    await recordEvents(db, phone, await parseJsonBody(c, phoneEventsSchema));
    return c.body(null, 204);
  });
  /** Signed out: its alarms are no longer this person's. */
  routes.delete('/', async (c) => {
    await removePhone(db, await phoneOf(c.req.header('authorization')));
    return c.body(null, 204);
  });
  return routes;
}
