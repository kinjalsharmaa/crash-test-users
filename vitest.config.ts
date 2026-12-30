import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { testTimeout: 40_000, hookTimeout: 20_000, maxConcurrency: 3, include: ['tests/**/*.test.ts'] } });
