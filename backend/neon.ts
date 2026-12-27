// Neon infrastructure for STUDENIQU: Lakebase Postgres (always on), Neon Auth, Object Storage and Realtime (beta).
// The same config applies to both Neon branches: `production` (Railway production) and `dev` (Railway dev).
// Apply to the checked-out branch with: npm run neon:deploy   (the API itself runs on Railway, not here)
import { defineConfig } from '@neon/config/v1';

export default defineConfig({
  auth: true,
  // One credential for the AI model that reads free-text plan requests (src/ai-plan.ts). Calls need prepaid credits.
  aiGateway: true,
  // Object Storage. Private: every read and write needs a credential (presigned URLs for the browser).
  // For documents students import later; nothing uses it yet.
  buckets: {
    documents: {},
  },
  // Live queries. Browsers may open Realtime connections only from these origins.
  preview: {
    realtime: {
      allowedOrigins: [
        'https://frontend-production-b9a64cb2.up.railway.app',
        'https://frontend-dev-27575af1.up.railway.app',
        'https://ahmadmahameed1.github.io',
        'http://localhost:8765',
        'http://127.0.0.1:8765',
      ],
    },
  },
});
