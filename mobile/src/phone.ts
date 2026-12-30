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

let lastToken: string | null = null;

/** Asking for the token announces it again, so only a different one is news. */
export const isNewToken = (token: unknown): boolean => String(token) !== lastToken;

/** Null when there is none to be had, such as on a simulator. */
async function pushToken(): Promise<string | null> {
  const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), TIME_LIMIT_MS));
  const token = Notifications.getDevicePushTokenAsync().then(({ data }) => {
    lastToken = String(data);
    return lastToken;
  });
  return Promise.race([token.catch(() => null), late]);
}

/** One at a time, so that signing out always has the last word. */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const turn = queue.then(work, work);
  queue = turn.catch(() => undefined);
  return turn;
}

/** Set while someone signs out, when a refresh would bring their alarms back. */
let leaving = false;
export const stay = () => {
  leaving = false;
};

/** Tells the server about this phone, and puts the alarms it should hold on it. */
export const registerPhone = (permissions: PhonePermissions) =>
  inTurn(async () => {
    if (leaving) return;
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
export const forgetPhone = () => {
  leaving = true;
  return inTurn(async () => {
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
};
