import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildPlan,
  loadExport,
  normalizeUserMap,
  runMigration,
  type ConvexExport,
  type FileUploader,
  type MigrationPlan,
} from '../scripts/import-convex.js';
import {
  buildUserPlan,
  migrateUsersToClerk,
} from '../scripts/clerk-migrate-users.js';
import {
  createLocalImageProbe,
  verifyParity,
  type DuplicateSlug,
  type ForeignKeyViolation,
  type ParityDb,
} from '../scripts/verify-parity.js';

const FIXTURE = fileURLToPath(
  new URL('./fixtures/convex-export/', import.meta.url),
);

const USER_MAP = {
  convex_user_1: 'user_clerk_1',
  convex_user_2: 'user_clerk_2',
  convex_user_3: 'user_clerk_3',
};

const tempDirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'bluetape-migration-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

async function loadFixture(): Promise<ConvexExport> {
  return loadExport(FIXTURE);
}

async function sqlSnapshot(dir: string): Promise<Record<string, string>> {
  const names = (await readdir(dir)).filter((name) => /^\d{3}_.*\.sql$/.test(name));
  const snapshot: Record<string, string> = {};
  for (const name of names.sort()) {
    snapshot[name] = await readFile(join(dir, name), 'utf8');
  }
  return snapshot;
}

function planFor(exp: ConvexExport): MigrationPlan {
  return buildPlan(exp, USER_MAP);
}

/** In-memory ParityDb so the migration test never needs Postgres. */
function fakeDb(
  plan: MigrationPlan,
  overrides: {
    counts?: Partial<Record<string, number>>;
    duplicates?: DuplicateSlug[];
    fks?: ForeignKeyViolation[];
    rowPatch?: Record<string, Record<string, unknown>>;
  } = {},
): ParityDb {
  return {
    async count(table) {
      return overrides.counts?.[table] ?? plan.counts[table];
    },
    async duplicateSlugs() {
      return overrides.duplicates ?? [];
    },
    async foreignKeyViolations() {
      return overrides.fks ?? [];
    },
    async fetchRows(table, ids) {
      const map = new Map<string, Record<string, unknown>>();
      for (const row of plan.tables[table]) {
        if (!ids.includes(row.id)) continue;
        const values: Record<string, unknown> = { ...row.values };
        Object.assign(values, overrides.rowPatch?.[`${table}/${row.id}`] ?? {});
        map.set(row.id, values);
      }
      return map;
    },
  };
}

describe('user mapping', () => {
  it('requires a Clerk user map and refuses unmapped user-owned rows', async () => {
    const exp = await loadFixture();
    expect(() => buildPlan(exp, undefined)).toThrow(/user map is required/i);
    expect(() => buildPlan(exp, {})).toThrow(/empty/i);
    expect(() =>
      buildPlan(exp, { convex_user_1: 'user_clerk_1' }),
    ).toThrow(/orphans/i);
    expect(() =>
      buildPlan(exp, {
        ...USER_MAP,
        convex_user_1: 'not-a-clerk-id',
      }),
    ).toThrow(/Clerk user ID/i);
  });

  it('accepts object and array user maps and rejects duplicate mappings', () => {
    expect(
      normalizeUserMap([
        { convexUserId: 'convex_user_1', clerkUserId: 'user_clerk_1' },
      ]),
    ).toEqual({ convex_user_1: 'user_clerk_1' });
    expect(() =>
      normalizeUserMap({
        convex_user_1: 'user_same',
        convex_user_2: 'user_same',
      }),
    ).toThrow(/mapped from both/i);
  });
});

