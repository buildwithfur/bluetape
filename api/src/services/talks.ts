import { and, eq, sql } from 'drizzle-orm';
import { talkLocale, type TalkAllowance } from '@bluetape/core/contracts/talk';
import type { Database } from '../db/client.js';
import { talkUsage, userProfiles } from '../db/schema.js';
import { singaporeToday } from '../lib/date.js';
import { AppError } from '../lib/errors.js';
import { hasFeature, requireFeature } from '../lib/features.js';
import { envValue } from '../lib/openrouter.js';
import { openScribe } from '../talk/listener.js';
import { Talks, type Talk } from '../talk/talks.js';
import { translateLive } from '../talk/translate.js';
import { getMembership, requireTalkConsent } from './permissions.js';
import { requireActiveFamily } from './today.js';

/** Fair use: what each family gets in a month, unless `LIVE_TALK_MONTHLY_MINUTES` says otherwise. */
const MONTHLY_MINUTES = 300;

function allowance(): TalkAllowance {
  const minutes = Number(envValue('LIVE_TALK_MONTHLY_MINUTES') ?? MONTHLY_MINUTES);
  return { minutes: minutes >= 0 ? minutes : MONTHLY_MINUTES };
}

const thisMonth = () => singaporeToday().slice(0, 7);

async function secondsUsed(db: Database, familyId: string): Promise<number> {
  const [used] = await db
    .select({ seconds: talkUsage.seconds })
    .from(talkUsage)
    .where(and(eq(talkUsage.familyId, familyId), eq(talkUsage.month, thisMonth())));
  return used?.seconds ?? 0;
}

async function addSeconds(db: Database, familyId: string, seconds: number): Promise<void> {
  await db
    .insert(talkUsage)
    .values({ familyId, month: thisMonth(), seconds })
    .onConflictDoUpdate({
      target: [talkUsage.familyId, talkUsage.month],
      set: { seconds: sql`${talkUsage.seconds} + ${seconds}` },
    });
}

/** The live talks of this server. Tests bring their own speech service and translator. */
export const createTalks = (
  db: Database,
  { openListener = openScribe, translate = translateLive } = {},
): Talks =>
  new Talks({
    openListener,
    translate,
    count: (familyId, seconds) =>
      void addSeconds(db, familyId, seconds).catch(() =>
        console.error(JSON.stringify({ level: 'error', msg: 'talk_time_not_counted' })),
      ),
  });

export async function startTalk(
  db: Database,
  talks: Talks,
  userId: string,
  readerId: string,
): Promise<{ id: string }> {
  const { profile, familyId, member } = await requireActiveFamily(db, userId);
  requireFeature('liveTalk', userId, familyId);
  const listensOnline = hasFeature('onlineListening', userId, familyId);
  requireTalkConsent(profile, listensOnline);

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

  const allowed = allowance();
  const secondsLeft = allowed.minutes * 60 - (await secondsUsed(db, familyId));
  if (secondsLeft <= 0) {
    throw new AppError(403, 'allowance_used', 'No live talk left this month', allowed);
  }

  const { id } = talks.start({
    familyId,
    speaker: { userId, name: member.membership.displayName },
    reader: { userId: readerId, name: reader.displayName },
    locale,
    listensOn: listensOnline ? 'online' : 'phone',
    allowance: allowed,
    secondsLeft,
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
