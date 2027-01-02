import { and, eq, inArray } from 'drizzle-orm';
import type { ItemPhoto, SaveItemPhotoInput } from '@bluetape/core/contracts/itemPhotos';
import { itemKey } from '@bluetape/core/items';
import type { Database } from '../db/client.js';
import { files, itemPhotos } from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import { requireActiveFamily } from './today.js';

const columns = {
  item: itemPhotos.item,
  photoId: itemPhotos.photoId,
  thumbnailPhotoId: itemPhotos.thumbnailPhotoId,
};

export async function listItemPhotos(db: Database, userId: string): Promise<ItemPhoto[]> {
  const { familyId } = await requireActiveFamily(db, userId);
  return db.select(columns).from(itemPhotos).where(eq(itemPhotos.familyId, familyId));
}

/** Anyone in the family can show what a thing looks like. A new photo takes the old one's place. */
export async function saveItemPhoto(
  db: Database,
  userId: string,
  { name, photoId, thumbnailPhotoId }: SaveItemPhotoInput,
): Promise<ItemPhoto> {
  const { familyId } = await requireActiveFamily(db, userId);
  const wanted = [...new Set([photoId, thumbnailPhotoId].filter((id) => id !== null))];
  const found = await db
    .select({ id: files.id })
    .from(files)
    .where(and(eq(files.familyId, familyId), inArray(files.id, wanted)));
  if (found.length !== wanted.length) throw new AppError(404, 'not_found', 'File not found');

  const photo = { photoId, thumbnailPhotoId, updatedBy: userId, updatedAt: Date.now() };
  const [saved] = await db
    .insert(itemPhotos)
    .values({ familyId, item: itemKey(name), ...photo })
    .onConflictDoUpdate({ target: [itemPhotos.familyId, itemPhotos.item], set: photo })
    .returning(columns);
  return saved!;
}
