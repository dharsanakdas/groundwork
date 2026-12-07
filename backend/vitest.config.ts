import { defineConfig } from 'vitest/config';

// Every test file boots its own single-node replica set (transactions need one),
// so files run one after another in a single fork to keep memory in check.
export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./tests/setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
    fileParallelism: false,
  },
});
