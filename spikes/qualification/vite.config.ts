import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: {
    outDir: 'target/classes/META-INF/resources',
    emptyOutDir: true,
    rollupOptions: {
      input: ['index.html', 'studio.html'],
      onwarn(warning, warn) {
        // This is a client-only bundle. Ant Design's React Server Component markers don't apply.
        if (warning.code === 'MODULE_LEVEL_DIRECTIVE' && warning.message.includes('use client')) return;
        warn(warning);
      },
    },
  },
  test: {
    include: ['ui/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['ui/api.ts', 'ui/state.ts'],
      reportsDirectory: 'target/coverage',
      reporter: ['text', 'json-summary'],
      thresholds: { perFile: true, branches: 80 },
    },
  },
});
