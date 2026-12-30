import { apiClient, SLOW_TIME_LIMIT_MS, uploadImage } from '../api';
import { photosIn, sentKey, toBring, type PhoneData } from './data';
import { photoUri } from './storage';
import { changeOnPhone, phoneData } from './store';

/** Gives the family what was on this phone. It can be tried again: nothing is added twice. */
export async function bringToFamily(familyId: string, data: PhoneData): Promise<void> {
  const sent = () => phoneData()?.sent ?? {};
  for (const id of photosIn(data)) {
    const key = sentKey(familyId, id);
    const uri = photoUri(id);
    if (!uri || sent()[key]) continue;
    const { fileId } = await uploadImage(uri);
    changeOnPhone({ sent: { ...sent(), [key]: fileId } });
  }
  await apiClient.post<void>(
    '/api/v1/bring',
    toBring(data, (id) => sent()[sentKey(familyId, id)] ?? null),
    { timeLimitMs: SLOW_TIME_LIMIT_MS },
  );
}
