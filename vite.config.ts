import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const isTest = Boolean(process.env.VITEST);

export default defineConfig({
  plugins: isTest ? [react()] : [react(), tailwindcss()],
  test: {
    environment: 'happy-dom',
    setupFiles: ['./src/test/setup.ts'],
    globals: false,
    css: false,
    pool: 'vmThreads',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      include: ['src/lib/**/*.ts', 'src/store/**/*.ts', 'src/hooks/**/*.ts', 'src/components/**/*.tsx', 'api/**/*.ts'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'tests/**'],
      thresholds: {
        'src/lib/**/*.ts': { lines: 70 },
        'src/store/**/*.ts': { lines: 70 },
        'api/**/*.ts': { lines: 70 },
      },
    },
  },
});
