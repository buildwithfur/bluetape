#!/usr/bin/env node
/**
 * Clerk spike probe for Bluetape (see docs/runbooks/clerk-spike.md).
 *
 * Creates a throwaway Clerk user with username + password (+ optional reserved
 * alias email), inspects the result through the Backend API, optionally attempts
 * a real username/password sign-in against the Frontend API, then deletes the
 * user. No dependencies; Node 18+ (global fetch).
 *
 * Usage:
 *   CLERK_SECRET_KEY=sk_test_... node scripts/clerk-spike.mjs --dry-run
 *   CLERK_SECRET_KEY=sk_test_... CLERK_PUBLISHABLE_KEY=pk_test_... \
 *     CLERK_SPIKE_ALIAS_DOMAIN=example.com node scripts/clerk-spike.mjs
 *
 * Flags:
 *   --dry-run            validate inputs and print the request shape; no network
 *   --keep               do not delete the test user at the end
 *   --no-email           omit email_address entirely (tests the email-less path)
 *   --alias-domain=DOM   domain for the alias address (or CLERK_SPIKE_ALIAS_DOMAIN)
 *   --username=NAME      explicit test username (default: spike<base36 ts>)
 *   --help
 *
 * Env:
 *   CLERK_SECRET_KEY            required, sk_test_/sk_live_; never printed
 *   CLERK_PUBLISHABLE_KEY       optional; needed for the real sign-in check
 *   CLERK_FAPI_URL              optional; else derived from the publishable key
 *   CLERK_SPIKE_ALIAS_DOMAIN    optional; alias domain
 *   CLERK_SPIKE_ORIGIN          optional; Origin header for FAPI (default http://localhost:3000)
 *   CLERK_API_URL               optional; default https://api.clerk.com/v1
 *
 * Exit codes: 0 pass, 1 spike failed, 2 blocked/misconfigured, 3 partial (created, sign-in unproven).
 *
 * Safety: the secret key and the generated password are never logged. The alias
 * address is masked in output. The test user is deleted unless --keep is passed.
 */

import { randomBytes } from 'node:crypto';

const API = (process.env.CLERK_API_URL || 'https://api.clerk.com/v1').replace(/\/+$/, '');
const SECRET = (process.env.CLERK_SECRET_KEY || '').trim();
const PUBLISHABLE = (process.env.CLERK_PUBLISHABLE_KEY || '').trim();

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const opt = (name) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
};

if (flag('help')) {
  console.log('See the header of scripts/clerk-spike.mjs or docs/runbooks/clerk-spike.md');
  process.exit(0);
}

function fail(code, message) {
  console.error(`\n[${code}] ${message}\n`);
  process.exit(code === 'BLOCKED' ? 2 : code === 'PARTIAL' ? 3 : 1);
}

if (!SECRET) {
  fail(
    'BLOCKED',
    'CLERK_SECRET_KEY is not set. Nothing was sent to Clerk.\n' +
      'Owner must provide the secret key of a dedicated Clerk *development* instance\n' +
      '(Dashboard -> API keys -> Secret key, format sk_test_...).\n' +
      'Do not commit it; export it in the shell that runs this script.',
  );
}
if (!SECRET.startsWith('sk_')) {
  fail('BLOCKED', 'CLERK_SECRET_KEY does not look like a Clerk secret key (expected sk_test_/sk_live_ prefix).');
}
if (SECRET.startsWith('sk_live_') && !flag('allow-live')) {
  fail(
    'BLOCKED',
    'CLERK_SECRET_KEY looks like a production key. The spike must run against a development instance. ' +
      'Re-run with --allow-live only if the owner explicitly wants the test user in production.',
  );
}

const dryRun = flag('dry-run') || flag('dry');
const username = opt('username') || `spike${Date.now().toString(36)}`;
const aliasDomain = opt('alias-domain') || process.env.CLERK_SPIKE_ALIAS_DOMAIN || '';
const wantEmail = !flag('no-email');
const password = randomBytes(18).toString('base64url');

const emailLocal = `bluetape-spike+${Date.now().toString(36)}`;
const aliasEmail = `${emailLocal}@${aliasDomain}`;

