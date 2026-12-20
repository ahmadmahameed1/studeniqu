/* STUDENIQU public endpoints (production defaults, used by GitHub Pages).
   On Railway, frontend/server.mjs replaces this file with the environment's own AUTH_URL, API_URL and REALTIME_URL.
   These URLs are not secrets: the API checks every request's sign-in token. */
(function (root) {
  'use strict';
  root.Studeniqu = root.Studeniqu || {};
  root.Studeniqu.config = {
    // Neon Auth (Managed Better Auth) for the "students q" project, production branch.
    authUrl: 'https://ep-delicate-lab-bgd1aqin.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth',
    // The backend service (backend/src) in the Railway production environment.
    apiUrl: 'https://backend-production-5dd934a6.up.railway.app',
    // Neon Realtime (beta) WebSocket endpoint. Public: a subscription needs a sealed query from the API.
    realtimeUrl: 'wss://ep-delicate-lab-bgd1aqin.rt.c-9.eu-central-1.aws.neon.tech/'
  };
})(window);
