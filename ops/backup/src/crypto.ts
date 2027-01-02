import { createHash } from 'node:crypto';
import { exec } from './exec.ts';

export const sha256 = (data: Buffer | string): string =>
  createHash('sha256').update(data).digest('hex');

/** Encrypts to a public key. The job never holds the key that decrypts. */
export const encrypt = (data: Buffer, recipient: string): Promise<Buffer> =>
  exec('age', ['--encrypt', '--recipient', recipient], data);

export const decrypt = (data: Buffer, identityFile: string): Promise<Buffer> =>
  exec('age', ['--decrypt', '--identity', identityFile], data);