if (!/^[a-z0-9](?:[a-z0-9._-]{1,30}[a-z0-9])?$/.test(username) || username.length < 3) {
  fail('BLOCKED', `Refusing username "${username}": must match Bluetape/Clerk charset (3-32, [a-z0-9._-]).`);
}
if (wantEmail && !aliasDomain) {
  fail(
    'BLOCKED',
    'No alias domain. Pass --alias-domain=<owner-domain> or set CLERK_SPIKE_ALIAS_DOMAIN, ' +
      'or pass --no-email to test the email-less user path.',
  );
}

// Built by hand (not JSON.stringify) so the request shape can be printed for review
// without ever printing the password.
const payload = { username, password };
if (wantEmail) {
  payload.email_address = [aliasEmail];
  payload.email_address_identification_status = ['reserved'];
}
// Owner-set temporary passwords can trip the breached-password list; this is the
// documented flag for exactly that migration case.
payload.skip_password_checks = true;

const maskedAlias = wantEmail ? `${emailLocal.slice(0, 4)}***@${aliasDomain}` : '(none)';

console.log('Clerk spike probe');
console.log(`  api            ${API}`);
console.log(`  instance       ${SECRET.startsWith('sk_test_') ? 'development (sk_test)' : 'live (sk_live)'}`);
console.log(`  username       ${username}`);
console.log(`  alias email    ${maskedAlias}`);
console.log(`  email mode     ${wantEmail ? 'reserved alias' : 'email-less (no email_address key)'}`);
console.log('  password       <generated, never printed>');

if (dryRun) {
  const shape = { ...payload, password: '<redacted>' };
  console.log('\n[dry-run] POST /users body shape:\n' + JSON.stringify(shape, null, 2));
  console.log('\n[dry-run] no network calls made.');
  process.exit(0);
}

async function clerk(method, path, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${SECRET}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  return { status: res.status, ok: res.ok, json, text };
}

/** Clerk errors -> short code list. Never echoes the request body. */
function errorSummary(r) {
  const errs = r.json?.errors;
  if (Array.isArray(errs) && errs.length) {
    return errs.map((e) => e.code || e.message || 'unknown').join(', ');
  }
  return `HTTP ${r.status}${r.text ? `: ${r.text.slice(0, 200)}` : ''}`;
}

const result = {
  created: false,
  username_sign_in_proven: false,
  email_less_supported: null,
  reserved_status: null,
  cleanup: 'not-needed',
};

console.log('\n[1/4] POST /users');
const created = await clerk('POST', '/users', payload);
if (!created.ok) {
  const summary = errorSummary(created);
  console.log(`  FAILED: ${summary}`);
  const hints = {
    form_identifier_exists: 'username or alias already taken on this instance',
    form_invalid_username_length: 'username length outside the instance policy (Clerk default min is 4)',
    form_param_format_invalid: 'charset rejected (Clerk default forbids "." and other specials)',
    form_password_length_too_short: 'password shorter than 8',
    form_password_pwned: 'password on a breach list even with skip_password_checks',
    form_param_nil: 'a dashboard-"required" field was omitted (likely email_address)',
    reserved_identifier: 'alias address is already reserved/claimed on this instance',
  };
  if (hints[summary.split(',')[0]]) console.log(`  hint: ${hints[summary.split(',')[0]]}`);
  if (summary.includes('form_param_nil') || summary.includes('email')) result.email_less_supported = false;
  fail('FAIL', `user creation rejected (${summary})`);
}

const user = created.json;
result.created = true;
result.user_id = user.id;
result.username_set = user.username === username;
result.password_enabled = user.password_enabled;
result.email_count = Array.isArray(user.email_addresses) ? user.email_addresses.length : 0;
result.email_less_supported = result.email_count === 0;
console.log(`  ok: ${user.id} password_enabled=${user.password_enabled} emails=${result.email_count} username=${user.username}`);

