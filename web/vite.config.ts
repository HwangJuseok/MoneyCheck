/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Tests run in the Korean time zone so local-date expectations are deterministic.
if (process.env.VITEST) process.env.TZ = 'Asia/Seoul'

export default defineConfig({
  plugins: [react()],
  css: {
    modules: {
      localsConvention: 'camelCaseOnly',
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'api/**/*.test.ts', 'scripts/**/*.test.mjs'],
    env: { TZ: 'Asia/Seoul' },
  },
})
