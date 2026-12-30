# Bluetape mobile (Expo)

Native iOS/Android client for Bluetape, built with Expo SDK 58 and Expo Router.
It talks to the same API as the web app (`/api/v1/*`) and authenticates against
the same Clerk instance, using bearer session tokens.

## Setup

```bash
# from the repo root
npm install
cp mobile/.env.example mobile/.env
```

Set these in `mobile/.env`:

- `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` — same Clerk instance as the web app.
- `EXPO_PUBLIC_API_BASE_URL` — API origin, no trailing slash. On a simulator:
  `http://localhost:3000`. On a physical device use the host's LAN address
  (e.g. `http://192.168.1.20:3000`) because `localhost` is the phone.

Clerk must allow the `bluetape` URL scheme for native OAuth. The native Apple
flow uses `expo-apple-authentication` through Clerk's `useSignInWithApple`.

## Run

```bash
cd mobile
npx expo prebuild         # first time, generates ios/ and android/
npx expo run:ios          # or: npx expo run:android
npx expo start --dev-client
```

Expo Go is not supported for this app: Clerk's native session, Apple sign-in,
SecureStore and the dev-client module set require a development build.

## Release

`app.json` holds the version, `versionCode` and `buildNumber`. Raise both build
numbers for every upload to a store.

- Android: `npm run android:bundle` writes an `.aab`. It is signed with the
  upload key when `~/.gradle/gradle.properties` sets
  `BLUETAPE_UPLOAD_STORE_FILE`, `BLUETAPE_UPLOAD_STORE_PASSWORD`,
  `BLUETAPE_UPLOAD_KEY_ALIAS` and `BLUETAPE_UPLOAD_KEY_PASSWORD`. Without them
  it is signed with the public debug key, which Google Play refuses.
- Over-the-air updates: from `mobile/`, run
  `npx eas-cli update --channel production --environment production --message "..."`
  after merging. It ignores `mobile/.env`: both `EXPO_PUBLIC_` values come from
  the project's `production` environment on expo.dev, and an update without them
  cannot sign in or reach the server. The runtime version is a fingerprint of the
  native code, so an update only reaches builds it can run on.

## Checks

```bash
npx tsc -p mobile/tsconfig.json --noEmit
cd mobile && npx expo-doctor
```

## Structure

- `app/(auth)/sign-in.tsx` — email/username + password, Google SSO, official
  Apple button on iOS only.
- `app/(app)/(tabs)/` — Today (one day, by person), Shopping, Recipes, Notes.
- `app/(app)/tasks/` — add, edit, one task, and every task by person. One-off
  tasks and repeating routines are one kind of work here (`WorkItem`).
- `app/(app)/family.tsx` — members, all tasks, language, invite, account.
- `src/dayView.tsx` — the day and person Today shows; saving a task moves it.
- `src/day.ts`, `src/dates.ts` — grouping, ordering and calendar maths, tested.
- `src/api.ts` — bearer API client, TanStack Query hooks, optimistic mutations.
- `src/theme.ts` — DESIGN.md tokens adapted for native.
- `modules/on-phone-speech` — turns English speech into text on the phone, with
  [TinyASR](https://github.com/dkaraush/tinyasr). Its libraries are committed and
  made by `build-libraries.sh`; its model (40 MB) is downloaded by
  `expo prebuild` (`plugins/withSpeechModel.js`).

## Known gaps

- Search is not wired to a screen yet (the API supports `/api/v1/search`).
- Recipe import/review is out of MVP scope.
- Notes show headings and bullets; links in them are not tappable.
- Locale switching updates i18n and PATCHes `/api/v1/profile`; `id`/`my`
  strings come from the shared locale JSON.
