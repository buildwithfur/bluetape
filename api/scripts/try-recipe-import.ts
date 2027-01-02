/**
 * Imports real recipes through a running recipe worker, for a made-up family
 * that is deleted at the end, and prints how long each took and what it saved.
 * Makes paid calls. The worker must report to the API on the same database.
 *
 *   DATABASE_URL=... RECIPE_WORKER_URL=... RECIPE_WORKER_SECRET=... \
 *     npx tsx api/scripts/try-recipe-import.ts <en|id|my> <url> [url...]
 *
 * With the R2 variables set, it also deletes the photos it saved.
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { AI_CONSENT_VERSION } from '@bluetape/core/contracts';
import { createDb } from '../src/db/client.js';
import { users } from '../src/db/schema.js';
import { createFamily, removeFamily } from '../src/services/families.js';
import { createProfile, updateProfile } from '../src/services/profile.js';
import {
  createRecipeImport,
  getRecipe,
  getRecipeImport,
  recipeWorkerFromEnv,
} from '../src/services/recipes.js';
import { createR2StorageFromEnv } from '../src/storage/r2.js';

const LONGEST_IMPORT_MS = 5 * 60_000;

const [locale, ...urls] = process.argv.slice(2);
const worker = recipeWorkerFromEnv();
const { DATABASE_URL } = process.env;
if (!DATABASE_URL || !worker) throw new Error('Set the database and worker variables');
if (!locale || urls.length === 0) throw new Error('Give a language and at least one link');

const { db, pool } = createDb(DATABASE_URL);
const storage = process.env.R2_BUCKET ? createR2StorageFromEnv(process.env) : undefined;
const userId = `import-test-${randomUUID()}`;

async function importOne(url: string) {
  const started = Date.now();
  const { result } = await createRecipeImport(db, userId, { url }, worker);
  if (!result.jobId) throw new Error('No import was made');

  let found = await getRecipeImport(db, userId, result.jobId);
  while (
    ['queued', 'processing'].includes(found.job.status) &&
    Date.now() - started < LONGEST_IMPORT_MS
  ) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    found = await getRecipeImport(db, userId, result.jobId);
  }

  const { job } = found;
  const recipe = await getRecipe(db, userId, job.recipeId);
  console.log(
    JSON.stringify(
      {
        url,
        seconds: Math.round((Date.now() - started) / 1000),
        status: job.status,
        error: job.lastErrorCode,
        attempts: job.attemptCount,
        recipe,
      },
      null,
      2,
    ),
  );
}

try {
  await createProfile(db, userId, { displayName: 'Import test', locale });
  await updateProfile(db, userId, { aiConsent: true, aiConsentVersion: AI_CONSENT_VERSION });
  const family = await createFamily(db, userId, { name: 'Import test' });
  try {
    for (const url of urls) await importOne(url);
  } finally {
    await removeFamily(db, storage, family.id, userId);
  }
} finally {
  await db.delete(users).where(eq(users.id, userId));
  await pool.end();
}
