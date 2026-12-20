import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { execSync } from 'node:child_process';

// Wersja widoczna w aplikacji (ekran PIN, Więcej) – żeby sprawdzić, czy telefon wczytał nową wersję.
function wersja(): string {
  const data = new Date().toISOString().slice(0, 16).replace('T', ' ');
  try {
    return `${data} · ${execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()}`;
  } catch {
    return data;
  }
}

export default defineConfig({
  base: './',
  plugins: [preact()],
  define: { __WERSJA__: JSON.stringify(wersja()) },
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 2500 },
  test: { environment: 'node', testTimeout: 60000 },
} as any);
