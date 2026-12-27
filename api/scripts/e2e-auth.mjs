/**
 * Authenticated production E2E:
 * disposable Clerk user -> real sign-in page -> API -> R2 -> account deletion.
 * Reads secrets from the local gitignored env; never prints them.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClerkClient } from '@clerk/backend';
import { chromium } from 'playwright-core';

function loadEnv(path) {
  const out = {};
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const i = line.indexOf('=');
    out[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}
const env = { ...loadEnv('api/.env.production.local'), ...process.env };
const baseUrl = (process.env.E2E_BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
const secretKey = env.CLERK_SECRET_KEY;
const publishableKey = env.CLERK_PUBLISHABLE_KEY;
if (!secretKey || !publishableKey) throw new Error('Clerk keys missing');

const clerk = createClerkClient({ secretKey, publishableKey });
const suffix = randomBytes(5).toString('hex');
const email = `e2e+${suffix}@example.com`;
const username = `e2e_${suffix}`;
const password = `E2e-${randomBytes(18).toString('base64url')}!`;
let user;
let browser;
let token;
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}
async function api(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers ?? {}),
    },
  });
  const text = await res.text();
  let body;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: res.status, body };
}

try {
  user = await clerk.users.createUser({
    emailAddress: [email],
    username,
    password,
    firstName: 'E2E',
    lastName: 'Tester',
    skipPasswordChecks: true,
    skipLegalChecks: true,
  });
  check('Clerk user created', Boolean(user.id), user.id.slice(0, 8) + '…');

  browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const ticket = await clerk.signInTokens.createSignInToken({
    userId: user.id,
    expiresInSeconds: 300,
  });
  await page.goto(`${baseUrl}/login?__clerk_ticket=${ticket.token}`, {
    waitUntil: 'networkidle',
    timeout: 60_000,
  });
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 60_000 });
  await page.waitForTimeout(2500);
  check('Clerk ticket sign-in redirect', !new URL(page.url()).pathname.startsWith('/login'), new URL(page.url()).pathname);

  const cookies = await context.cookies();
  const session = cookies.find((cookie) => cookie.name === '__session');
  if (!session) throw new Error(`No __session cookie; got ${cookies.map((c) => c.name).join(', ')}`);
  token = session.value;
  check('Clerk session token', Boolean(token), `${token.length} chars`);

  let r = await api('/api/v1/profile');
  check('profile bootstrap state', r.status === 200 || r.status === 404, `status ${r.status}`);
  r = await api('/api/v1/profile', { method: 'POST', body: JSON.stringify({ displayName: 'E2E Tester', locale: 'en', timezone: 'Asia/Singapore' }) });
  check('create profile', r.status === 201 && r.body?.displayName === 'E2E Tester', `status ${r.status}`);

  r = await api('/api/v1/families', { method: 'POST', body: JSON.stringify({ name: 'E2E Household' }) });
  check('create family', r.status === 201 && Boolean(r.body?.id), `status ${r.status}`);
  const familyId = r.body?.id;

  r = await api('/api/v1/sync');
  check('sync household', r.status === 200 && r.body?.family?.id === familyId, `status ${r.status}`);

  r = await api('/api/v1/tasks', { method: 'POST', body: JSON.stringify({ title: 'E2E authenticated task' }) });
  check('create authenticated task', r.status === 201 && r.body?.title === 'E2E authenticated task', `status ${r.status}`);
  const taskId = r.body?.id;
  if (taskId) {
    r = await api(`/api/v1/tasks/${taskId}/toggle`, { method: 'POST' });
    check('toggle authenticated task', r.status === 200 && r.body?.status === 'done', `status ${r.status}`);
  }

  r = await api('/api/v1/grocery-items', { method: 'POST', body: JSON.stringify({ name: 'E2E authenticated soap', count: 2 }) });
  check('create authenticated shopping item', r.status === 201 && r.body?.name === 'E2E authenticated soap', `status ${r.status}`);

  r = await api('/api/v1/pages', { method: 'POST', body: JSON.stringify({ title: 'E2E authenticated note', type: 'item', content: 'Real R2/E2E note' }) });
  check('create authenticated note', r.status === 201 && r.body?.title === 'E2E authenticated note', `status ${r.status}`);
  const pageId = r.body?.id;

  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1ZkAAAAASUVORK5CYII=', 'base64');
  r = await fetch(`${baseUrl}/api/v1/files`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/png' },
    body: png,
  });
  const file = await r.json().catch(() => null);
  check('R2 upload', r.status === 201 && Boolean(file?.fileId), `status ${r.status}`);
  if (file?.fileId) {
    const read = await fetch(`${baseUrl}/api/v1/files/${file.fileId}`, { headers: { Authorization: `Bearer ${token}` } });
    check('R2 private read', read.status === 200 && (read.headers.get('content-type') ?? '').startsWith('image/png'), `status ${read.status}`);
    if (pageId) {
      const update = await api('/api/v1/pages', { method: 'POST', body: JSON.stringify({ pageId, title: 'E2E authenticated note', type: 'item', content: 'With photo', photoId: file.fileId }) });
      check('attach R2 photo to note', update.status === 200 && update.body?.photoId === file.fileId, `status ${update.status}`);
    }
  }

  r = await api('/api/v1/search?q=E2E');
  check('authenticated search', r.status === 200, `status ${r.status}`);

  r = await api('/api/v1/account', { method: 'DELETE' });
  check('owner deletion blocked until family removed', r.status === 409, `status ${r.status}`);
  if (familyId) {
    r = await api(`/api/v1/families/${familyId}`, { method: 'DELETE' });
    check('delete family', r.status === 204, `status ${r.status}`);
  }
  r = await api('/api/v1/account', { method: 'DELETE' });
  check('delete account', r.status === 204, `status ${r.status}`);
  const deleted = await clerk.users.getUser(user.id).catch(() => null);
  check('Clerk user deleted', deleted === null, deleted ? 'still exists' : 'gone');
} catch (error) {
  console.error('E2E error:', error?.message ?? error);
  if (error?.errors) console.error(JSON.stringify(error.errors));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (user && !results.some((r) => r.name === 'Clerk user deleted' && r.ok)) {
    await clerk.users.deleteUser(user.id).catch(() => {});
  }
}
if (results.some((r) => !r.ok)) process.exitCode = 1;
console.log(JSON.stringify({ ok: results.every((r) => r.ok), baseUrl, checks: results.length }));