describe('SQL generation', () => {
  it('preserves IDs/FKs and emits parents-first, idempotent SQL files', async () => {
    const exp = await loadFixture();
    const out = join(await tempDir(), 'sql');
    const result = await runMigration(exp, USER_MAP, { outDir: out, dryRun: true });

    expect(result.counts.users).toBe(3);
    expect(result.counts.families).toBe(2);
    expect(result.counts.pages).toBe(3);
    expect(result.pendingFilesSql).toBe('040_files.pending.sql');

    const snapshot = await sqlSnapshot(out);
    expect(Object.keys(snapshot)).toEqual([
      '010_users.sql',
      '020_families.sql',
      '030_family_members.sql',
      '040_files.pending.sql',
      '050_pages.sql',
      '060_links.sql',
      '070_routines.sql',
      '080_routine_completions.sql',
      '090_tasks.sql',
      '100_recipes.sql',
      '110_recipe_ingredients.sql',
      '120_recipe_steps.sql',
      '130_recipe_import_jobs.sql',
      '140_grocery_items.sql',
      '150_user_profiles.sql',
      '160_content_translations.sql',
      '170_api_keys.sql',
    ]);

    const allSql = Object.values(snapshot).join('\n');
    expect(allSql).not.toMatch(/\bBEGIN\b|\bCOMMIT\b/);
    expect(allSql).not.toContain('do-not-write-this-value');
    expect(allSql).not.toContain('secret_1');
    expect(allSql).not.toContain('session_1');
    expect(allSql).not.toContain('account_1');

    const users = snapshot['010_users.sql'];
    expect(users).toContain("'user_clerk_1'");
    expect(users).toContain("'convex_user_1'");
    expect(users).toMatch(/\('user_clerk_1', 'ada@example\.com'/);

    const pages = snapshot['050_pages.sql'];
    expect(pages).toContain("'page_1'");
    expect(pages).toContain("'family_1'");
    expect(pages).toContain("'user_clerk_1'");
    expect(pages).toContain("'storage_png'");
    expect(pages).toContain('ON CONFLICT DO NOTHING');
    expect(pages).toMatch(/TRUE/);
    expect(pages).toMatch(/FALSE/);

    const families = snapshot['020_families.sql'];
    expect(families).not.toContain("'convex_user_1', 'invite_alpha'");
    expect(families).toContain("'user_clerk_1'");

    const inserts = allSql.match(/INSERT INTO/g) ?? [];
    expect(inserts.length).toBeGreaterThan(20);
    expect((allSql.match(/ON CONFLICT DO NOTHING/g) ?? []).length).toBe(
      inserts.length,
    );

    const manifest = JSON.parse(
      await readFile(join(out, 'manifest.json'), 'utf8'),
    ) as {
      counts: Record<string, number>;
      skippedUnreferencedStorageIds: string[];
      secretNames: string[];
      skippedConvexTables: string[];
    };
    expect(manifest.counts.pages).toBe(3);
    expect(manifest.skippedUnreferencedStorageIds).toEqual(['storage_orphan']);
    expect(manifest.secretNames).toEqual(['OPENROUTER_API_KEY']);
    expect(manifest.skippedConvexTables).toEqual(
      expect.arrayContaining(['secrets', 'authSessions', 'authAccounts']),
    );
  });

  it('is byte-for-byte idempotent across runs', async () => {
    const exp = await loadFixture();
    const first = join(await tempDir(), 'one');
    const second = join(await tempDir(), 'two');
    await runMigration(exp, USER_MAP, { outDir: first, dryRun: true });
    await runMigration(exp, USER_MAP, { outDir: second, dryRun: true });
    expect(await sqlSnapshot(first)).toEqual(await sqlSnapshot(second));
  });

  it('flattens booleans and the four translation states', async () => {
    const exp = await loadFixture();
    const plan = planFor(exp);
    const page = (id: string) =>
      plan.tables.pages.find((row) => row.id === id)?.values;
    expect(page('page_1')?.pinned_to_today).toBe(true);
    expect(page('page_2')?.pinned_to_today).toBe(false);
    expect(plan.tables.routines[0].values.is_active).toBe(true);
    expect(plan.tables.routines[1].values.is_active).toBe(false);
    expect(plan.tables.user_profiles[0].values.auto_translate_enabled).toBe(true);
    expect(plan.tables.user_profiles[1].values.auto_translate_enabled).toBe(false);

    const translations = new Map(
      plan.tables.content_translations.map((row) => [row.id, row.values]),
    );
    expect(translations.get('translation_1')).toMatchObject({
      status: 'pending',
      lease_expires_at: 1700000065000,
      translated_text: null,
    });
    expect(translations.get('translation_2')).toMatchObject({
      status: 'ready',
      translated_text: 'Beli susu dan roti.',
      detected_source_locale: 'en',
      lease_expires_at: null,
    });
    expect(translations.get('translation_3')).toMatchObject({
      status: 'source_is_target',
      provider: 'openrouter',
      translated_text: null,
    });
    expect(translations.get('translation_4')).toMatchObject({
      status: 'failed',
      error_code: 'timeout',
      retry_after: 1700000070000,
    });

    const out = join(await tempDir(), 'translations-sql');
    await runMigration(exp, USER_MAP, { outDir: out, dryRun: true });
    const sql = await readFile(
      join(out, '160_content_translations.sql'),
      'utf8',
    );
    expect(sql).toContain("'translation_2'");
    expect(sql).toContain("'ready'");
    expect(sql).toContain("'Beli susu dan roti.'");
  });
});

describe('file manifest and R2 gate', () => {
  it('derives family ownership and skips unreferenced storage', async () => {
    const exp = await loadFixture();
    const plan = planFor(exp);
    expect(plan.files.map((file) => file.id)).toEqual([
      'storage_jpg',
      'storage_png',
      'storage_webp',
    ]);
    expect(plan.files.every((file) => file.familyId === 'family_1')).toBe(true);
    expect(plan.skippedStorageIds).toEqual(['storage_orphan']);
    expect(exp.checksums['_storage/documents.jsonl']).toMatch(/^[0-9a-f]{64}$/);
  });

  it('writes files.pending.sql unless uploads succeed, then files.sql', async () => {
    const exp = await loadFixture();
    const pendingOut = join(await tempDir(), 'pending');
    await runMigration(exp, USER_MAP, { outDir: pendingOut, dryRun: true });
    expect(
      (await readdir(pendingOut)).includes('040_files.pending.sql'),
    ).toBe(true);
    expect((await readdir(pendingOut)).includes('040_files.sql')).toBe(false);

    const uploaded: string[] = [];
    const uploader: FileUploader = {
      async upload(file) {
        uploaded.push(file.key);
      },
    };
    const uploadedOut = join(await tempDir(), 'uploaded');
    const result = await runMigration(exp, USER_MAP, {
      outDir: uploadedOut,
      uploader,
    });
    expect(uploaded.sort()).toEqual(['storage_jpg', 'storage_png', 'storage_webp']);
    expect(result.pendingFilesSql).toBeNull();
    const filesSql = await readFile(
      join(uploadedOut, '040_files.sql'),
      'utf8',
    );
    expect(filesSql).toContain("'storage_png'");
    expect(filesSql).toContain("'family_1'");
    expect((await readdir(uploadedOut)).includes('040_files.pending.sql')).toBe(
      false,
    );
  });

  it('removes a stale files.sql when re-run in manifest mode', async () => {
    const exp = await loadFixture();
    const out = join(await tempDir(), 'rerun');
    const uploader: FileUploader = { async upload() {} };
    await runMigration(exp, USER_MAP, { outDir: out, uploader });
    expect((await readdir(out)).includes('040_files.sql')).toBe(true);
    await runMigration(exp, USER_MAP, { outDir: out, dryRun: true });
    expect((await readdir(out)).includes('040_files.sql')).toBe(false);
    expect((await readdir(out)).includes('040_files.pending.sql')).toBe(true);
  });

  it('does not write files SQL when an upload fails', async () => {
    const exp = await loadFixture();
    const out = join(await tempDir(), 'failed');
    const uploader: FileUploader = {
      async upload() {
        throw new Error('R2 rejected the object');
      },
    };
    await expect(
      runMigration(exp, USER_MAP, { outDir: out, uploader }),
    ).rejects.toThrow(/R2 rejected/);
    expect((await readdir(out)).includes('040_files.sql')).toBe(false);
    expect((await readdir(out)).includes('040_files.pending.sql')).toBe(false);
  });
});

describe('verify-parity', () => {
  it('passes a matching database and local image hashes', async () => {
    const exp = await loadFixture();
    const plan = planFor(exp);
    const report = await verifyParity(plan, fakeDb(plan), createLocalImageProbe());
    expect(report.ok).toBe(true);
    expect(report.counts.find((row) => row.table === 'pages')).toMatchObject({
      expected: 3,
      actual: 3,
    });
    expect(report.images).toHaveLength(3);
    expect(report.images.every((image) => image.mode === 'local' && image.ok)).toBe(
      true,
    );
  });

  it('catches count mismatches, duplicate slugs, FK breaks, and field drift', async () => {
    const exp = await loadFixture();
    const plan = planFor(exp);
    const report = await verifyParity(
      plan,
      fakeDb(plan, {
        counts: { pages: 2 },
        duplicates: [{ familyId: 'family_1', slug: 'welcome', count: 2 }],
        fks: [
          {
            constraint: 'links_source_page_id_pages_id_fk',
            childTable: 'links',
            childColumn: 'source_page_id',
            parentTable: 'pages',
            parentColumn: 'id',
            missing: 1,
          },
        ],
        rowPatch: { 'pages/page_1': { title: 'Drifted title' } },
      }),
      createLocalImageProbe(),
    );
    expect(report.ok).toBe(false);
    expect(report.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        'count_mismatch',
        'duplicate_slug',
        'fk_violation',
        'row_hash_mismatch',
      ]),
    );
  });

  it('fails image verification when an object is missing', async () => {
    const exp = await loadFixture();
    const plan = planFor(exp);
    const report = await verifyParity(plan, fakeDb(plan), {
      mode: 'r2',
      async probe() {
        return { ok: false, detail: 'not found in R2' };
      },
    });
    expect(report.ok).toBe(false);
    expect(report.issues.every((issue) => issue.code === 'image_missing')).toBe(
      true,
    );
  });

  it('refuses unknown non-system Convex tables instead of dropping them', async () => {
    const copy = join(await tempDir(), 'unknown-table');
    await cp(FIXTURE, copy, { recursive: true });
    await mkdir(join(copy, 'mysteryTable'), { recursive: true });
    await writeFile(
      join(copy, 'mysteryTable', 'documents.jsonl'),
      `${JSON.stringify({ _id: 'mystery_1', _creationTime: 1700000000000 })}\n`,
    );
    const exp = await loadExport(copy);
    expect(() => planFor(exp)).toThrow(/does not know/i);
  });

  it('rejects an export with duplicate (family_id, slug) before writing SQL', async () => {
    const copy = join(await tempDir(), 'duplicate-export');
    await cp(FIXTURE, copy, { recursive: true });
    const page = {
      _id: 'page_duplicate_slug',
      _creationTime: 1700000013000,
      familyId: 'family_1',
      title: 'Welcome again',
      slug: 'welcome',
      type: 'item',
      content: 'Duplicate slug.',
      createdBy: 'convex_user_1',
      updatedBy: 'convex_user_1',
      updatedAt: 1700000013000,
    };
    const pagePath = join(copy, 'pages', 'documents.jsonl');
    const existing = await readFile(pagePath, 'utf8');
    await writeFile(pagePath, `${existing}${JSON.stringify(page)}\n`);

    const exp = await loadExport(copy);
    expect(() => planFor(exp)).toThrow(/duplicate unique keys|family_id,slug/i);
  });
});

