import { defineConfig } from 'vitest/config';

const [major = 0, minor = 0] = process.versions.node.split('.').map(Number);
// Node 22.11 needs --experimental-require-module for light-my-request@6.8.4 requiring ESM cookie@2.0.2
const needsRequireModuleFlag = major === 22 && minor < 12;

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    ...(needsRequireModuleFlag
      ? {
          pool: 'forks' as const,
          poolOptions: {
            forks: {
              execArgv: ['--experimental-require-module'],
            },
          },
        }
      : {}),
  },
});
