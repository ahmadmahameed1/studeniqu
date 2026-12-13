// Neon infrastructure for STUDENIQU: Lakebase Postgres (always on), Neon Auth, and the API function.
// Apply with: npm run deploy   (= neon deploy --env .env.local)
import { defineConfig } from '@neon/config/v1';

export default defineConfig({
  auth: true,
  functions: {
    api: {
      name: 'studeniqu api',
      source: 'api/index.ts',
    },
  },
});
