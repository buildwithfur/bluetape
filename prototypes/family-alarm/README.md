# Family alarm prototype

Answers one question on real phones: can one person set an alarm that rings on
someone else's phone when Bluetape is closed, the phone is locked and it is on
silent? It is a separate app and does not touch Bluetape's data.

## How it works

| | iPhone (iOS 26+) | Android (8+) |
| --- | --- | --- |
| Arrives as | Alert push with `mutable-content` | High-priority data push |
| Handled by | Notification service extension | `FirebaseMessagingService` |
| Alarm | AlarmKit | `AlarmManager.setAlarmClock` |
| Rings with | The system alarm screen | A foreground service and a full-screen activity |

The alarm is stored on the phone, so once it has arrived it needs no internet.

- `modules/family-alarm`: all Android code, in Kotlin
- `targets/_shared`: the iPhone alarm code, in Swift, compiled into both the app and the extension
- `targets/notification-service`: the extension that receives the push
- `native/ios`: the bridge from Swift to the test screen
- `scripts/send-alarm.mjs`: plays the part of the parent's phone

## Set up once

Run `npm install` here first. If Apple or Firebase says the app id is taken, set
`BLUETAPE_TEST_APP_ID` to one of your own for every command below.

**Android**, needs a free Firebase project:

1. In the [Firebase console](https://console.firebase.google.com), add an Android
   app with package name `com.bluetape.alarmtest`.
2. Save its `google-services.json` in this folder.
3. Under Project settings, Service accounts, generate a private key. Keep it
   outside this repository and set `FIREBASE_SERVICE_ACCOUNT_PATH` to its path.
4. Plug in the phone and run `npm run android -- --variant release`.

**iPhone**, needs a Mac with Xcode 26+ and a paid Apple Developer account:

1. In [Apple's key list](https://developer.apple.com/account/resources/authkeys/list),
   create a key with Apple Push Notifications enabled. Under **Configure**, choose
   **Sandbox** and **Topic Specific** with `com.bluetape.alarmtest`, so it can only
   reach this app. Keep the `.p8` file outside this repository.
2. Set `APNS_KEY_PATH`, `APNS_KEY_ID` and `APPLE_TEAM_ID`.
3. Plug in the phone and run `npm run ios`.

## Send an alarm

On the phone, tap **Allow alarms**, then share its code with the sender:

```sh
npm run send -- --platform ios --token <code> --title "Thaw the chicken" --from Dad --in 60
```

`--rering 120` rings again two minutes after **Stop**, but not after **Done**.
`--quiet` sends an ordinary notification instead.

## Test on each phone

Use `--in 60`, and get the phone into the state before the push arrives.

| # | Phone state | Expect |
| --- | --- | --- |
| 1 | App open | Rings |
| 2 | Locked, on silent, app in the background | Rings aloud over the lock screen |
| 3 | As 2, app swiped away | Rings |
| 4 | As 3, Focus or Do Not Disturb on | Rings |
| 5 | As 3, airplane mode turned on after the push arrives | Rings |
| 6 | `--in 300`, restart and unlock the phone after the push arrives | Rings |
| 7 | `--rering 120`, tap Stop, then Done on the second ring | Rings twice, then stops |
| 8 | `--quiet` | Ordinary notification, no alarm |
| 9 | Untouched and locked overnight, then send | Rings on time |

The app lists what happened with times. If one fails, that list says how far it got.

### Results, 27 December 2026

Both phones were sent alarms from another device.

- **Android phone:** 3 passed. 7 passed, as reported by the tester.
- **iPhone 16 Pro Max, iOS 27.2.1:** the alarm rang, and for 7 the app's list shows
  Stop, a new alarm two minutes later, then Done. Whether the phone was on silent
  with the app swiped away was not recorded, so 2 and 3 are still open.
- 1, 4, 5, 6, 8 and 9 have not been run.

## Automated tests

```sh
npm test                                                          # the sender
npx expo prebuild -p android && cd android && ./gradlew :family-alarm:testDebugUnitTest
```

## Known limits

- **Android force stop** (Settings, Apps, Force stop) blocks everything until the
  app is opened again. Swiping the app away does not, except on some brands that
  close background apps aggressively.
- **Android Do Not Disturb** lets alarms through by default, but the owner can turn that off.
- **Android restart:** alarms come back only after the first unlock.
- **iPhone:** the app cannot remove the Stop button.
- The app in this prototype requires iOS 26. Bluetape itself could support older
  versions, with ordinary notifications there.
