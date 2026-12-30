/**
 * Create Clerk users from a Convex export and emit `user-map.json`.
 *
 * Convex Auth passwords cannot be imported into Clerk, so this script creates
 * identities only. It never logs or writes the Clerk secret or a temporary
 * password.
 *
 * Dry run (automatic when CLERK_SECRET_KEY is unset):
 *   npx tsx api/scripts/clerk-migrate-users.ts --in <export-dir> \
 *     --out user-map.json [--dry-run]
 *
 * Real run:
 *   CLERK_SECRET_KEY=sk_... npx tsx api/scripts/clerk-migrate-users.ts \
 *     --in <export-dir> --out user-map.json [--accept-username-rewrites]
 *
 * If CLERK_TEMP_PASSWORD is set, every newly created user gets that temporary
 * password (with password checks skipped) and must change it after first
 * sign-in. Otherwise users are created passwordless and the owner issues
 * Clerk sign-in tokens / temporary passwords. The variable is never printed.
 */

import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClerkClient } from '@clerk/backend';
import { loadExport } from './import-convex.js';

const CLERK_USERNAME = /^[A-Za-z0-9][A-Za-z0-9_-]{2,}$/;
const SYNTHETIC_EMAIL_SUFFIX = '@username.invalid';

export interface UserCandidate {
  convexUserId: string;
  email: string | null;
  username: string | null;
  usernameRewrite: { from: string; reason: string } | null;
  displayName: string;
  createdAt: number;
  /** Reasons this candidate cannot be created without owner input. */
  problems: string[];
}

export interface UserMigrationPlan {
  mode: 'dry-run' | 'live';
  candidates: UserCandidate[];
  problems: string[];
}

function asString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return null;
}

function asNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

export function sanitizeUsername(raw: string, convexUserId: string): string {
  let base = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^[^a-z0-9]+/, '')
    .replace(/[^a-z0-9]+$/, '');
  if (base.length < 3) {
    const suffix = convexUserId.replace(/[^a-zA-Z0-9]/g, '').slice(-10);
    base = `user_${suffix}`.slice(0, 64);
  }
  if (!CLERK_USERNAME.test(base)) {
    base = `user_${base}`.replace(/[^a-z0-9_-]/g, '_').slice(0, 64);
  }
  return base;
}

export function buildUserPlan(
  convexUsers: Array<Record<string, unknown>>,
  profiles: Array<Record<string, unknown>>,
  options: { acceptUsernameRewrites?: boolean } = {},
): UserMigrationPlan {
  const profileByUser = new Map<string, Record<string, unknown>>();
  for (const profile of profiles) {
    const userId = asString(profile.userId);
    if (userId) profileByUser.set(userId, profile);
  }

  const problems: string[] = [];
  const emails = new Map<string, string>();
  const usernames = new Map<string, string>();
  const candidates: UserCandidate[] = [];

  for (const user of convexUsers) {
    const convexUserId = asString(user._id);
    if (!convexUserId) {
      problems.push('users document without _id');
      continue;
    }
    const profile = profileByUser.get(convexUserId);
    const rawEmail = asString(user.email);
    const email =
      rawEmail && !rawEmail.endsWith(SYNTHETIC_EMAIL_SUFFIX) ? rawEmail : null;
    const rawUsername = asString(profile?.username)?.trim() ?? null;
    const displayName =
      asString(profile?.displayName) ??
      asString(user.name) ??
      email?.split('@')[0] ??
      rawUsername ??
      'Member';
    const createdAt =
      asNumber(user._creationTime) ?? asNumber(profile?._creationTime) ?? 0;

    const candidateProblems: string[] = [];
    let username: string | null = null;
    let usernameRewrite: UserCandidate['usernameRewrite'] = null;

    if (rawUsername) {
      if (CLERK_USERNAME.test(rawUsername)) {
        username = rawUsername;
      } else {
        const sanitized = sanitizeUsername(rawUsername, convexUserId);
        usernameRewrite = {
          from: rawUsername,
          reason:
            'Clerk usernames are 3+ characters and use letters, digits, "-" and "_" only',
        };
        if (options.acceptUsernameRewrites) {
          username = sanitized;
        } else {
          candidateProblems.push(
            `username "${rawUsername}" is not Clerk-compatible; re-run with --accept-username-rewrites to use "${sanitized}"`,
          );
        }
      }
    } else if (email) {
      // This Clerk instance requires a username. Derive one from the email
      // local part; the user can change it after signing in.
      const source = email.split('@')[0] ?? convexUserId;
      const sanitized = sanitizeUsername(source, convexUserId);
      usernameRewrite = {
        from: source,
        reason: 'Clerk instance requires usernames; generated from the email address',
      };
      if (options.acceptUsernameRewrites) {
        username = sanitized;
      } else {
        candidateProblems.push(
          `no username; re-run with --accept-username-rewrites to use "${sanitized}"`,
        );
      }
    }

    if (!email && !username) {
      candidateProblems.push(
        'no usable email and no username; the owner must add a username in the export/map',
      );
    }

    if (email) {
      const previous = emails.get(email.toLowerCase());
      if (previous) {
        candidateProblems.push(`email ${email} is also used by ${previous}`);
      } else {
        emails.set(email.toLowerCase(), convexUserId);
      }
    }
    if (username) {
      const previous = usernames.get(username.toLowerCase());
      if (previous) {
        candidateProblems.push(`username ${username} is also used by ${previous}`);
      } else {
        usernames.set(username.toLowerCase(), convexUserId);
      }
    }

    if (candidateProblems.length > 0) {
      problems.push(
        ...candidateProblems.map((problem) => `${convexUserId}: ${problem}`),
      );
    }

    candidates.push({
      convexUserId,
      email,
      username,
      usernameRewrite,
      displayName,
      createdAt,
      problems: candidateProblems,
    });
  }

  candidates.sort((a, b) => a.convexUserId.localeCompare(b.convexUserId));
  return {
    mode: 'dry-run',
    candidates,
    problems,
  };
}

