import { isDeepStrictEqual } from 'node:util';
import { decrypt, sha256 } from './crypto.ts';
import { readInventory, restoreDatabase } from './database.ts';
import { type Inventory, completeRuns, readArchive, readManifest } from './runs.ts';
import type { Storage } from './storage.ts';

export interface RestoreOptions {
  backups: Storage;
  /** An empty database. */
  databaseUrl: string;
  /** File holding the private age key. */
  identityFile: string;
  /** A run id; the newest complete run when absent. */
  id?: string;
  /** Where to put the photos back. When absent they are only checked. */
  photos?: Storage;
}

export async function restoreBackup(options: RestoreOptions) {
  const { backups, databaseUrl, identityFile, photos } = options;
  const id = options.id ?? (await completeRuns(backups)).at(-1);
  if (!id) throw new Error('There is no complete backup');

  const manifest = await readManifest(backups, id);
  const open = async (file: Parameters<typeof readArchive>[1]) =>
    decrypt(await readArchive(backups, file), identityFile);
  const inventory = JSON.parse((await open(manifest.inventory)).toString()) as Inventory;

  await restoreDatabase(databaseUrl, await open(manifest.database));
  if (!isDeepStrictEqual(await readInventory(databaseUrl), inventory.database)) {
    throw new Error('The restored database does not match the backup');
  }

  const present = new Set((await photos?.list(''))?.map((file) => file.key));
  let photosRestored = 0;
  for (const photo of inventory.photos) {
    const archive = await backups.get(photo.archive);
    if (!archive) throw new Error(`${photo.archive} is missing`);
    const body = await decrypt(archive.body, identityFile);
    if (sha256(body) !== photo.sha256) throw new Error(`${photo.archive} does not match its photo`);
    if (photos && !present.has(photo.key)) {
      await photos.put(photo.key, body, photo.contentType);
      photosRestored += 1;
    }
  }

  const tables = Object.values(inventory.database.tables);
  return {
    id,
    tables: tables.length,
    rows: tables.reduce((sum, table) => sum + table.rows, 0),
    photosChecked: inventory.photos.length,
    photosRestored,
    missingPhotos: inventory.missingPhotos.length,
  };
}
