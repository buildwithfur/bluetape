#!/usr/bin/env node
// Sets an alarm on another phone. See the README for the keys it needs.
import { readFileSync } from 'node:fs'
import http2 from 'node:http2'
import { parseArgs } from 'node:util'
import { apnsRequest, buildAlarm, fcmMessage, signJwt } from './alarm-push.mjs'

const USAGE = `Usage: npm run send -- --platform ios|android --token <phone code> --title "Thaw the chicken"
  --in 60       ring this many seconds from now (default 60)
  --from Name   who set it
  --rering 120  ring again this many seconds after "Stop" (not after "Done")
  --quiet       send an ordinary notification instead of an alarm`

const { values: options } = parseArgs({
  options: {
    platform: { type: 'string' },
    token: { type: 'string' },
    title: { type: 'string' },
    in: { type: 'string', default: '60' },
    from: { type: 'string' },
    rering: { type: 'string' },
    quiet: { type: 'boolean', default: false },
  },
})

function env(name) {
  const value = process.env[name]
  if (!value) throw new Error(`Set ${name} first. The README says where to find it.`)
  return value
}

const nowSeconds = () => Math.floor(Date.now() / 1000)

async function sendApns(alarm) {
  const jwt = signJwt(
    { alg: 'ES256', kid: env('APNS_KEY_ID') },
    { iss: env('APPLE_TEAM_ID'), iat: nowSeconds() },
    readFileSync(env('APNS_KEY_PATH'), 'utf8'),
  )
  const { headers, body } = apnsRequest(alarm, {
    quiet: options.quiet,
    topic: process.env.BLUETAPE_TEST_APP_ID ?? 'com.bluetape.alarmtest',
  })
  // Apps installed from Xcode use Apple's sandbox. TestFlight and App Store apps use api.push.apple.com.
  const session = http2.connect(process.env.APNS_ORIGIN ?? 'https://api.sandbox.push.apple.com')
  try {
    return await new Promise((resolve, reject) => {
      session.on('error', reject)
      const request = session.request({
        ':method': 'POST',
        ':path': `/3/device/${options.token}`,
        authorization: `bearer ${jwt}`,
        ...headers,
      })
      let status
      let text = ''
      request.setEncoding('utf8')
      request.on('response', (response) => (status = response[':status']))
      request.on('data', (chunk) => (text += chunk))
      request.on('error', reject)
      request.on('end', () => resolve({ status, text }))
      request.end(JSON.stringify(body))
    })
  } finally {
    session.close()
  }
}

async function sendFcm(alarm) {
  const account = JSON.parse(readFileSync(env('FIREBASE_SERVICE_ACCOUNT_PATH'), 'utf8'))
  const assertion = signJwt(
    { alg: 'RS256', typ: 'JWT' },
    {
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: account.token_uri,
      iat: nowSeconds(),
      exp: nowSeconds() + 3600,
    },
    account.private_key,
  )
  const auth = await fetch(account.token_uri, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  })
  if (!auth.ok) return { status: auth.status, text: await auth.text() }
  const { access_token: accessToken } = await auth.json()

  const origin = process.env.FCM_ORIGIN ?? 'https://fcm.googleapis.com'
  const response = await fetch(`${origin}/v1/projects/${account.project_id}/messages:send`, {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
    body: JSON.stringify(fcmMessage(alarm, { quiet: options.quiet, token: options.token })),
  })
  return { status: response.status, text: await response.text() }
}

const send = { ios: sendApns, android: sendFcm }[options.platform]
const inSeconds = Number(options.in)
const reringSeconds = options.rering === undefined ? undefined : Number(options.rering)
if (!send || !options.token || !options.title || !(inSeconds >= 0) || Number.isNaN(reringSeconds)) {
  console.error(USAGE)
  process.exit(2)
}

const alarm = buildAlarm({ title: options.title, from: options.from, inSeconds, reringSeconds })
try {
  const { status, text } = await send(alarm)
  if (status !== 200) throw new Error(`The push was refused (${status}): ${text}`)
  const when = new Date(alarm.ringAt).toLocaleTimeString()
  console.log(options.quiet ? 'Quiet notification sent.' : `Sent. It should ring at ${when}. Alarm ${alarm.id}`)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
