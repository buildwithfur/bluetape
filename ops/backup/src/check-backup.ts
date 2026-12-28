import { PHOTOS, completeRuns, readArchive, readManifest } from './runs.ts';
import type { Storage } from './storage.ts';

const HOUR = 60 * 60 * 1000;
/** Backups run every 12 hours, so this allows one late run but not a missed one. */
const MAX_AGE_HOURS = 18;

/** Fails unless a recent backup exists and all of its files are intact. */
export async function checkBackup(backups: Storage, now = new Date()) {
  const id = (await completeRuns(backups)).at(-1);
  if (!id) throw new Error('There is no complete backup');

  const manifest = await readManifest(backups, id);
  const hours = (now.getTime() - Date.parse(manifest.takenAt)) / HOUR;
  if (hours > MAX_AGE_HOURS) {
    throw new Error(`The newest backup is ${Math.floor(hours)} hours old`);
  }

  await readArchive(backups, manifest.database);
  await readArchive(backups, manifest.inventory);
  const archived = new Set((await backups.list(PHOTOS)).map((file) => file.key));
  const missing = manifest.photos.filter((key) => !archived.has(key));
  if (missing.length > 0) throw new Error(`${missing.length} archived photos are missing`);

  return { id, ageHours: Number(hours.toFixed(1)), photos: manifest.photos.length };
}
