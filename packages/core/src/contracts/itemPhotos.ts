import { z } from 'zod';
import { idSchema, linkedTextSchema } from './common.js';

/** The family's own photo of something to buy. It shows wherever that thing is named. */
export const itemPhotoSchema = z.object({
  /** From `itemKey`. */
  item: z.string(),
  photoId: idSchema,
  thumbnailPhotoId: idSchema.nullable(),
});

export type ItemPhoto = z.infer<typeof itemPhotoSchema>;

/** `PUT /item-photos` */
export const saveItemPhotoSchema = z.object({
  name: linkedTextSchema(200).min(1),
  photoId: idSchema,
  thumbnailPhotoId: idSchema.nullable(),
});

export type SaveItemPhotoInput = z.infer<typeof saveItemPhotoSchema>;
