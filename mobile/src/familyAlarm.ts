import type { PhoneAlarm } from '@bluetape/core/contracts/alarms';
import { requireNativeModule } from 'expo';

export interface RingPermissions {
  /** False on iPhones older than iOS 26, which can't ring for an app. */
  supported: boolean;
  alarms: boolean;
  /** Android only: showing the alarm over the lock screen. */
  fullScreen: boolean;
}

/** Written in Kotlin in modules/family-alarm and in Swift in native/ios. */
const native = requireNativeModule<{
  getPermissions(): Promise<RingPermissions>;
  askAlarms(): Promise<void>;
  askFullScreen(): Promise<void>;
  connect(apiUrl: string): Promise<string>;
  sync(alarms: string): Promise<void>;
  clear(): Promise<void>;
}>('FamilyAlarm');

export const { getPermissions, askAlarms, askFullScreen, connect, clear } = native;

/** Makes these the only alarms on the phone. */
export const setAlarms = (alarms: PhoneAlarm[]) => native.sync(JSON.stringify(alarms));