describe('Clerk user planning', () => {
  it('plans users without logging or writing secrets', async () => {
    const exp = await loadFixture();
    const plan = buildUserPlan(exp.tables.users ?? [], exp.tables.userProfiles ?? [], {
      acceptUsernameRewrites: true,
    });
    expect(plan.candidates.map((candidate) => candidate.convexUserId)).toEqual([
      'convex_user_1',
      'convex_user_2',
      'convex_user_3',
    ]);
    expect(plan.candidates[2]).toMatchObject({
      email: null,
      username: 'cyber',
    });
    expect(plan.candidates[1]?.username).toMatch(/^user_/);
    expect(plan.problems).toEqual([]);

    const calls: unknown[] = [];
    const result = await migrateUsersToClerk(plan, {
      secretKey: 'sk_test_not_logged',
      create: (() => ({
        users: {
          async getUserList(params: { externalId: string[] }) {
            calls.push(params);
            return { data: [] };
          },
          async createUser(params: { externalId: string }) {
            return { id: `user_clerk_${params.externalId.slice(-1)}` };
          },
        },
      })) as never,
    });
    expect(result.created).toBe(3);
    expect(result.failed).toBe(0);
    expect(result.map.convex_user_1).toBe('user_clerk_1');
    expect(JSON.stringify(result)).not.toContain('sk_test_not_logged');
  });

  it.each([
    { status: 'verified', externalId: null, joins: true },
    { status: 'unverified', externalId: null, joins: false },
    { status: 'verified', externalId: 'someone_else', joins: false },
  ])(
    'joins an account made in the new app only by a free, verified email: %o',
    async ({ status, externalId, joins }) => {
      const exp = await loadFixture();
      const plan = buildUserPlan(exp.tables.users ?? [], exp.tables.userProfiles ?? [], {
        acceptUsernameRewrites: true,
      });
      const person = plan.candidates.find((candidate) => candidate.email)!;
      const result = await migrateUsersToClerk(
        { ...plan, candidates: [person] },
        {
          secretKey: 'sk_test_not_logged',
          create: (() => ({
            users: {
              getUserList: async (params: { emailAddress?: string[] }) => ({
                data: params.emailAddress
                  ? [
                      {
                        id: 'user_signed_up',
                        externalId,
                        emailAddresses: [
                          {
                            emailAddress: person.email!.toUpperCase(),
                            verification: { status },
                          },
                        ],
                      },
                    ]
                  : [],
              }),
              createUser: async () => ({ id: 'user_created' }),
            },
          })) as never,
        },
      );
      expect(result.map[person.convexUserId]).toBe(joins ? 'user_signed_up' : 'user_created');
    },
  );

  it('requires an explicit rewrite flag for Clerk-incompatible usernames', async () => {
    const exp = await loadFixture();
    const profiles = (exp.tables.userProfiles ?? []).map((profile) =>
      profile._id === 'profile_3' ? { ...profile, username: 'cy.tan' } : profile,
    );
    const blocked = buildUserPlan(exp.tables.users ?? [], profiles);
    expect(blocked.problems.join('\n')).toMatch(/cy\.tan/);

    const allowed = buildUserPlan(exp.tables.users ?? [], profiles, {
      acceptUsernameRewrites: true,
    });
    expect(allowed.problems).toEqual([]);
    expect(allowed.candidates[2].username).toBe('cy_tan');
  });
});
