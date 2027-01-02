import { sha256 } from '../src/crypto.ts';
import type { Storage } from '../src/storage.ts';

export type MemoryStorage = Storage & {
  files: Map<string, { body: Buffer; contentType?: string; modifiedAt: Date }>;
};

export function memoryStorage(): MemoryStorage {
  const files: MemoryStorage['files'] = new Map();
  return {
    files,
    list: async (prefix) =>
      [...files]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, { body, modifiedAt }]) => ({
          key,
          size: body.length,
          etag: sha256(body),
          modifiedAt,
        })),
    get: async (key) => files.get(key) ?? null,
    put: async (key, body, contentType) => {
      files.set(key, { body, contentType, modifiedAt: new Date() });
    },
    delete: async (key) => {
      files.delete(key);
    },
  };
}
