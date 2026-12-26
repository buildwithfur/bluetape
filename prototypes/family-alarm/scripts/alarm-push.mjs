import { createSign, randomUUID } from 'node:crypto'

// A phone that was offline still gets the alarm if it reconnects within this time of the ring.
const LATE_LIMIT_SECONDS = 10 * 60

export function buildAlarm({ title, from, inSeconds, reringSeconds, now = Date.now() }) {
  return {
    // Swift's UUID prints in capitals, so use them everywhere to keep the logs comparable.
    id: randomUUID().toUpperCase(),
    title,
    ...(from ? { from } : {}),
    ringAt: now + inSeconds * 1000,
    ...(reringSeconds ? { reringSeconds } : {}),
  }
}

const expiry = (alarm) => Math.floor(alarm.ringAt / 1000) + LATE_LIMIT_SECONDS
const sender = (alarm) => (alarm.from ? `From ${alarm.from}` : 'From your family')

/** `quiet` sends an ordinary notification and no alarm. */
export function apnsRequest(alarm, { quiet, topic }) {
  return {
    headers: {
      'apns-topic': topic,
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'apns-expiration': String(expiry(alarm)),
    },
    body: {
      aps: {
        alert: { title: alarm.title, body: sender(alarm) },
        ...(quiet ? { 'interruption-level': 'passive' } : { 'mutable-content': 1 }),
      },
      ...(quiet ? {} : { alarm }),
    },
  }
}

export function fcmMessage(alarm, { quiet, token, now = Date.now() }) {
  const ttl = `${Math.max(expiry(alarm) - Math.floor(now / 1000), 0)}s`
  if (quiet) {
    return {
      message: {
        token,
        notification: { title: alarm.title, body: sender(alarm) },
        android: { priority: 'NORMAL', ttl },
      },
    }
  }
  // Data only: a notification block would make Android show it without waking our code.
  return { message: { token, data: { alarm: JSON.stringify(alarm) }, android: { priority: 'HIGH', ttl } } }
}

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')

export function signJwt(header, claims, key) {
  const unsigned = `${encode(header)}.${encode(claims)}`
  const signature = createSign('SHA256').update(unsigned).sign({ key, dsaEncoding: 'ieee-p1363' })
  return `${unsigned}.${signature.toString('base64url')}`
}
