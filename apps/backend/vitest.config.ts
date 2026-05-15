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
