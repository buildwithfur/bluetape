import type { PhoneAlarms, RegisterPhoneInput } from '@bluetape/core/contracts/alarms';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { apiBaseUrl, apiClient } from './api';
import { clear, connect, getPermissions, setAlarms, type RingPermissions } from './familyAlarm';

/** What the server's notifications ask for. See api/src/push/push.ts. */
export const NOTICE_CHANNEL = 'family_notices';
const TIME_LIMIT_MS = 8_000;

export interface PhonePermissions extends RingPermissions {
  notifications: boolean;
}

export async function readPermissions(): Promise<PhonePermissions> {
  const [rings, { granted }] = await Promise.all([
    getPermissions(),
    Notifications.getPermissionsAsync(),
  ]);
  return { ...rings, notifications: granted };
}

/** Null when there is none to be had, such as on a simulator. */
async function pushToken(): Promise<string | null> {
  const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), TIME_LIMIT_MS));
  const token = Notifications.getDevicePushTokenAsync().then(({ data }) => String(data));
  return Promise.race([token.catch(() => null), late]);
}

/** One at a time, so that signing out always has the last word. */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const turn = queue.then(work, work);
  queue = turn.catch(() => undefined);
  return turn;
}

/** Tells the server about this phone, and puts the alarms it should hold on it. */
export const registerPhone = (permissions: PhonePermissions) =>
  inTurn(async () => {
    const input: RegisterPhoneInput = {
      key: await connect(apiBaseUrl),
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      pushToken: permissions.notifications ? await pushToken() : null,
      // An alarm also needs notifications: that is how it arrives and how Android shows it.
      rings: permissions.alarms && permissions.notifications,
    };
    const { alarms } = await apiClient.put<PhoneAlarms>('/api/v1/phones', input);
    await setAlarms(alarms);
  });

/** Takes this person's alarms off the phone. Without a connection, the server finds out by itself. */
export const forgetPhone = () =>
  inTurn(async () => {
    const key = await connect(apiBaseUrl);
    await clear();
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), TIME_LIMIT_MS);
    await fetch(`${apiBaseUrl}/api/v1/phone`, {
      method: 'DELETE',
      headers: { Authorization: `Phone ${key}` },
      signal: stop.signal,
    })
      .catch(() => undefined)
      .finally(() => clearTimeout(timer));
  });
