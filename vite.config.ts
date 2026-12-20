import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

export default defineConfig({
  base: './',
  plugins: [preact()],
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 2500 },
  test: { environment: 'node', testTimeout: 60000 },
} as any);
