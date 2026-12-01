import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
    environmentMatchGlobs: [
      // Use jsdom for React component tests
      ['src/components/**', 'jsdom'],
      ['src/context/**', 'jsdom'],
      // Use node for engine tests (pure functions)
      ['src/engine/**', 'node'],
    ],
  },
})
