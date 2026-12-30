import type { WebSocket, WebSocketServer } from 'ws';

/** A phone sends a tenth of a second at a time, or a few seconds after a gap. */
export const MAX_MESSAGE_BYTES = 256 * 1024;

const CHECK_MS = 15_000;

/** A phone that lost its signal never says goodbye. */
export function dropDeadSockets(server: WebSocketServer): void {
  const alive = new WeakSet<WebSocket>();
  server.on('connection', (socket) => {
    alive.add(socket);
    socket.on('pong', () => alive.add(socket));
  });
  setInterval(() => {
    for (const socket of server.clients) {
      if (!alive.delete(socket)) socket.terminate();
      else socket.ping();
    }
  }, CHECK_MS).unref();
}
