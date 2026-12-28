import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createVerify, generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import http2 from 'node:http2'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'

const script = new URL('./send-alarm.mjs', import.meta.url).pathname
const dir = mkdtempSync(join(tmpdir(), 'send-alarm-'))
const decode = (part) => JSON.parse(Buffer.from(part, 'base64url'))

function saveKey(type, options) {
  const { publicKey, privateKey } = generateKeyPairSync(type, options)
  return { publicKey, pem: privateKey.export({ type: 'pkcs8', format: 'pem' }) }
}

function assertSigned(jwt, publicKey) {
  const [header, claims, signature] = jwt.split('.')
  const key = { key: publicKey, dsaEncoding: 'ieee-p1363' }
  assert.ok(
    createVerify('SHA256').update(`${header}.${claims}`).verify(key, Buffer.from(signature, 'base64url')),
  )
  return { header: decode(header), claims: decode(claims) }
}

async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${server.address().port}`
}

function run(args, env) {
  return promisify(execFile)(process.execPath, [script, ...args], { env: { ...process.env, ...env } })
}

async function fakeApns(t, status = 200, reply = '') {
  const seen = []
  const server = http2.createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () => {
      seen.push({ headers: request.headers, body: JSON.parse(body) })
      response.writeHead(status)
      response.end(reply)
    })
  })
  const { publicKey, pem } = saveKey('ec', { namedCurve: 'P-256' })
  const keyPath = join(dir, 'apns.p8')
  writeFileSync(keyPath, pem)
  const origin = await listen(server)
  t.after(() => server.close())
  return {
    seen,
    publicKey,
    env: { APNS_ORIGIN: origin, APNS_KEY_ID: 'KEY', APPLE_TEAM_ID: 'TEAM', APNS_KEY_PATH: keyPath },
  }
}

const iosArgs = ['--platform', 'ios', '--token', 'abc', '--title', 'Thaw the chicken', '--from', 'Dad']

test('an iPhone alarm is a signed, mutable push that carries the alarm', async (t) => {
  const { seen, publicKey, env } = await fakeApns(t)
  const before = Date.now()
  await run([...iosArgs, '--in', '90', '--rering', '120'], env)

  const [{ headers, body }] = seen
  assert.equal(headers[':path'], '/3/device/abc')
  assert.equal(headers['apns-topic'], 'com.bluetape.alarmtest')
  assert.equal(headers['apns-priority'], '10')
  const { header, claims } = assertSigned(headers.authorization.replace('bearer ', ''), publicKey)
  assert.deepEqual(header, { alg: 'ES256', kid: 'KEY' })
  assert.equal(claims.iss, 'TEAM')

  assert.equal(body.aps['mutable-content'], 1)
  assert.equal(body.alarm.title, 'Thaw the chicken')
  assert.equal(body.alarm.reringSeconds, 120)
  assert.ok(body.alarm.ringAt >= before + 90_000 && body.alarm.ringAt <= Date.now() + 90_000)
  assert.ok(Number(headers['apns-expiration']) * 1000 > body.alarm.ringAt)
})

test('a quiet iPhone push carries no alarm', async (t) => {
  const { seen, env } = await fakeApns(t)
  await run([...iosArgs, '--quiet'], env)
  assert.equal(seen[0].body.alarm, undefined)
  assert.equal(seen[0].body.aps['mutable-content'], undefined)
})

test('a refused push fails and says why', async (t) => {
  const { env } = await fakeApns(t, 400, '{"reason":"BadDeviceToken"}')
  await assert.rejects(run(iosArgs, env), (error) => {
    assert.equal(error.code, 1)
    assert.match(error.stderr, /400.*BadDeviceToken/)
    return true
  })
})

test('an Android alarm is a high-priority data message', async (t) => {
  const { publicKey, pem } = saveKey('rsa', { modulusLength: 2048 })
  const seen = []
  const server = http.createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () => {
      seen.push({ url: request.url, headers: request.headers, body })
      response.end(JSON.stringify({ access_token: 'access' }))
    })
  })
  const origin = await listen(server)
  t.after(() => server.close())
  const accountPath = join(dir, 'account.json')
  writeFileSync(
    accountPath,
    JSON.stringify({ project_id: 'p', client_email: 'a@b', private_key: pem, token_uri: `${origin}/token` }),
  )
  const env = { FIREBASE_SERVICE_ACCOUNT_PATH: accountPath, FCM_ORIGIN: origin }
  await run(['--platform', 'android', '--token', 'abc', '--title', 'Clean up'], env)

  const [auth, send] = seen
  const { claims } = assertSigned(new URLSearchParams(auth.body).get('assertion'), publicKey)
  assert.equal(claims.scope, 'https://www.googleapis.com/auth/firebase.messaging')
  assert.equal(send.url, '/v1/projects/p/messages:send')
  assert.equal(send.headers.authorization, 'Bearer access')
  const { message } = JSON.parse(send.body)
  assert.equal(message.android.priority, 'HIGH')
  assert.equal(message.notification, undefined)
  assert.equal(JSON.parse(message.data.alarm).title, 'Clean up')
})

test('missing options print the usage', async () => {
  await assert.rejects(run(['--platform', 'ios'], {}), (error) => {
    assert.equal(error.code, 2)
    assert.match(error.stderr, /Usage/)
    return true
  })
})
