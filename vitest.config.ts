import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['shared/**/*.test.ts', 'src/**/*.test.ts', 'server/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['shared/**/*.ts', 'src/domain/**/*.ts', 'server/**/*.ts'],
      exclude: ['**/*.test.ts', 'server/index.ts'],
      reporter: ['text'],
    },
  },
})
