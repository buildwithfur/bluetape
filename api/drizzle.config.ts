import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
  strict: true,
  verbose: true,
  dbCredentials: {
    // Used by `drizzle-kit migrate`/`push`. `generate` only reads the schema.
    // Local dev matches docker-compose.yml; Railway injects DATABASE_URL.
    url:
      process.env.DATABASE_URL ??
      'postgres://bluetape:bluetape@localhost:5432/bluetape',
  },
});
