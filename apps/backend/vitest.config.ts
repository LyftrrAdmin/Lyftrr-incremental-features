import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@lyftrr/types': path.resolve(__dirname, '../../libs/types/src/index.ts'),
      '@lyftrr/constants': path.resolve(__dirname, '../../libs/constants/src/index.ts'),
      '@lyftrr/auth': path.resolve(__dirname, '../../libs/auth/src/index.ts'),
    },
  },
  test: {
    setupFiles: [path.resolve(__dirname, 'src/__tests__/setup-env.ts')],
    environment: 'node',
    globals: true,
    include: ['src/**/*.test.ts', 'src/**/*.spec.ts'],
    // Every *.integration.test.ts independently runs its own `migrate()`
    // against the ONE shared DATABASE_URL (setup-env.ts), with no
    // coordination between files. Vitest's default file-level parallelism
    // races multiple files' migrate() calls against each other, producing
    // real, intermittent Postgres errors (duplicate_object on CREATE TYPE,
    // etc.) that abort a file's migration mid-way and cascade into unrelated
    // failures. These tests were never run in CI before this was diagnosed
    // (see ci.yml's own header comment) — this file was always
    // parallelism-unsafe, just never exercised against a real shared DB
    // until now. Serializing file execution is the correct fix, not
    // reducing worker count (that only lowers collision probability, this
    // removes it).
    fileParallelism: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      thresholds: {
        lines: 80,
      },
      exclude: ['src/index.ts', 'src/db/migrations/**', '**/node_modules/**'],
    },
  },
});
