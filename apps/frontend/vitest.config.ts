import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'src/**/*.spec.ts', 'src/**/*.spec.tsx'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      thresholds: {
        lines: 70,
      },
      exclude: ['src/app/**', '**/node_modules/**', '**/.next/**'],
    },
  },
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@lyftrr/types': path.resolve(__dirname, '../../libs/types/src/index.ts'),
      '@lyftrr/constants': path.resolve(__dirname, '../../libs/constants/src/index.ts'),
      // More specific than `@lyftrr/auth` so Vite does not treat `clerk-react` as a subpath of index
      '@lyftrr/auth/clerk-react': path.resolve(__dirname, '../../libs/auth/src/clerk-react.ts'),
      '@lyftrr/auth': path.resolve(__dirname, '../../libs/auth/src/index.ts'),
      'react': path.resolve(__dirname, '../../node_modules/react'),
      'react-dom': path.resolve(__dirname, '../../node_modules/react-dom'),
    },
  },
});
