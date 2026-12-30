import { createSign } from 'node:crypto';

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

export function signJwt(alg: 'ES256' | 'RS256', header: object, claims: object, key: string): string {
  const unsigned = `${encode({ alg, typ: 'JWT', ...header })}.${encode(claims)}`;
  const signature = createSign('SHA256')
    .update(unsigned)
    .sign({ key, dsaEncoding: 'ieee-p1363' }, 'base64url');
  return `${unsigned}.${signature}`;
}

/** Keeps a made token until it is `maxAgeMs` old. */
export function reuseFor<T>(maxAgeMs: number, make: () => T): () => T {
  let held: { value: T; at: number } | null = null;
  return () => {
    if (!held || Date.now() - held.at > maxAgeMs) held = { value: make(), at: Date.now() };
    return held.value;
  };
}
