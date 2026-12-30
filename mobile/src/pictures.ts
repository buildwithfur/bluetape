import { commonItem, commonItemNamed, itemKey } from '@bluetape/core/items';
import { COMMON_ITEM } from '@bluetape/core/wiki';
import { useItemPhotos, useLinkTargets, type FamilyTarget } from './api';
import { itemIcon } from './itemIcon';
import type { ItemIconName } from './itemIconDrawings';
import { linkedThing, linksOf } from './links';

export interface Picture {
  fileId: string | null;
  url: string | null;
  /** The drawing for something to buy, for when there is no photo. */
  icon: ItemIconName;
}

const NONE: Picture = { fileId: null, url: null, icon: 'other' };

/** Offered on an empty list. No common item, as it is any of several. */
const ANY_FRUIT = new Set(['fruit', 'buah', 'သစ်သီး']);

/** Finds the family's own picture of a thing. */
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
      ? { fileId: own(`item:${id}`), url: null, icon: itemIcon(commonItem(id)) }
      : { ...NONE, ...photo };

  return {
    ofThing,
    /** For a name on the shopping list, with or without a link in it. */
    ofName: (name: string): Picture => {
      const fileId = own(itemKey(name));
      const common = commonItemNamed(name);
      if (fileId || common) return { fileId, url: null, icon: itemIcon(common) };
      const [thing] = linksOf(name).map(({ target }) => linkedThing(target, targets));
      if (thing) return ofThing(thing);
      return ANY_FRUIT.has(name.trim().toLowerCase()) ? { ...NONE, icon: 'fruit' } : NONE;
    },
  };
}
