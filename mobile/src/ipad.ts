import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Room at the top for the window buttons that iPadOS 26 and later draws over the corner of an app,
 * where our Back button is. An iPhone app on an iPad is told that it runs on an iPhone, so only the
 * device's name gives the iPad away.
 */
export const WINDOW_BUTTONS =
  Platform.OS === 'ios' &&
  Number.parseInt(String(Platform.Version), 10) >= 26 &&
  /ipad/i.test(Constants.deviceName ?? '')
    ? 44
    : 0;
