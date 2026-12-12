import { defineConfig } from 'vitest/config';

// Tests live in test/ and run against the server code directly (no browser needed).
export default defineConfig({
  test: {
    root: '.',
    include: ['test/**/*.test.ts'],
    environment: 'node',
    testTimeout: 15000,
  },
});
