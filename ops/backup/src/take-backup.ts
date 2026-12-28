import { encrypt, sha256 } from './crypto.ts';
import { dumpDatabase } from './database.ts';
import {
  type ArchivedFile,
  type Inventory,
  type Manifest,
  PHOTOS,
  RUNS,
  completeRuns,
  readArchive,
  readManifest,
  runId,
  runTime,
} from './runs.ts';
import type { Storage } from './storage.ts';

const DAY = 24 * 60 * 60 * 1000;
const KEEP_FOR = 30 * DAY;
/** Longer than the bucket's 7-day lock, which refuses earlier deletes. */
const KEEP_LEFTOVERS_FOR = 8 * DAY;

export interface BackupOptions {
  databaseUrl: string;
  photos: Storage;
  backups: Storage;
  recipient: string;
}

type ArchivedPhoto = Inventory['photos'][number];

async function archivePhotos(options: BackupOptions): Promise<ArchivedPhoto[]> {
  const { photos, backups, recipient } = options;
  const archived = new Set((await backups.list(PHOTOS)).map((file) => file.key));
  const result: ArchivedPhoto[] = [];
  for (const { key, etag } of await photos.list('')) {
    const photo = await photos.get(key);
    if (!photo) continue; // Deleted since the listing.
    const archive = `${PHOTOS}${sha256(`${key}\n${etag}`)}.age`;
    if (!archived.has(archive)) await backups.put(archive, await encrypt(photo.body, recipient));
    result.push({ key, archive, contentType: photo.contentType, sha256: sha256(photo.body) });
  }
  return result;
}

async function store(
  { backups, recipient }: BackupOptions,
  key: string,
  data: Buffer,
): Promise<ArchivedFile> {
  const body = await encrypt(data, recipient);
  const file = { key, size: body.length, sha256: sha256(body) };
  await backups.put(key, body);
  await readArchive(backups, file);
  return file;
}

/** Deletes runs past their retention, and leftovers no kept run refers to. */
async function prune(backups: Storage, now: Date): Promise<number> {
  const complete = await completeRuns(backups);
  const newest = complete.at(-1);
  const age = (date: Date) => now.getTime() - date.getTime();
  const kept = new Set(complete.filter((id) => id === newest || age(runTime(id)) <= KEEP_FOR));

  const expired = (await backups.list(RUNS)).filter(({ key, modifiedAt }) => {
    const id = key.split('/')[2]!;
    return !kept.has(id) && age(modifiedAt) > (complete.includes(id) ? KEEP_FOR : KEEP_LEFTOVERS_FOR);
  });
  // The manifest goes first, so a half-deleted run never looks complete.
  expired.sort((a, b) => Number(b.key.endsWith('manifest.json')) - Number(a.key.endsWith('manifest.json')));

  const inUse = new Set<string>();
  for (const id of kept) {
    for (const photo of (await readManifest(backups, id)).photos) inUse.add(photo);
  }
  const unused = (await backups.list(PHOTOS)).filter(
    ({ key, modifiedAt }) => !inUse.has(key) && age(modifiedAt) > KEEP_LEFTOVERS_FOR,
  );

  for (const { key } of [...expired, ...unused]) await backups.delete(key);
  return expired.length + unused.length;
}

export async function takeBackup(options: BackupOptions, now = new Date()) {
  const { dump, inventory: database, takenAt, photoKeys } = await dumpDatabase(options.databaseUrl);
  const photos = await archivePhotos(options);
  const stored = new Set(photos.map((photo) => photo.key));
  const inventory: Inventory = {
    database,
    photos,
    missingPhotos: photoKeys.filter((key) => !stored.has(key)),
  };

  const id = runId(takenAt);
  const manifest: Manifest = {
    id,
    takenAt: takenAt.toISOString(),
    database: await store(options, `${RUNS}${id}/database.dump.age`, dump),
    inventory: await store(
      options,
      `${RUNS}${id}/inventory.json.age`,
      Buffer.from(JSON.stringify(inventory)),
    ),
    photos: photos.map((photo) => photo.archive),
  };
  await options.backups.put(
    `${RUNS}${id}/manifest.json`,
    Buffer.from(JSON.stringify(manifest)),
    'application/json',
  );

  return {
    id,
    tables: Object.keys(database.tables).length,
    databaseBytes: manifest.database.size,
    photos: photos.length,
    missingPhotos: inventory.missingPhotos.length,
    pruned: await prune(options.backups, now),
  };
}
