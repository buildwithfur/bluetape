import { z } from 'zod';
import { reuseFor, signJwt } from './jwt.js';
import { NOTICE_CHANNEL, TIME_LIMIT_MS, type PushMessage, type PushResult } from './push.js';

const accountSchema = z.object({
  project_id: z.string().min(1),
  client_email: z.string().min(1),
  private_key: z.string().min(1),
  token_uri: z.string().url(),
});

export function fcmBody(token: string, message: PushMessage, expiresAt: number, now: number) {
  const ttl = `${Math.max(0, Math.floor((expiresAt - now) / 1000))}s`;
  if (message.kind === 'alarm') {
    // Data only: with a notification in it, Android would show that and not wake our code.
    return {
      message: {
        token,
        data: { alarm: JSON.stringify(message.alarm) },
        android: { priority: 'HIGH', ttl },
      },
    };
  }
  return {
    message: {
      token,
      notification: message.text,
      data: { link: message.link },
      android: {
        priority: message.loud ? 'HIGH' : 'NORMAL',
        ttl,
        notification: { tag: message.id, channel_id: NOTICE_CHANNEL },
      },
    },
  };
}

/** Sends to Android phones. `serviceAccount` is the JSON key file Firebase gives out. */
export function createFcm(serviceAccount: string, request: typeof fetch = fetch) {
  const account = accountSchema.parse(JSON.parse(serviceAccount));

  const fetchAccessToken = async (): Promise<string> => {
    const now = Math.floor(Date.now() / 1000);
    const assertion = signJwt('RS256', {}, {
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: account.token_uri,
      iat: now,
      exp: now + 3600,
    }, account.private_key);
    const response = await request(account.token_uri, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
      signal: AbortSignal.timeout(TIME_LIMIT_MS),
    });
    if (!response.ok) throw new Error(`Google refused the Firebase key (${response.status})`);
    return ((await response.json()) as { access_token: string }).access_token;
  };
  let accessToken = reuseFor(50 * 60 * 1000, fetchAccessToken);

  return async (token: string, message: PushMessage, expiresAt: number): Promise<PushResult> => {
    let bearer: string;
    try {
      bearer = await accessToken();
    } catch (error) {
      // A failed sign-in must not be kept for the next one.
      accessToken = reuseFor(50 * 60 * 1000, fetchAccessToken);
      throw error;
    }
    const response = await request(
      `https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
        body: JSON.stringify(fcmBody(token, message, expiresAt, Date.now())),
        signal: AbortSignal.timeout(TIME_LIMIT_MS),
      },
    );
    if (response.ok) return 'sent';
    const answer = await response.text();
    if (response.status === 404 || answer.includes('UNREGISTERED')) return 'gone';
    throw new Error(`Firebase refused a push (${response.status}): ${answer.slice(0, 300)}`);
  };
}
