# Postgres's own image supplies pg_dump. Its major version must be at least the
# server's.
FROM node:24-trixie-slim AS node
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM postgres:18-trixie
RUN apt-get update \
 && apt-get install --yes --no-install-recommends age \
 && rm -rf /var/lib/apt/lists/*
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /app /app
COPY src /app/src
WORKDIR /app
USER postgres
ENTRYPOINT []
CMD ["node", "src/backup.ts"]
