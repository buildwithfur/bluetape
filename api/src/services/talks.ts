import { eq } from 'drizzle-orm';
import { talkLocale } from '@bluetape/core/contracts/talk';
import type { Database } from '../db/client.js';
import { userProfiles } from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import { requireFeature } from '../lib/features.js';
import type { Talk, Talks } from '../talk/talks.js';
import { getMembership, requireVoiceConsent } from './permissions.js';
import { requireActiveFamily } from './today.js';

export async function startTalk(
  db: Database,
  talks: Talks,
  userId: string,
  readerId: string,
): Promise<{ id: string }> {
  requireFeature('liveTalk', userId);
  const { profile, familyId, member } = await requireActiveFamily(db, userId);
  requireVoiceConsent(profile);

  const reader = readerId === userId ? null : await getMembership(db, familyId, readerId);
  if (!reader) {
    throw new AppError(400, 'bad_request', 'That person is not in this family');
  }
  const [readerProfile] = await db
    .select({ locale: userProfiles.locale })
    .from(userProfiles)
    .where(eq(userProfiles.userId, readerId));
  const locale = talkLocale(readerProfile?.locale ?? '');
  if (!locale) {
    throw new AppError(409, 'conflict', 'That person reads a language without live talk');
  }

  const { id } = talks.start({
    familyId,
    speaker: { userId, name: member.membership.displayName },
    reader: { userId: readerId, name: reader.displayName },
    locale,
  });
  return { id };
}

/** Only its speaker and its reader find a talk, while they are in the family. */
export async function findTalk(
  db: Database,
  talks: Talks,
  userId: string,
  id: string,
): Promise<{ talk: Talk; role: 'speaker' | 'reader' }> {
  const talk = talks.find(id);
  const role = talk?.roleOf(userId);
  if (!talk || !role || !(await getMembership(db, talk.familyId, userId))) {
    throw new AppError(404, 'not_found', 'Talk not found');
  }
  return { talk, role };
}
