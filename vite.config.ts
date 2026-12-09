import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      // Vite 5 kennt node:sqlite noch nicht als Builtin — in Tests an Node durchreichen
      { find: /^node:sqlite$/, replacement: path.resolve(__dirname, 'tests/shims/node-sqlite.ts') },
    ],
  },
  server: {
    // Dev: API-Anfragen /api/* an den Express-Server auf :3001 weiterleiten
    proxy: { '/api': 'http://localhost:3001' },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    server: {
      deps: {
        // node:sqlite fehlt in der Builtin-Liste von Vite 5 — nativ an Node durchreichen
        external: [/^node:sqlite$/],
      },
    },
  },
});