console.log('\n[2/4] GET /users/{id} (read back reserved status)');
const readBack = await clerk('GET', `/users/${user.id}`);
if (readBack.ok) {
  const emails = readBack.json.email_addresses || [];
  result.reserved_status = emails.map((e) => ({
    masked: `${String(e.email_address).slice(0, 4)}***`,
    verification_status: e.verification?.status ?? null,
    verification_strategy: e.verification?.strategy ?? null,
  }));
  console.log('  ' + JSON.stringify(result.reserved_status));
  console.log('  expect verification.status to read "reserved" (or unverified with an admin strategy) — record what you see');
} else {
  console.log(`  WARN: read-back failed (${errorSummary(readBack)})`);
}

console.log('\n[3/4] GET /users?username=<username> (identifier lookup)');
const lookup = await clerk('GET', `/users?username=${encodeURIComponent(username)}&limit=1`);
if (lookup.ok) {
  const found = (lookup.json || [])[0];
  result.username_lookup = found?.id === user.id;
  console.log(`  found_by_username=${result.username_lookup}`);
} else {
  result.username_lookup = null;
  console.log(`  WARN: lookup failed (${errorSummary(lookup)})`);
}

console.log('\n[4/4] real username+password sign-in (Frontend API)');
function fapiFromPublishable(pk) {
  const m = /^pk_(?:test|live)_(.+)$/.exec(pk);
  if (!m) return null;
  try {
    const decoded = Buffer.from(m[1], 'base64url').toString('utf8');
    const host = decoded.replace(/\$$/, '');
    return host.includes('.') ? `https://${host}` : null;
  } catch {
    return null;
  }
}
const fapi = (process.env.CLERK_FAPI_URL || fapiFromPublishable(PUBLISHABLE) || '').replace(/\/+$/, '');

if (!fapi) {
  console.log('  SKIPPED: no CLERK_PUBLISHABLE_KEY / CLERK_FAPI_URL, so the password cannot be proven.');
  console.log('  The Backend API has no "check this password" endpoint; only a Frontend API sign-in proves it.');
  result.username_sign_in_proven = false;
} else {
  const body = new URLSearchParams({
    identifier: username,
    password,
    _clerk_js_version: process.env.CLERK_JS_VERSION || '5',
  });
  const res = await fetch(`${fapi}/v1/client/sign_ins`, {
    method: 'POST',
    headers: {
      Origin: process.env.CLERK_SPIKE_ORIGIN || 'http://localhost:3000',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  const status = json?.response?.status;
  const code = json?.errors?.[0]?.code;
  if (res.ok && status === 'complete') {
    result.username_sign_in_proven = true;
    console.log('  PASS: username + password signed in (sign_in status "complete")');
  } else if (res.ok && status) {
    result.username_sign_in_proven = false;
    console.log(`  FAIL: sign_in reached status "${status}" instead of "complete" (second factor/task required?)`);
  } else {
    result.sign_in_error = code || `HTTP ${res.status}`;
    console.log(`  INCONCLUSIVE: ${result.sign_in_error}`);
    if (code === 'form_password_incorrect') {
      result.username_sign_in_proven = false;
      console.log('  This means the created password did not verify — treat as FAIL.');
    } else if (code === 'form_identifier_not_found') {
      result.username_sign_in_proven = false;
      console.log('  Username is not a usable sign-in identifier on this instance — treat as FAIL.');
    } else {
      console.log('  Likely bot/captcha protection or a missing dashboard toggle; use the Expo app to confirm.');
    }
  }
}

if (!flag('keep')) {
  console.log('\n[cleanup] DELETE /users/{id}');
  const del = await clerk('DELETE', `/users/${user.id}`);
  result.cleanup = del.ok ? 'deleted' : `failed (${errorSummary(del)})`;
  console.log(`  ${result.cleanup}`);
} else {
  result.cleanup = 'kept (--keep)';
  console.log('\n[cleanup] skipped (--keep); delete the test user in the dashboard.');
}

result.verdict =
  result.created && result.username_sign_in_proven
    ? 'PASS'
    : result.created
      ? 'PARTIAL'
      : 'FAIL';

console.log('\nSummary (redacted):');
console.log(
  JSON.stringify(
    {
      ...result,
      password_logged: false,
      secret_logged: false,
    },
    null,
    2,
  ),
);

if (result.verdict === 'PASS') process.exit(0);
fail(result.verdict, 'see summary above');
