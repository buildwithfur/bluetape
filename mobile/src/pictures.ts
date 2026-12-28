import { commonItemNamed, itemKey } from '@bluetape/core/items';
import { COMMON_ITEM } from '@bluetape/core/wiki';
import { commonPictureUrl, useItemPhotos, useLinkTargets, type FamilyTarget } from './api';
import { linkedThing, linksOf } from './links';

export interface Picture {
  fileId: string | null;
  url: string | null;
}

const NONE: Picture = { fileId: null, url: null };

/** Finds the picture of a thing: the family's own photo first, then the shared one. */
export function usePictures(size: 'small' | 'large' = 'small') {
  const photos = useItemPhotos().data;
  const targets = useLinkTargets().data;

  const own = (key: string): string | null => {
    const photo = photos?.get(key);
    if (!photo) return null;
    return size === 'small' ? (photo.thumbnailPhotoId ?? photo.photoId) : photo.photoId;
  };
  const ofThing = ({ id, type, photo }: FamilyTarget): Picture =>
    type === COMMON_ITEM
      ? { fileId: own(`item:${id}`), url: commonPictureUrl(id, size) }
      : (photo ?? NONE);

  return {
    ofThing,
    /** For a name on the shopping list, with or without a link in it. */
    ofName: (name: string): Picture => {
      const fileId = own(itemKey(name));
      const common = commonItemNamed(name);
      if (common) return { fileId, url: commonPictureUrl(common.id, size) };
      if (fileId) return { fileId, url: null };
      const [thing] = linksOf(name).map(({ target }) => linkedThing(target, targets));
      return thing ? ofThing(thing) : NONE;
    },
  };
}
