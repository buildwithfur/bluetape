import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'edge-runtime',
    include: ['convex/**/*.test.ts', 'src/**/*.test.ts', 'mobile/src/**/*.test.ts', 'packages/core/src/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
})