export interface ClerkRunResult {
  map: Record<string, string>;
  created: number;
  existing: number;
  failed: number;
  details: Array<{
    convexUserId: string;
    clerkUserId: string | null;
    action: 'created' | 'existing' | 'failed';
    email: string | null;
    username: string | null;
    error?: string;
  }>;
}

/**
 * Finds someone who signed up in the new app before the move, so their old data
 * joins that account. Only a verified address proves that it is the same person.
 */
async function findByVerifiedEmail(
  clerk: ReturnType<typeof createClerkClient>,
  { email }: UserCandidate,
) {
  if (!email) return undefined;
  const users = await clerk.users.getUserList({ emailAddress: [email], limit: 10 });
  return users.data.find(
    (user) =>
      !user.externalId &&
      user.emailAddresses.some(
        (address) =>
          address.emailAddress.toLowerCase() === email.toLowerCase() &&
          address.verification?.status === 'verified',
      ),
  );
}

export async function migrateUsersToClerk(
  plan: UserMigrationPlan,
  options: {
    secretKey: string;
    tempPassword?: string;
    create?: typeof createClerkClient;
  },
): Promise<ClerkRunResult> {
  const clerk = (options.create ?? createClerkClient)({
    secretKey: options.secretKey,
  });
  const map: Record<string, string> = {};
  const details: ClerkRunResult['details'] = [];
  let created = 0;
  let existing = 0;
  let failed = 0;

  for (const candidate of plan.candidates) {
    if (candidate.problems.length > 0) {
      failed += 1;
      details.push({
        convexUserId: candidate.convexUserId,
        clerkUserId: null,
        action: 'failed',
        email: candidate.email,
        username: candidate.username,
        error: candidate.problems.join('; '),
      });
      continue;
    }

    try {
      const existingUsers = await clerk.users.getUserList({
        externalId: [candidate.convexUserId],
        limit: 1,
      });
      const match =
        existingUsers.data[0] ?? (await findByVerifiedEmail(clerk, candidate));
      if (match) {
        map[candidate.convexUserId] = match.id;
        existing += 1;
        details.push({
          convexUserId: candidate.convexUserId,
          clerkUserId: match.id,
          action: 'existing',
          email: candidate.email,
          username: candidate.username,
        });
        continue;
      }

      const params: Record<string, unknown> = {
        externalId: candidate.convexUserId,
        skipLegalChecks: true,
      };
      if (candidate.email) params.emailAddress = [candidate.email];
      if (candidate.username) params.username = candidate.username;
      if (candidate.displayName) params.firstName = candidate.displayName;
      if (candidate.createdAt > 0) {
        params.createdAt = new Date(candidate.createdAt);
      }
      if (options.tempPassword) {
        params.password = options.tempPassword;
        params.skipPasswordChecks = true;
      } else {
        params.skipPasswordRequirement = true;
      }

      const user = await clerk.users.createUser(
        params as Parameters<typeof clerk.users.createUser>[0],
      );
      map[candidate.convexUserId] = user.id;
      created += 1;
      details.push({
        convexUserId: candidate.convexUserId,
        clerkUserId: user.id,
        action: 'created',
        email: candidate.email,
        username: candidate.username,
      });
    } catch (error) {
      failed += 1;
      details.push({
        convexUserId: candidate.convexUserId,
        clerkUserId: null,
        action: 'failed',
        email: candidate.email,
        username: candidate.username,
        // Clerk errors do not contain the secret key; still keep them short.
        error: error instanceof Error ? error.message.slice(0, 500) : 'unknown Clerk error',
      });
    }
  }

  return { map, created, existing, failed, details };
}

