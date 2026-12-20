// Entry for the browser bundle js/vendor/neon-realtime.js (built by `npm run build:realtime`).
// Only the client SDK: sealing happens in the API, and the Realtime secret never reaches the browser.
import { createRealtimeClient } from '@neon/realtime/client';

window.NeonRealtime = { createRealtimeClient };
