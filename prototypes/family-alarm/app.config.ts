import { existsSync } from 'node:fs'
import type { ExpoConfig } from 'expo/config'

// Set BLUETAPE_TEST_APP_ID if Apple says this id is taken.
const appId = process.env.BLUETAPE_TEST_APP_ID ?? 'com.bluetape.alarmtest'
const googleServicesFile = './google-services.json'

const config: ExpoConfig = {
  name: 'Bluetape Alarm Test',
  slug: 'bluetape-alarm-test',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  ios: {
    bundleIdentifier: appId,
    appleTeamId: process.env.APPLE_TEAM_ID,
    infoPlist: {
      NSAlarmKitUsageDescription: 'Your family can set alarms that ring on this phone.',
    },
    entitlements: {
      'aps-environment': 'development',
      'com.apple.security.application-groups': [`group.${appId}`],
    },
  },
  android: {
    package: appId,
    adaptiveIcon: {
      backgroundColor: '#F5F2EB',
      foregroundImage: './assets/android-icon-foreground.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    // Firebase gives you this file. Without it the app builds, but cannot receive remote alarms.
    ...(existsSync(googleServicesFile) ? { googleServicesFile } : {}),
  },
  plugins: [
    [
      'expo-build-properties',
      { ios: { deploymentTarget: '26.0' }, android: { minSdkVersion: 26 } },
    ],
    'expo-notifications',
    '@bacons/apple-targets',
  ],
  experiments: {
    inlineModules: { watchedDirectories: ['native/ios'] },
  },
}

export default config