// ─── CLI ─────────────────────────────────────────────────────────────

interface CliOptions {
  input?: string;
  out: string;
  dryRun: boolean;
  acceptUsernameRewrites: boolean;
  help: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    out: 'user-map.json',
    dryRun: false,
    acceptUsernameRewrites: false,
    help: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const [flag, inline] = arg.includes('=') ? arg.split(/=(.*)/s, 2) : [arg, undefined];
    const value = (): string => {
      if (inline !== undefined) return inline;
      const next = argv[index + 1];
      if (next === undefined) throw new Error(`Missing value for ${flag}`);
      index += 1;
      return next;
    };
    switch (flag) {
      case '--in':
        options.input = value();
        break;
      case '--out':
        options.out = value();
        break;
      case '--dry-run':
        options.dryRun = true;
        break;
      case '--accept-username-rewrites':
        options.acceptUsernameRewrites = true;
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

const HELP = `Usage: npx tsx api/scripts/clerk-migrate-users.ts --in <export-dir> [--out user-map.json] [--dry-run] [--accept-username-rewrites]

  --in                          Unzipped Convex export directory
  --out                         user-map.json path (default ./user-map.json)
  --dry-run                     Build the plan only; no Clerk API calls
  --accept-username-rewrites    Use sanitized usernames when a legacy username is
                                not Clerk-compatible (reported in the plan)

Dry run is forced when CLERK_SECRET_KEY is unset. Set CLERK_TEMP_PASSWORD to
give new users a temporary password; it is never printed or written.`;

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(HELP);
    return;
  }
  if (!options.input) {
    throw new Error(`--in is required\n\n${HELP}`);
  }

  const exp = await loadExport(options.input);
  const plan = buildUserPlan(
    exp.tables.users ?? [],
    exp.tables.userProfiles ?? [],
    { acceptUsernameRewrites: options.acceptUsernameRewrites },
  );

  const secretKey = process.env.CLERK_SECRET_KEY;
  const mode: 'dry-run' | 'live' =
    options.dryRun || !secretKey ? 'dry-run' : 'live';
  plan.mode = mode;

  const outPath = resolve(options.out);
  await mkdir(dirname(outPath), { recursive: true });

  if (mode === 'dry-run') {
    const dryRunPath = outPath.replace(/\.json$/, '') + '.dry-run.json';
    await writeFile(
      dryRunPath,
      `${JSON.stringify(
        {
          note: 'Dry run only. This is NOT a Clerk user map; no Clerk users were created.',
          clerkSecretConfigured: Boolean(secretKey),
          users: plan.candidates,
        },
        null,
        2,
      )}\n`,
    );
    console.log(
      JSON.stringify(
        {
          level: 'info',
          msg: 'clerk_user_plan_dry_run',
          clerkSecretConfigured: Boolean(secretKey),
          users: plan.candidates.length,
          problems: plan.problems,
          output: dryRunPath,
        },
        null,
        2,
      ),
    );
    if (plan.problems.length > 0) {
      process.exitCode = 1;
    }
    return;
  }

  if (plan.problems.length > 0) {
    throw new Error(
      `Fix these user problems before creating Clerk users:\n- ${plan.problems.join('\n- ')}`,
    );
  }

  const result = await migrateUsersToClerk(plan, {
    secretKey: secretKey as string,
    ...(process.env.CLERK_TEMP_PASSWORD
      ? { tempPassword: process.env.CLERK_TEMP_PASSWORD }
      : {}),
  });

  if (result.failed > 0) {
    throw new Error(
      `Clerk created ${result.created}, found ${result.existing}, failed ${result.failed}. ` +
        `No user-map.json was written. Details: ${JSON.stringify(result.details.filter((d) => d.action === 'failed'))}`,
    );
  }

  await writeFile(outPath, `${JSON.stringify(result.map, null, 2)}\n`);
  await chmod(outPath, 0o600);
  const detailsPath = outPath.replace(/\.json$/, '') + '.details.json';
  await writeFile(detailsPath, `${JSON.stringify(result.details, null, 2)}\n`);

  console.log(
    JSON.stringify(
      {
        level: 'info',
        msg: 'clerk_users_migrated',
        created: result.created,
        existing: result.existing,
        failed: result.failed,
        userMap: outPath,
        details: detailsPath,
        tempPasswordUsed: Boolean(process.env.CLERK_TEMP_PASSWORD),
      },
      null,
      2,
    ),
  );
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(
      JSON.stringify({ level: 'error', msg: 'clerk_migration_failed', message }),
    );
    process.exitCode = 1;
  });
}
