import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Two separate applications from one project. The host serves them at /workspace/ and /studio/.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'target/generated-resources/META-INF/resources',
    emptyOutDir: true,
    rollupOptions: { input: ['workspace/index.html', 'studio/index.html'] },
  },
  test: {
    environment: 'jsdom',
    // Multi-step browser workflows exercise a real HTTP server under coverage in the release container.
    testTimeout: 15000,
    coverage: {
      provider: 'v8',
      reportsDirectory: 'target/coverage',
      include: ['{client,components,workspace,studio}/**/*.{ts,tsx}'],
      reporter: ['text', 'html', 'json-summary'],
      thresholds: {
        'client/**': { branches: 80 },
        'components/**': { branches: 80 },
        'workspace/**': { branches: 80 },
        'studio/**': { branches: 80 },
        '{workspace,studio}/state/**': { branches: 80 },
      },
    },
  },
})
