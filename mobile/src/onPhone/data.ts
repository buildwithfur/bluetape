import type { GroceryItem, Page, Routine, Task } from '@bluetape/core/contracts';
import type { ItemPhoto } from '@bluetape/core/contracts/itemPhotos';
import type { BringInput } from '@bluetape/core/contracts/bring';
import { MAX_GROCERY_COUNT, groceryCount } from '@bluetape/core/contracts/grocery';

/** The one person, and the "family", of an app used without an account. */
export const ME = 'me';
export const THIS_PHONE = 'this-phone';

export interface PhoneRoutine extends Routine {
  /** The days it was ticked. */
  doneOn: string[];
}

/** Everything kept on the phone of someone without an account. */
export interface PhoneData {
  version: 1;
  /** Someone has signed in since, so this waits to be brought to their family. */
  signedIn: boolean;
  tasks: Task[];
  routines: PhoneRoutine[];
  shopping: GroceryItem[];
  itemPhotos: ItemPhoto[];
  pages: Page[];
  /** Photos already sent, by `sentKey`, so that trying again doesn't send them twice. */
  sent: Record<string, string>;
}

export const EMPTY: PhoneData = {
  version: 1,
  signedIn: false,
  tasks: [],
  routines: [],
  shopping: [],
  itemPhotos: [],
  pages: [],
  sent: {},
};

/** Which parts to bring. */
export interface Parts {
  tasks: boolean;
  shopping: boolean;
  notes: boolean;
}

export const ALL: Parts = { tasks: true, shopping: true, notes: true };

/** How much there is of each part. What is done or bought isn't counted. */
export function countParts({ tasks, routines, shopping, pages }: PhoneData) {
  return {
    tasks: tasks.filter(({ status }) => status === 'pending').length + routines.length,
    shopping: shopping.filter(({ status }) => status === 'pending').length,
    notes: pages.length,
  };
}

/** Repeats and house rules are for the people who run a family. A plain member can't bring them. */
export const forMember = (data: PhoneData): PhoneData => ({
  ...data,
  routines: [],
  pages: data.pages.filter(({ type }) => type !== 'rule'),
});

/** The parts that were picked, with what is done or bought in them. */
export const pickParts = (data: PhoneData, parts: Parts): PhoneData => ({
  ...data,
  tasks: parts.tasks ? data.tasks : [],
  routines: parts.tasks ? data.routines : [],
  shopping: parts.shopping ? data.shopping : [],
  itemPhotos: parts.shopping ? data.itemPhotos : [],
  pages: parts.notes ? data.pages : [],
});

type WithPhoto = { photoId: string | null; thumbnailPhotoId: string | null };

/** Every photo that something shows. */
export const photosIn = ({ pages, itemPhotos }: PhoneData): string[] => [
  ...new Set(
    [...pages, ...itemPhotos]
      .flatMap(({ photoId, thumbnailPhotoId }: WithPhoto) => [photoId, thumbnailPhotoId])
      .filter((id) => id !== null),
  ),
];

export const sentKey = (familyId: string, photoId: string) => `${familyId}/${photoId}`;

/** What the server gets. `sentPhoto` gives a photo's ID there, or null when its file is gone. */
export function toBring(
  data: PhoneData,
  sentPhoto: (photoId: string) => string | null,
): BringInput {
  const photos = ({ photoId, thumbnailPhotoId }: WithPhoto) => ({
    photoId: photoId && sentPhoto(photoId),
    thumbnailPhotoId: thumbnailPhotoId && sentPhoto(thumbnailPhotoId),
  });
  return {
    tasks: data.tasks.map(({ familyId: _f, assigneeId: _a, createdBy: _c, reminder: _r, ...task }) => task),
    routines: data.routines.map(
      ({
        familyId: _f,
        assigneeId: _a,
        createdBy: _c,
        reminder: _r,
        dayOfWeek: _d,
        pageId: _p,
        ...routine
      }) => routine,
    ),
    shopping: data.shopping.map(
      ({ familyId: _f, quantity: _q, addedBy: _a, boughtBy: _b, ...item }) => ({
        ...item,
        count: Math.min(MAX_GROCERY_COUNT, groceryCount({ ...item, quantity: null })),
      }),
    ),
    itemPhotos: data.itemPhotos.flatMap(({ item, ...photo }) => {
      const { photoId, thumbnailPhotoId } = photos(photo);
      return photoId ? [{ item, photoId, thumbnailPhotoId }] : [];
    }),
    pages: data.pages.map(
      ({ familyId: _f, slug: _s, createdBy: _c, updatedBy: _u, createdAt, ...page }) => ({
        ...page,
        ...photos(page),
        createdAt: createdAt ?? page.updatedAt,
      }),
    ),
  };
}
