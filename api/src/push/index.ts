import type { Env } from '../env.js';
import { createApns } from './apns.js';
import { createFcm } from './fcm.js';
import type { SendPush } from './push.js';

export type { PushMessage, PushResult, PushTarget, SendPush } from './push.js';

type PushEnv = Pick<
  Env,
  'FIREBASE_SERVICE_ACCOUNT' | 'APNS_KEY' | 'APNS_KEY_ID' | 'APNS_TEAM_ID' | 'APNS_TOPIC' | 'APNS_ORIGIN'
>;

/** Sends to either kind of phone. A kind whose key is missing fails, and is tried again later. */
export function createSendPush(env: PushEnv): SendPush {
  const android = env.FIREBASE_SERVICE_ACCOUNT ? createFcm(env.FIREBASE_SERVICE_ACCOUNT) : null;
  const ios =
    env.APNS_KEY && env.APNS_KEY_ID && env.APNS_TEAM_ID
      ? createApns({
          // Some dashboards keep line breaks as `\n`.
          key: env.APNS_KEY.replace(/\\n/g, '\n'),
          keyId: env.APNS_KEY_ID,
          teamId: env.APNS_TEAM_ID,
          topic: env.APNS_TOPIC,
          origin: env.APNS_ORIGIN,
        })
      : null;

  return async ({ platform, token }, message, expiresAt) => {
    const send = platform === 'ios' ? ios : android;
    if (!send) return 'failed';
    try {
      return await send(token, message, expiresAt);
    } catch (error) {
      console.error(
        JSON.stringify({
          level: 'error',
          msg: 'push_failed',
          platform,
          message: error instanceof Error ? error.message : String(error),
        }),
      );
      return 'failed';
    }
  };
}
