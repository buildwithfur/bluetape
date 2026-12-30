import { upgradeWebSocket } from '@hono/node-server';
import { Hono } from 'hono';
import { startTalkSchema } from '@bluetape/core/contracts/talk';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { AppError } from '../lib/errors.js';
import { parseJsonBody } from '../lib/validate.js';
import { findTalk, startTalk } from '../services/talks.js';
import type { TalkSocket, Talks } from '../talk/talks.js';

/** Live talk between two phones, mounted at `/api/v1/talks`. */
export function createTalkRoutes(db: Database, talks: Talks): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.post('/', async (c) => {
    const userId = requireUserId(c);
    const { readerId } = await parseJsonBody(c, startTalkSchema);
    return c.json(await startTalk(db, talks, userId, readerId), 201);
  });

  routes.delete('/:id', async (c) => {
    const { talk, role } = await findTalk(db, talks, requireUserId(c), c.req.param('id'));
    if (role !== 'speaker') throw new AppError(403, 'forbidden', 'Only the speaker ends a talk');
    talk.end();
    return c.body(null, 204);
  });

  routes.get('/:id/live', async (c, next) => {
    const { talk, role } = await findTalk(db, talks, requireUserId(c), c.req.param('id'));
    if (c.req.header('upgrade')?.toLowerCase() !== 'websocket') {
      throw new AppError(400, 'bad_request', 'Expected a WebSocket');
    }
    let socket: TalkSocket | null = null;
    return upgradeWebSocket(() => ({
      onOpen(_, ws) {
        socket = { send: (text) => ws.send(text), close: () => ws.close(1000) };
        talk.join(role, socket);
      },
      onMessage({ data }) {
        if (role !== 'speaker') return;
        if (typeof data === 'string') talk.hear(data);
        else if (data instanceof ArrayBuffer) talk.hear(new Uint8Array(data));
      },
      onClose() {
        if (socket) talk.leave(role, socket);
      },
    }))(c, next);
  });

  return routes;
}
