import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@skilldeck/core': path.resolve(__dirname, 'packages/core/src/index.ts'),
      '@skilldeck/ui': path.resolve(__dirname, 'packages/ui/src/index.ts'),
      '@skilldeck/injector': path.resolve(__dirname, 'packages/injector/src/index.ts'),
      '@skilldeck/cli': path.resolve(__dirname, 'packages/cli/src/index.ts'),
    },
  },
  test: {
    globals: false,
    environment: 'node',
    include: ['packages/*/tests/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.{ts,tsx}'],
    },
  },
});
