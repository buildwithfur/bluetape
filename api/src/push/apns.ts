import http2 from 'node:http2';
import { reuseFor, signJwt } from './jwt.js';
import { TIME_LIMIT_MS, type PushMessage, type PushResult } from './push.js';

export interface ApnsOptions {
  /** The contents of the `.p8` file. */
  key: string;
  keyId: string;
  teamId: string;
  /** The app's bundle ID. */
  topic: string;
  /** TestFlight and App Store apps use the default; apps run from Xcode use Apple's sandbox. */
  origin?: string;
}

export function apnsRequest(message: PushMessage, topic: string, expiresAt: number) {
  const id = message.kind === 'alarm' ? message.alarm.id : message.id;
  return {
    headers: {
      'apns-topic': topic,
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'apns-expiration': String(Math.floor(expiresAt / 1000)),
      // Sending an alarm again replaces what is on the screen.
      'apns-collapse-id': id,
    },
    body:
      message.kind === 'alarm'
        ? {
            // The extension that sets the alarm only runs for a push that can be seen. It is quiet.
            aps: { alert: message.text, 'mutable-content': 1, 'interruption-level': 'passive' },
            alarm: message.alarm,
          }
        : {
            aps: {
              alert: message.text,
              ...(message.loud
                ? { sound: 'default', 'interruption-level': 'time-sensitive' }
                : { 'interruption-level': 'passive' }),
            },
            // Where expo-notifications looks for data.
            body: { link: message.link },
          },
  };
}

/** Sends to iPhones. */
export function createApns({ key, keyId, teamId, topic, origin }: ApnsOptions) {
  // Apple refuses tokens over an hour old, and new ones more often than every 20 minutes.
  const token = reuseFor(45 * 60 * 1000, () =>
    signJwt('ES256', { kid: keyId }, { iss: teamId, iat: Math.floor(Date.now() / 1000) }, key),
  );
  let session: http2.ClientHttp2Session | null = null;

  const connect = () => {
    if (session && !session.closed && !session.destroyed) return session;
    const opened = http2.connect(origin ?? 'https://api.push.apple.com');
    const drop = () => {
      if (session === opened) session = null;
    };
    opened.on('error', drop);
    opened.on('goaway', drop);
    opened.on('close', drop);
    // An idle connection must not keep the server from stopping.
    opened.unref();
    session = opened;
    return opened;
  };

  return (device: string, message: PushMessage, expiresAt: number): Promise<PushResult> => {
    const { headers, body } = apnsRequest(message, topic, expiresAt);
    return new Promise((resolve, reject) => {
      const stream = connect().request({
        ':method': 'POST',
        ':path': `/3/device/${device}`,
        authorization: `bearer ${token()}`,
        ...headers,
      });
      let status = 0;
      let answer = '';
      stream.setEncoding('utf8');
      stream.setTimeout(TIME_LIMIT_MS, () => {
        // The connection may be dead, so the next push opens a new one.
        session?.destroy();
        session = null;
        reject(new Error('Apple did not answer in time'));
      });
      stream.on('response', (response) => (status = Number(response[':status'])));
      stream.on('data', (chunk: string) => (answer += chunk));
      stream.on('error', reject);
      stream.on('end', () => {
        if (status === 200) resolve('sent');
        else if (status === 410 || /BadDeviceToken|DeviceTokenNotForTopic/.test(answer)) resolve('gone');
        else reject(new Error(`Apple refused a push (${status}): ${answer.slice(0, 300)}`));
      });
      stream.end(JSON.stringify(body));
    });
  };
}
