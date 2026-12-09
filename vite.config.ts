import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // Dev: API-Anfragen /api/* an den Express-Server auf :3001 weiterleiten
    proxy: { '/api': 'http://localhost:3001' },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
