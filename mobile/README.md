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

EAS profiles live in `eas.json` (`development`, `preview`, `production` with
`autoIncrement`). No build/submit is run from this repo without credentials.

## Checks

```bash
npx tsc -p mobile/tsconfig.json --noEmit
cd mobile && npx expo-doctor
```

## Structure

- `app/(auth)/sign-in.tsx` — email/username + password, Google SSO, official
  Apple button on iOS only.
- `app/(app)/(tabs)/index.tsx` — Today (`GET /api/v1/sync`): pinned rule,
  progress, routines, one-offs, inline add.
- `app/(app)/(tabs)/shopping.tsx` — pending / bought-today, inline add,
  optimistic check-off and count stepper.
- `app/(app)/(tabs)/notes.tsx` — 2-column photo grid (3/4 columns on wider
  screens); notes are pages with `type: item`.
- `app/(app)/(tabs)/recipes.tsx` — read-only recipe list with source
  provenance; detail adds ingredients to Shopping.
- `app/(app)/(tabs)/more.tsx` — household, members, rules, routines, language,
  privacy, account deletion entry, sign out.
- `src/api.ts` — bearer API client, TanStack Query hooks, optimistic mutations.
- `src/theme.ts` — DESIGN.md tokens adapted for native.

## Known gaps

- Search is not wired to a screen yet (the API supports `/api/v1/search`).
- Recipe import/review is out of MVP scope.
- Account deletion is an explanatory entry; the server endpoint is not shipped.
- Note detail renders plain text; wiki links and full markdown are not rendered.
- Locale switching updates i18n and PATCHes `/api/v1/profile`; `id`/`my`
  strings come from the shared locale JSON.
