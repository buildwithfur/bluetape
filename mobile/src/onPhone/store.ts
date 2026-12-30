import { randomUUID } from 'expo-crypto';
import { useSyncExternalStore } from 'react';
import i18n from '../i18n';
import type { DataSource } from '../api';
import { createPhoneClient } from './client';
import { EMPTY, photosIn, type PhoneData } from './data';
import {
  eraseAll,
  keepOnlyPhotos,
  keepPhoto,
  photoUri,
  readData,
  writeData,
} from './storage';

/** What is kept on this phone. Null when the app isn't used without an account. */
let data = readData();
const listeners = new Set<() => void>();

// Photos that were taken for something that was never saved, or that has gone since.
if (data) keepOnlyPhotos(photosIn(data));

function show(next: PhoneData | null) {
  data = next;
  for (const listener of listeners) listener();
}

export const phoneData = (): PhoneData | null => data;

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const usePhoneData = () => useSyncExternalStore(subscribe, phoneData);

function save(next: PhoneData) {
  writeData(next);
  show(next);
}

export function startOnPhone(): void {
  if (!data) save(EMPTY);
}

export function changeOnPhone(patch: Partial<PhoneData>): void {
  if (data) save({ ...data, ...patch });
}

/** Once nothing is left to bring. */
export function endOnPhone(): void {
  eraseAll();
  show(null);
}

/** Deletes everything, to go on with nothing. */
export function clearPhone(): void {
  eraseAll();
  save(EMPTY);
}

let postponed = false;

/** Asks about bringing it again the next time the app starts. */
export const postponeBringing = () => {
  postponed = true;
};
export const isBringingPostponed = () => postponed;

export const phoneSource: DataSource = {
  client: createPhoneClient({
    read: () => data ?? EMPTY,
    write: save,
    newId: randomUUID,
    now: Date.now,
    locale: () => i18n.language,
  }),
  saveImage: async (uri) => {
    const id = randomUUID();
    await keepPhoto(uri, id);
    return id;
  },
  imageSource: async (id) => {
    const uri = photoUri(id);
    return uri ? { uri } : null;
  },
};
