import { sha256 } from './crypto.ts';
import type { DatabaseInventory } from './database.ts';
import type { Storage } from './storage.ts';

/**
 * Layout of the backup bucket:
 *
 *   v1/runs/<time>/database.dump.age   the whole database
 *   v1/runs/<time>/inventory.json.age  what a restore must match
 *   v1/runs/<time>/manifest.json       written last, so a run without it is incomplete
 *   v1/photos/<hash>.age               one copy per photo, shared by the runs that list it
 */
export const RUNS = 'v1/runs/';
export const PHOTOS = 'v1/photos/';

export interface ArchivedFile {
  key: string;
  size: number;
  sha256: string;
}

export interface Manifest {
  id: string;
  takenAt: string;
  database: ArchivedFile;
  inventory: ArchivedFile;
  /** Keys of the archived photos. Their original names are in the inventory. */
  photos: string[];
}

export interface Inventory {
  database: DatabaseInventory;
  photos: { key: string; archive: string; contentType?: string; sha256: string }[];
  /** Photos the database lists that storage did not have when the run was taken. */
  missingPhotos: string[];
}

export const runId = (takenAt: Date): string => takenAt.toISOString().replaceAll(':', '-');
export const runTime = (id: string): Date =>
  new Date(id.replace(/T(\d\d)-(\d\d)-/, 'T$1:$2:'));

export async function readManifest(storage: Storage, id: string): Promise<Manifest> {
  const file = await storage.get(`${RUNS}${id}/manifest.json`);
  if (!file) throw new Error(`There is no complete backup named ${id}`);
  return JSON.parse(file.body.toString()) as Manifest;
}

/** Ids of the complete runs, oldest first. */
export async function completeRuns(storage: Storage): Promise<string[]> {
  return (await storage.list(RUNS))
    .filter((file) => file.key.endsWith('/manifest.json'))
    .map((file) => file.key.split('/')[2]!)
    .sort();
}

export async function readArchive(storage: Storage, file: ArchivedFile): Promise<Buffer> {
  const stored = await storage.get(file.key);
  if (!stored) throw new Error(`${file.key} is missing`);
  if (sha256(stored.body) !== file.sha256) throw new Error(`${file.key} is damaged`);
  return stored.body;
}
