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
  test: { environment: 'jsdom' },
})
