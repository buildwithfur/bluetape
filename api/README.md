# @bluetape/api

Hono service for the Railway + Postgres backend. It exposes `GET /health`, the
JSON error envelope, and the L1 domain API: profile, families/members/invites,
and per-family API keys under `/api/v1`. Auth is provider-agnostic with a Clerk
backend adapter; the web swap and mobile are later lanes.

- **Runtime:** Node 22+ (`@hono/node-server`), TypeScript ESM (`NodeNext`).
- **Database:** Postgres 16 via `pg` + Drizzle (`drizzle-orm/node-postgres`).
- **Files:** Cloudflare R2 over the S3 API (`@aws-sdk/client-s3`). The bucket
  stays private; reads are proxied and family-scoped.
- **Auth:** provider-agnostic boundary (`src/auth/provider.ts`). The Clerk
  adapter (`src/auth/clerk.ts`) uses `clerkClient.authenticateRequest` with
  `acceptsToken: 'session_token'`, which verifies both web cookies and
  `Authorization: Bearer` session tokens. Missing Clerk keys fail closed with
  `503 auth_not_configured`; there is no dev bypass.

## Local setup

```bash
# 1. Postgres 16 on localhost:5432 (named volume: bluetape_pgdata)
docker compose up -d db

# 2. Install all workspaces from the repo root
npm install

# 3. Local env
cp api/.env.example api/.env

# 4. Apply migrations
npm run db:migrate -w api

# 5. Run with reload
npm run dev -w api

# 6. Liveness + DB check
curl -sS http://localhost:3000/health
# {"ok":true,"db":"ok","version":"0.1.0"}
```

`/health` returns `200` only when Postgres answers `select 1`; otherwise it
returns `503` with `{"ok":false,"db":"error", ...}`. Railway should use
`/health` as its healthcheck path.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev -w api` | `tsx watch` the service, loading `api/.env` through `dotenv` |
| `npm run build -w api` | Emit `api/dist` with `tsc` |
| `npm run start -w api` | `node dist/index.js` (production / Railway start) |
| `npm run typecheck -w api` | Typecheck `src` + `test` without emitting |
| `npm test -w api` | Vitest; domain tests use the real Postgres test database |
| `npm run db:generate -w api` | Generate a migration from `src/db/schema.ts` |
| `npm run db:migrate -w api` | Apply pending migrations using `DATABASE_URL` |

## Environment

Validated by zod in `src/env.ts`.

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | Railway Postgres or the compose container |
| `PORT` | no (3000) | Railway injects this |
| `NODE_ENV` | no (`development`) | `development` \| `test` \| `production` |
| `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | optional until file routes (L5) | All four are required together |
| `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY` | optional at boot | Both required for auth; protected routes return 503 without them |
| `FEATURE_MEAL_PLANS` | optional | Who can ask AI for meal plans: user and family IDs separated by commas, or `everyone`. Unset is off |
| `FEATURE_LIVE_TALK` | optional | Who can talk live to someone who reads another language, written the same way. Unset is off |
| `FEATURE_ONLINE_LISTENING` | optional | Whose live talk listens with ElevenLabs, written the same way. Everyone else's phone listens by itself |
| `LIVE_TALK_MONTHLY_MINUTES` | optional | Live talk each family gets in a month. Defaults to 300 |
| `OPENROUTER_TALK_MODEL` | optional | Translates live talk. Defaults to `google/gemini-3.5-flash-lite` |
| `SPEECH_ENDPOINT` | optional | A stand-in for the live speech service, for tests by hand |
| `FIREBASE_SERVICE_ACCOUNT` | for alarms on Android | The whole JSON key file of the Bluetape Firebase project |
| `APNS_KEY`, `APNS_KEY_ID`, `APNS_TEAM_ID` | for alarms on iPhone | The contents of an Apple push key (`.p8`), its ID and the team ID |
| `APNS_TOPIC`, `APNS_ORIGIN` | no | The bundle ID, `io.indiego.bluetape`. For an app run from Xcode, set the origin to `https://api.sandbox.push.apple.com` |
| `RECIPE_WORKER_SECRET`, `ALLOWED_ORIGINS` | optional | Wired in later lanes |

`api/.env` is gitignored. Never commit real credentials.

## Layout

