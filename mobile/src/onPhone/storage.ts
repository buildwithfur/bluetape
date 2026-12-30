import { Directory, File, Paths } from 'expo-file-system';
import type { PhoneData } from './data';

/** Kept until the app is deleted, and in the phone's own backup. */
const folder = new Directory(Paths.document, 'on-this-phone');
const photos = new Directory(folder, 'photos');
// Made anew each time: moving a file changes what it points at.
const saved = () => new File(folder, 'data.json');
const written = () => new File(folder, 'data.new.json');

const photoFile = (id: string) => new File(photos, `${id}.jpg`);

export function readData(): PhoneData | null {
  const file = [saved(), written()].find(({ exists }) => exists);
  if (!file) return null;
  try {
    return JSON.parse(file.textSync()) as PhoneData;
  } catch {
    // Set aside, so that the app still opens and what is in it isn't lost.
    file.moveSync(new File(folder, 'data.damaged.json'), { overwrite: true });
    return null;
  }
}

/** Written beside the last one first, so that stopping half-way loses nothing. */
export function writeData(data: PhoneData): void {
  photos.create({ intermediates: true, idempotent: true });
  const file = written();
  file.writeSync(JSON.stringify(data));
  file.moveSync(saved(), { overwrite: true });
}

export async function keepPhoto(uri: string, id: string): Promise<void> {
  await new File(uri).copy(photoFile(id));
}

/** Where a photo is now: iOS moves the app's folder with each update. Null when it is gone. */
export function photoUri(id: string): string | null {
  const file = photoFile(id);
  return file.exists ? file.uri : null;
}

/** Deletes the photos that nothing shows any more. */
export function keepOnlyPhotos(ids: string[]): void {
  if (!photos.exists) return;
  const names = new Set(ids.map((id) => photoFile(id).name));
  for (const file of photos.list()) if (!names.has(file.name)) file.delete();
}

export function eraseAll(): void {
  if (folder.exists) folder.delete();
}
