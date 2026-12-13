/* STUDENIQU public endpoints. These URLs are not secrets: the API checks every request's sign-in token. */
(function (root) {
  'use strict';
  root.Studeniqu = root.Studeniqu || {};
  root.Studeniqu.config = {
    // Neon Auth (Managed Better Auth) for the "students q" project, production branch.
    authUrl: 'https://ep-delicate-lab-bgd1aqin.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth',
    // The API function (api/index.ts) on Neon Functions.
    apiUrl: 'https://br-spring-haze-bg1it4ye-api.compute.c-9.eu-central-1.aws.neon.tech',
    // Neon Realtime (beta) WebSocket endpoint. Public: a subscription needs a sealed query from the API.
    realtimeUrl: 'wss://ep-delicate-lab-bgd1aqin.rt.c-9.eu-central-1.aws.neon.tech/'
  };
})(window);
