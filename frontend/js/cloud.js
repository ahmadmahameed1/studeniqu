/* STUDENIQU cloud: sign-in with Neon Auth and saving data through the API. No DOM access.
   The pure helpers (authMessage, tokenExpiry) are covered by tests; the rest talks to the network. */
(function (root) {
  'use strict';

  var S = root.Studeniqu;

  /* Hebrew message for an auth error from Better Auth ({code, message, status}). Pure. */
  function authMessage(err) {
    var code = err && (err.code || (err.error && err.error.code)) || '';
    var map = {
      INVALID_EMAIL_OR_PASSWORD: 'האימייל או הסיסמה שגויים.',
      USER_ALREADY_EXISTS: 'כבר קיים חשבון עם האימייל הזה. אפשר להתחבר.',
      USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'כבר קיים חשבון עם האימייל הזה. אפשר להתחבר.',
      PASSWORD_TOO_SHORT: 'הסיסמה קצרה מדי (לפחות 8 תווים).',
      PASSWORD_TOO_LONG: 'הסיסמה ארוכה מדי.',
      INVALID_EMAIL: 'כתובת האימייל אינה תקינה.',
      EMAIL_NOT_VERIFIED: 'צריך לאמת את כתובת האימייל לפני ההתחברות.'
    };
    if (map[code]) return map[code];
    var status = err && (err.status || (err.error && err.error.status));
    if (status === 429) return 'יותר מדי ניסיונות. נסו שוב בעוד דקה.';
    if (err instanceof TypeError) return 'אין חיבור לשרת. בדקו את החיבור לאינטרנט.';
    return 'הפעולה נכשלה. נסו שוב.';
  }

  /* Expiry time (ms) from a JWT's "exp" claim, or 0 if it can't be read. Pure. */
  function tokenExpiry(jwt) {
    try {
      var part = String(jwt).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      while (part.length % 4) part += '=';
      var exp = JSON.parse(atob(part)).exp;
      return typeof exp === 'number' ? exp * 1000 : 0;
    } catch (e) {
      return 0;
    }
  }

  var client = null;
  var token = null;
  var tokenExp = 0;

  /* Sign-in needs the Neon Auth bundle and an http(s) page (a file:// page has no origin to trust). */
  function available() {
    return !!(root.NeonAuth && /^https?:$/.test(root.location.protocol));
  }

  function auth() {
    if (!client) client = root.NeonAuth.createAuthClient(S.config.authUrl);
    return client;
  }

  /* Better Auth calls resolve to {data, error}; turn error into a rejection. */
  function unwrap(res) {
    if (res && res.error) throw res.error;
    return res ? res.data : null;
  }

  function currentUser() {
    return auth().getSession().then(function (res) {
      var data = unwrap(res);
      return data && data.user ? data.user : null;
    });
  }

  function signIn(email, password) {
    return auth().signIn.email({ email: email, password: password }).then(unwrap).then(currentUser);
  }

  function signUp(name, email, password) {
    return auth().signUp.email({ name: name, email: email, password: password }).then(unwrap).then(currentUser);
  }

  function signOut() {
    token = null;
    tokenExp = 0;
    return auth().signOut().then(function () { return null; });
  }

  /* Short-lived JWT for the API; reused until a minute before it expires.
     Asks Neon Auth directly: the client's token() is answered from its session cache with
     {session, user} and no token, so every API call failed right after sign-in. */
  function getToken() {
    if (token && Date.now() < tokenExp - 60000) return Promise.resolve(token);
    return root.fetch(S.config.authUrl + '/token', { credentials: 'include' }).then(function (r) {
      if (!r.ok) throw new Error('token ' + r.status);
      return r.json();
    }).then(function (data) {
      if (!data || !data.token) throw new Error('no token');
      token = data.token;
      tokenExp = tokenExpiry(token);
      return token;
    });
  }

  function api(method, path, body, retried) {
    return getToken().then(function (tok) {
      return fetch(S.config.apiUrl + path, {
        method: method,
        headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
    }).then(function (r) {
      if (r.status === 401 && !retried) {
        token = null;
        return api(method, path, body, true);
      }
      if (!r.ok) {
        var e = new Error('API ' + r.status);
        e.status = r.status;
        throw e;
      }
      return r.json();
    });
  }

  function loadState() { return api('GET', '/state'); }

  function saveState(state) {
    return api('PUT', '/state', {
      tasks: state.tasks,
      availability: state.availability,
      approvedPlan: state.approvedPlan || null
    });
  }

  /* Live notes (Neon Realtime): the API seals the signed-in user's query; writes return their txid. */
  function sealNotes() { return api('POST', '/notes/live', {}); }
  function addNote(id, body) { return api('POST', '/notes', { id: id, body: body }); }
  function deleteNote(id) { return api('DELETE', '/notes/' + encodeURIComponent(id)); }

  S.cloud = {
    sealNotes: sealNotes,
    addNote: addNote,
    deleteNote: deleteNote,
    authMessage: authMessage,
    tokenExpiry: tokenExpiry,
    available: available,
    currentUser: currentUser,
    signIn: signIn,
    signUp: signUp,
    signOut: signOut,
    loadState: loadState,
    saveState: saveState
  };
})(window);
