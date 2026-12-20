// Entry for the browser bundle js/vendor/neon-auth.js (built by `npm run build:auth`).
// The app uses classic scripts with no build step, so the Neon Auth client is bundled once and committed.
import { createAuthClient } from '@neon/auth';

window.NeonAuth = { createAuthClient };
