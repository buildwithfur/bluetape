/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: 'notification-service',
  // FamilyAlarmLog removes this suffix to find the App Group.
  bundleIdentifier: '.notification-service',
  deploymentTarget: '26.0',
  frameworks: ['ActivityKit', 'AlarmKit', 'AppIntents', 'SwiftUI', 'UserNotifications'],
  entitlements: {
    'com.apple.security.application-groups':
      config.ios.entitlements['com.apple.security.application-groups'],
  },
})
