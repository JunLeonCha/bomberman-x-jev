import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['packages/**/*.test.ts', 'apps/**/*.test.ts'],
    testTimeout: 10_000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'json-summary'],
      include: ['packages/*/src/**/*.ts', 'apps/server/src/**/*.ts'],
      exclude: [
        '**/__tests__/**', '**/*.test.ts', '**/main.ts', '**/cli.ts', '**/types/**',
        'packages/game-core/src/index.ts', 'packages/protocol/src/index.ts', 'packages/bot-agents/src/index.ts',
      ],
    },
  },
});
