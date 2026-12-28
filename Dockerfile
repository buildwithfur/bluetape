# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Bluetape API + web: one Node 22 image serving the Hono API and the built
# Vite SPA from the same origin. The Python recipe worker has its own
# Dockerfile (worker/Dockerfile) and is deployed as a separate Railway service.
# ---------------------------------------------------------------------------

FROM node:22-bookworm-slim AS build
WORKDIR /app

# Vite inlines VITE_* values into the bundle at build time. Railway injects
# service variables as build args when they are declared as ARG here, so
# VITE_CLERK_PUBLISHABLE_KEY must be set before the image is built.
ARG VITE_CLERK_PUBLISHABLE_KEY=""
ARG VITE_API_BASE_URL=""
ENV VITE_CLERK_PUBLISHABLE_KEY=$VITE_CLERK_PUBLISHABLE_KEY \
    VITE_API_BASE_URL=$VITE_API_BASE_URL \
    NODE_ENV=development

# Workspace manifests first so dependency installation is cached separately
# from source changes.
COPY package.json package-lock.json ./
COPY api/package.json ./api/package.json
COPY packages/core/package.json ./packages/core/package.json
# @bluetape/core has a `prepare` hook that compiles on install, so its inputs
# must exist before `npm ci`.
COPY packages/core/tsconfig.json ./packages/core/tsconfig.json
COPY packages/core/src ./packages/core/src
RUN npm ci

COPY . .

# Order matters: the API and web both consume @bluetape/core's emitted types.
# `npm prune --omit=dev` drops devDependencies in place so the runtime stage
# can copy a production-only node_modules tree (its workspace `prepare` hook
# would otherwise need TypeScript).
RUN npm run build -w @bluetape/core \
 && npm run build \
 && npm run build -w api \
 && npm prune --omit=dev

# ---------------------------------------------------------------------------
# Runtime: production dependencies only. drizzle-kit is a devDependency, so
# migrations run through api/scripts/migrate.mjs (drizzle-orm's migrator).
# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000

# Manifests stay so Railway's pre-deploy can run `npm run db:migrate -w api`.
# --chown matters: the workspace manifests are mode 600 in git, and the
# process runs as `node`, so root-owned copies would be unreadable.
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node api/package.json ./api/package.json
COPY --chown=node:node packages/core/package.json ./packages/core/package.json

COPY --from=build /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/packages/core/dist ./packages/core/dist
COPY --from=build --chown=node:node /app/api/dist ./api/dist
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node api/src/db/migrations ./api/src/db/migrations
COPY --chown=node:node api/pictures ./api/pictures
COPY --chown=node:node api/scripts/migrate.mjs ./api/scripts/migrate.mjs

USER node

EXPOSE 3000

# Respects PORT (Railway injects it); WEB_ROOT defaults to ./dist in index.ts.
CMD ["node", "api/dist/index.js"]
