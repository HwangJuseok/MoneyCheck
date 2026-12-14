/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { serviceWorkerPlugin } from './vite-plugins/serviceWorker.ts'

// Tests run in the Korean time zone so local-date expectations are deterministic.
if (process.env.VITEST) process.env.TZ = 'Asia/Seoul'

export default defineConfig({
  plugins: [react(), serviceWorkerPlugin()],
  build: {
    rolldownOptions: {
      output: {
        // Libraries that change only on a dependency update get their own long-cached chunks, so an app
        // deploy does not make returning users download them again (/assets/* is immutable, vercel.json).
        codeSplitting: {
          groups: [
            { name: 'react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'supabase', test: /[\\/]node_modules[\\/]@supabase[\\/]/ },
          ],
        },
      },
    },
  },
  css: {
    modules: {
      localsConvention: 'camelCaseOnly',
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'api/**/*.test.ts', 'scripts/**/*.test.mjs', 'vite-plugins/**/*.test.ts'],
    env: { TZ: 'Asia/Seoul' },
  },
})
