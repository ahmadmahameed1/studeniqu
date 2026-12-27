/* STUDENIQU cloud: sign-in with Neon Auth and saving data through the API. No DOM access.
   The pure helpers (authMessage, tokenExpiry) are covered by tests; the rest talks to the network. */
(function (root) {
  'use strict';

  var S = root.Studeniqu;

  /* Hebrew message for an auth error from Better Auth ({code, message, status}). Pure. */
  function authMessage(err) {
    var code = String(err && (err.code || (err.error && err.error.code)) || '').toUpperCase();
    // The Neon Auth client reports some errors with its own lowercase codes.
    var alias = {
      INVALID_CREDENTIALS: 'INVALID_EMAIL_OR_PASSWORD',
      USER_ALREADY_REGISTERED: 'USER_ALREADY_EXISTS',
      EMAIL_EXISTS: 'USER_ALREADY_EXISTS',
      WEAK_PASSWORD: 'PASSWORD_TOO_SHORT',
      EMAIL_ADDRESS_INVALID: 'INVALID_EMAIL',
      EMAIL_NOT_CONFIRMED: 'EMAIL_NOT_VERIFIED',
      OVER_REQUEST_RATE_LIMIT: 'RATE_LIMIT'
    };
    if (alias[code]) code = alias[code];
    if (code === 'RATE_LIMIT') return 'יותר מדי ניסיונות. נסו שוב בעוד דקה.';
    var map = {
      INVALID_EMAIL_OR_PASSWORD: 'האימייל או הסיסמה שגויים.',
      USER_ALREADY_EXISTS: 'כבר קיים חשבון עם האימייל הזה. אפשר להתחבר.',
      USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'כבר קיים חשבון עם האימייל הזה. אפשר להתחבר.',
      PASSWORD_TOO_SHORT: 'הסיסמה קצרה מדי (לפחות 8 תווים).',
      PASSWORD_TOO_LONG: 'הסיסמה ארוכה מדי.',
      INVALID_EMAIL: 'כתובת האימייל אינה תקינה.',
      EMAIL_NOT_VERIFIED: 'צריך לאמת את כתובת האימייל לפני ההתחברות.',
      PASSWORD_COMPROMISED: 'הסיסמה הזו נמצאה בדליפות מידע ידועות. בחרו סיסמה אחרת.',
      INVALID_ORIGIN: 'שירות ההתחברות לא מאשר את הכתובת שממנה נפתח האתר. פתחו את האתר מ-http://localhost:8765 או מהאתר המפורסם.',
      INVALID_OTP: 'הקוד שגוי או שפג תוקפו. בדקו את הקוד האחרון שהגיע, או בקשו קוד חדש.',
      OTP_EXPIRED: 'תוקף הקוד פג. בקשו קוד חדש.',
      TOO_MANY_ATTEMPTS: 'יותר מדי ניסיונות עם הקוד הזה. בקשו קוד חדש.',
      FAILED_TO_CREATE_USER: 'לא הצלחנו ליצור את החשבון. נסו שוב בעוד רגע.'
    };
    if (map[code]) return map[code];
    var message = String(err && (err.message || (err.error && err.error.message)) || '');
    // The Neon Auth client reports a wrong reset code as validation_failed, with the reason only in the message.
    if (/too many attempts/i.test(message)) return map.TOO_MANY_ATTEMPTS;
    if (/otp expired/i.test(message)) return map.OTP_EXPIRED;
    if (/invalid otp/i.test(message)) return map.INVALID_OTP;
    if (code === 'VALIDATION_ERROR' || code === 'VALIDATION_FAILED') {
      if (/email/i.test(message)) return map.INVALID_EMAIL;
      if (/password/i.test(message)) return 'הסיסמה אינה תקינה (לפחות 8 תווים).';
      return 'חלק מהפרטים אינם תקינים. בדקו את השם, האימייל והסיסמה.';
    }
    var status = err && (err.status || (err.error && err.error.status));
    if (status === 429) return 'יותר מדי ניסיונות. נסו שוב בעוד דקה.';
    if (err instanceof TypeError) return 'אין חיבור לשרת. בדקו את החיבור לאינטרנט.';
    // Unknown error: show the service's own reason, so it can be reported and fixed.
    return 'הפעולה נכשלה' + (code || message ? ' (' + (code || message).slice(0, 120) + ')' : '') + '. נסו שוב.';
  }

  /* Hebrew message for a failure while loading the account's data after sign-in. Pure.
     Each case names the step that failed, so the cause can be reported and fixed. */
  function loadMessage(err) {
    var base = 'לא הצלחנו לטעון את הנתונים מהשרת. ';
    if (err && err.code === 'NO_TOKEN') {
      return base + 'שירות ההתחברות לא החזיר אסימון (NO_TOKEN). ייתכן שהדפדפן חוסם עוגיות של צד שלישי: ' +
        'ב-Chrome פתחו את סמל העין או המנעול שליד הכתובת ואפשרו עוגיות של צד שלישי לאתר הזה, ורעננו.';
    }
    if (err instanceof TypeError) {
      return base + 'אין חיבור לשרת (רשת או CORS). בדקו שהאתר נפתח מ-http://localhost:8765 ושיש חיבור לאינטרנט.';
    }
    var status = err && err.status;
    if (status === 401 || status === 403) return base + 'השרת לא אישר את ההתחברות (API ' + status + '). התנתקו והתחברו שוב.';
    if (status >= 500) return base + 'שגיאה בשרת או במסד הנתונים (API ' + status + '). נסו שוב בעוד רגע.';
    if (status) return base + '(API ' + status + ') נסו שוב.';
    return base + 'נסו שוב' + (err && err.message ? ' (' + String(err.message).slice(0, 120) + ')' : '') + '.';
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

  /* Password reset with a code sent by email. Neon Auth answers the same way whether or not the
     address has an account, so nobody can use it to find out who is registered. */
  function requestPasswordReset(email) {
    return auth().emailOtp.requestPasswordReset({ email: email }).then(unwrap);
  }

  function resetPassword(email, code, password) {
    return auth().emailOtp.resetPassword({ email: email, otp: code, password: password }).then(unwrap);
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
      // 401: Neon Auth got no session cookie (for example, third-party cookies are blocked).
      if (r.status === 401) return null;
      if (!r.ok) throw new Error('token ' + r.status);
      return r.json();
    }).then(function (data) {
      if (!data || !data.token) {
        var e = new Error('no token');
        e.code = 'NO_TOKEN';
        throw e;
      }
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
      approvedPlan: state.approvedPlan || null,
      planningSessions: state.planningSessions || []
    });
  }

  /* AI planning: free text in, proposed plan options out. Sends no name or email. Saves nothing. */
  function planChat(text, options, state, todayISO) {
    return api('POST', '/plan/chat', {
      text: text,
      today: todayISO,
      options: options,
      tasks: state.tasks,
      availability: state.availability
    });
  }

  /* Assignments found in a syllabus. doc is { text } or { file: base64 } (PDF, Word or a picture). The document is not stored and nothing is saved. */
  function readSyllabus(doc, todayISO) {
    return api('POST', '/import/syllabus', doc.file ? { today: todayISO, file: doc.file } : { today: todayISO, text: doc.text });
  }

  /* Hours and steps the AI suggests for one task. Nothing is saved. */
  function suggestTask(task, todayISO) {
    return api('POST', '/task/suggest', { today: todayISO, title: task.title, course: task.course, due: task.due, estHours: task.estHours,
      subtasks: (task.subtasks || []).map(function (s) { return s.title; }) });
  }

  /* Live notes (Neon Realtime): the API seals the signed-in user's query; writes return their txid. */
  function sealNotes() { return api('POST', '/notes/live', {}); }
  function addNote(id, body) { return api('POST', '/notes', { id: id, body: body }); }
  function deleteNote(id) { return api('DELETE', '/notes/' + encodeURIComponent(id)); }

  S.cloud = {
    planChat: planChat,
    readSyllabus: readSyllabus,
    suggestTask: suggestTask,
    sealNotes: sealNotes,
    addNote: addNote,
    deleteNote: deleteNote,
    authMessage: authMessage,
    loadMessage: loadMessage,
    tokenExpiry: tokenExpiry,
    available: available,
    currentUser: currentUser,
    signIn: signIn,
    signUp: signUp,
    signOut: signOut,
    requestPasswordReset: requestPasswordReset,
    resetPassword: resetPassword,
    loadState: loadState,
    saveState: saveState
  };
})(window);
