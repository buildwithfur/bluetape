/**
 * Production public-API smoke test.
 *
 * Seeds a disposable family + API key directly in Postgres, exercises the
 * deployed API-key surface (today/tasks/shopping/notes/search), then removes
 * everything it created. Requires DATABASE_URL and E2E_BASE_URL. Never prints
 * the database URL or the API key.
 */
import { createHash, randomBytes } from 'node:crypto';
import pg from 'pg';

if (process.env.E2E_ALLOW !== '1') {
  console.error('Set E2E_ALLOW=1 to run this production smoke test.');
  process.exit(2);
}

const databaseUrl = process.env.DATABASE_URL;
const baseUrl = (process.env.E2E_BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
if (!databaseUrl) throw new Error('DATABASE_URL is required');

const suffix = randomBytes(5).toString('hex');
const userId = `e2e_user_${suffix}`;
const familyId = `e2e_family_${suffix}`;
const profileId = `e2e_profile_${suffix}`;
const memberId = `e2e_member_${suffix}`;
const keyId = `e2e_key_${suffix}`;
const apiKey = `e2e_${randomBytes(24).toString('hex')}`;
const keyHash = createHash('sha256').update(apiKey).digest('hex');
const now = Date.now();

const client = new pg.Client({ connectionString: databaseUrl });
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}
async function call(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${apiKey}`,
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
  await client.connect();
  await client.query('begin');
  await client.query(
    'insert into users (id, email, name, created_at) values ($1,$2,$3,$4)',
    [userId, `${userId}@example.invalid`, 'E2E User', now],
  );
  await client.query(
    'insert into families (id, name, owner_user_id, invite_token, created_at) values ($1,$2,$3,$4,$5)',
    [familyId, 'E2E Household', userId, `invite_${suffix}`, now],
  );
  await client.query(
    'insert into family_members (id, family_id, user_id, role, display_name, joined_at) values ($1,$2,$3,$4,$5,$6)',
    [memberId, familyId, userId, 'admin', 'E2E User', now],
  );
  await client.query(
    'insert into user_profiles (id, user_id, display_name, locale, timezone, current_family_id, auto_translate_enabled) values ($1,$2,$3,$4,$5,$6,false)',
    [profileId, userId, 'E2E User', 'en', 'Asia/Singapore', familyId],
  );
  await client.query(
    'insert into api_keys (id, key_hash, key_prefix, family_id, label, created_by, created_at) values ($1,$2,$3,$4,$5,$6,$7)',
    [keyId, keyHash, 'e2e', familyId, 'E2E smoke', userId, now],
  );
  await client.query('commit');

  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Singapore' }).format(new Date());
  let r = await call(`/api/v1/public/today?date=${date}`);
  check('public today', r.status === 200 && Array.isArray(r.body?.routines), `status ${r.status}`);

  r = await call('/api/v1/public/tasks', { method: 'POST', body: JSON.stringify({ title: 'E2E task' }) });
  check('create task', r.status === 201 && r.body?.title === 'E2E task', `status ${r.status}`);
  const taskId = r.body?.id;
  if (taskId) {
    r = await call(`/api/v1/public/tasks/${taskId}/toggle`, { method: 'POST' });
    check('toggle task', r.status === 200 && r.body?.status === 'done', `status ${r.status}`);
  }

  r = await call('/api/v1/public/shopping', { method: 'POST', body: JSON.stringify({ name: 'E2E soap', count: 2 }) });
  check('create shopping item', r.status === 201 && r.body?.name === 'E2E soap', `status ${r.status}`);
  const itemId = r.body?.id;
  if (itemId) {
    r = await call(`/api/v1/public/shopping/${itemId}/bought`, { method: 'POST' });
    check('mark shopping bought', r.status === 200 && r.body?.status === 'bought', `status ${r.status}`);
  }

  r = await call('/api/v1/public/notes', { method: 'POST', body: JSON.stringify({ title: 'E2E note', content: 'Smoke test note' }) });
  check('create note', r.status === 201 && r.body?.title === 'E2E note', `status ${r.status}`);

  r = await call(`/api/v1/public/search?q=E2E`);
  check('search family', r.status === 200 && (r.body?.items?.length ?? 0) + (r.body?.tasks?.length ?? 0) > 0, `status ${r.status}`);

  r = await call('/api/v1/public/tasks', { headers: { Authorization: 'Bearer invalid' } });
  check('reject invalid key', r.status === 401, `status ${r.status}`);

  r = await call(`/api/v1/public/tasks?familyId=${encodeURIComponent('other')}`);
  check('ignore body/query familyId', r.status === 200, `status ${r.status}`);
} catch (error) {
  console.error('E2E error:', error?.message ?? error);
  process.exitCode = 1;
} finally {
  try {
    await client.query('delete from families where id = $1', [familyId]);
    await client.query('delete from user_profiles where id = $1', [profileId]);
    await client.query('delete from users where id = $1', [userId]);
    await client.query('delete from user_profiles where id = $1', [`api-agent-profile:${familyId}`]);
    await client.query('delete from family_members where id = $1', [`api-agent-member:${familyId}`]);
    await client.query('delete from users where id = $1', [`api-agent:${familyId}`]);
  } catch (error) {
    console.error('cleanup warning:', error?.message ?? error);
  } finally {
    await client.end().catch(() => {});
  }
}

if (results.some((r) => !r.ok)) process.exitCode = 1;
console.log(JSON.stringify({ ok: results.every((r) => r.ok), baseUrl, checks: results.length }));