```
api/
├── src/app.ts            # createApp({ checkDb, db, authProvider }); mounts /api/v1
├── src/index.ts          # @hono/node-server, Clerk provider, graceful shutdown
├── src/env.ts            # zod-validated process env
├── src/version.ts        # surfaced by /health
├── src/db/schema.ts      # full Postgres/Drizzle schema (no auth tables)
├── src/db/client.ts      # pg Pool + Drizzle factory, pingDb(), Database type
├── src/db/migrations/    # drizzle-kit generated SQL + journal
├── src/storage/r2.ts     # putObject/getObject/deleteObject
├── src/auth/             # provider boundary, Clerk adapter, middleware, roles
├── src/routes/           # profile, families, members, apiKeys
├── src/services/         # permissions, profile, families, apiKeys (DB-only)
├── src/lib/              # AppError + JSON body validation
├── test/helpers/db.ts    # ensures bluetape_test, migrates, truncates
├── test/helpers/auth.ts  # TEST-ONLY x-test-user-id provider
└── drizzle.config.ts
```

## Family alarms

A task or routine holds a `reminder`. Every 10 seconds `runAlarms`
(`src/services/alarmDelivery.ts`) compares the family's work with the planned
`alarms`, pushes what changed to phones, sends what is due, and tells the family.
Nothing else has to know about alarms. The rules (quiet hours, ringing again, who
is told) are in `src/lib/alarmRules.ts`.

Phones keep their alarms and ring without a connection. They report back on
`/api/v1/phone` with a key of their own, as there is no session while the app is
closed. An iPhone or Android phone that has not said it holds an alarm gets an
ordinary notification at the time instead.

## Migrations

`drizzle.config.ts` reads `DATABASE_URL` (falling back to the local compose
URL for tooling). `npm run db:generate -w api` works without a live database.
Generated SQL lands in `src/db/migrations/`; `0001_init.sql` is the initial
schema. `db:migrate` is safe to re-run and uses Drizzle's migration journal.

Before destructive changes in production, take a backup (Railway volume/PITR or
the nightly `pg_dump` to R2) and follow the expand/contract pattern.

## Shared contracts

`@bluetape/core/contracts` and `@bluetape/core/api` live in
`packages/core`. The package is built to `packages/core/dist` (the root
`npm install` runs its `prepare` script), so Node consumers can import it. The
API imports `@bluetape/core/contracts` for the profile, family, and API-key
DTOs plus their zod request schemas; keep that module free of React, DOM, and
Node APIs.

## Railway settings

Each service keeps its own settings in Railway, not in a file: Railway stops reading
`railway.toml` on 1 January 2027. To build one again:

| Setting | `api` | `recipe-worker` |
| --- | --- | --- |
| Builder | Dockerfile | Dockerfile |
| Dockerfile path | `Dockerfile` | `worker/Dockerfile` |
| Start command | `node api/dist/index.js` | from the Dockerfile |
| Pre-deploy command | `npm run db:migrate -w api` | none |
| Health check | `/health`, 120 s | none |
| Restart | on failure, 10 times | on failure, 10 times |

Do not run `railway config apply` for the whole project: it deletes what its file leaves out,
databases included.

## Live talk

One person speaks English and another reads it in Burmese or Indonesian on
their own phone, while it is spoken.

- `POST /api/v1/talks` starts one, `DELETE /api/v1/talks/:id` ends it, and
  `/api/v1/talks/:id/live` is the WebSocket both phones hold. `/sync` tells the
  reader that a talk is waiting. Messages are in `contracts/talk.ts`.
- The speaker's phone turns speech into text by itself, with TinyASR, and sends
  words (`mobile/modules/on-phone-speech`). The sound never leaves it.
- For people and families in `FEATURE_ONLINE_LISTENING`, the phone sends the
  sound instead, and this server passes it on to ElevenLabs Scribe v3 Live
  through OpenRouter. That hears better and costs money.
- The text is translated sentence by sentence, and again while a sentence grows.
- Sentences are numbered and have a version. The newest version wins, and a
  phone that reconnects gets everything again.
- Listening stops after a minute without words, ten seconds without the phone,
  or half an hour.
- A family has 5 hours a month, set by `LIVE_TALK_MONTHLY_MINUTES`. Time counts
  while the microphone is on (`talk_usage`), and the last sentence is finished.
- Nothing that is said is stored. Talks live in the memory of one server, so a restart ends
  them and a second instance would need them shared.
