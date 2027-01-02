import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // Every database-backed suite owns the same Postgres test database and
    // resets the public schema in `beforeAll`. Run files serially so two
    // suites cannot migrate/drop the schema under each other.
    fileParallelism: false,
  },
});
