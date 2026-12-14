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
            // The rest of the first screen's code in one chunk: without this, modules shared with the lazily
            // loaded screens (login, age check, …) become several small extra chunks of the first load.
            // includeDependenciesRecursively stays on (default): turning it off saves ~8 kB (unused re-exports of
            // src/domain/index.ts) but rolldown then recommends strictExecutionOrder; module order safety wins.
            // The service worker (src/sw/, also an initial entry) is left out: sw.js must stay self-contained.
            { name: 'index', tags: ['$initial'], test: /^(?!.*[\\/]src[\\/]sw[\\/])/ },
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
