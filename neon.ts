// Neon infrastructure for STUDENIQU: Lakebase Postgres (always on), Neon Auth, Realtime (beta), and the API function.
// Apply with: npm run deploy   (= neon deploy --env .env.local)
import { defineConfig } from '@neon/config/v1';

export default defineConfig({
  auth: true,
  // Live queries. Browsers may open Realtime connections only from these origins.
  preview: {
    realtime: {
      allowedOrigins: ['https://ahmadmahameed1.github.io', 'http://localhost:8765', 'http://127.0.0.1:8765'],
    },
  },
  functions: {
    api: {
      name: 'studeniqu api',
      source: 'api/index.ts',
      env: {
        // Seals live queries. Read from .env.local (written by `neon env pull`) at deploy time; NEON_* names are reserved.
        REALTIME_SECRET: { value: process.env.NEON_REALTIME_SECRET, required: true },
      },
    },
  },
});
