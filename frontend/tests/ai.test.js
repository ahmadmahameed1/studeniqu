/* AI planning in the real app, in an iframe with a fake account and a fake AI answer. Runs after a11y.test.js. */
(function () {
  'use strict';

  var results = [];
  function eq(a, b, msg) {
    if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg || '') + ' התקבל ' + JSON.stringify(a) + ', ציפינו ל-' + JSON.stringify(b));
  }
  function ok(v, msg) { if (!v) throw new Error(msg || 'ערך לא אמיתי'); }
  function tick() { return new Promise(function (r) { setTimeout(r, 20); }); }

  var FAKE = '<script>(function () {' +
    'var C = window.Studeniqu.cloud, never = function () { return new Promise(function () {}); };' +
    'window.AI = { calls: [], saves: 0, next: null };' +
    'C.available = function () { return true; };' +
    'C.currentUser = function () { return Promise.resolve({ name: "בדיקה" }); };' +
    'C.loadState = function () { return Promise.resolve({ saved: true, aiPlanning: true, availability: {0:3,1:3,2:3,3:3,4:3,5:3,6:3},' +
    ' tasks: [{ id: "t1", title: "עבודה", course: "", due: "2099-01-01", estHours: 10, status: "todo", subtasks: [] }] }); };' +
    'C.saveState = function () { window.AI.saves++; return Promise.resolve({ ok: true }); };' +
    'C.planChat = function (text, options) { window.AI.calls.push({ text: text, options: options }); return window.AI.next(); };' +
    'C.sealNotes = C.addNote = C.deleteNote = never;' +
    '})();<\/script>';

  function appTests(win) {
    var $ = function (id) { return win.document.getElementById(id); };
    var P = win.Studeniqu.planner;
    var send = function (text) { $('chat-input').value = text; $('chat-form').requestSubmit(); };
    var answer = function (changes) {
      return { ok: true, reply: 'הורדתי עומס.', options: Object.assign(P.defaultOptions(), changes) };
    };
    var hours = function () { return $('draft-days').querySelector('.day-head .muted').textContent; };
    var chain = Promise.resolve();
    var test = function (name, fn) {
      chain = chain.then(function () { win.AI.calls = []; $('propose-btn').click(); return fn(); }).then(
        function () { results.push({ name: name, ok: true }); },
        function (e) { results.push({ name: name, ok: false, err: e.message }); });
    };

    test('ai: the page says that data is sent to an external model', function () {
      ok(!$('ai-note').hidden && /מודל AI חיצוני/.test($('ai-note').textContent));
    });

    test('ai: the opening message invites free text instead of listing commands', function () {
      ok(/לכתוב לי בחופשיות/.test($('chat-log').textContent));
      ok(!/מקסימום 3 שעות/.test($('chat-log').textContent), 'no command list');
    });

    test('ai: an answer changes the proposal and saves nothing', function () {
      var limits = {}; limits[new Date().getDay()] = 1;
      win.AI.next = function () { return Promise.resolve(answer({ dayLimits: limits })); };
      ok(/\/ 3 /.test(hours()), hours());
      send('להוריד עומס היום');
      ok(/חושב/.test($('chat-log').textContent), 'shows that it is working');
      return tick().then(function () {
        eq(win.AI.calls[0].text, 'להוריד עומס היום');
        ok(/\/ 1 /.test(hours()), hours());
        ok(/הורדתי עומס/.test($('chat-log').textContent));
        ok(!/חושב/.test($('chat-log').textContent), 'the waiting message is gone');
        eq(win.AI.saves, 0);
      });
    });

    test('ai: when the model fails, the local parser answers', function () {
      win.AI.next = function () { return Promise.reject(Object.assign(new Error('x'), { status: 502 })); };
      send('מקסימום 2 שעות ביום');
      return tick().then(function () {
        ok(/לא זמין כרגע/.test($('chat-log').textContent));
        ok(/\/ 2 /.test(hours()), hours());
      });
    });

    test('ai: the daily limit is explained and the local parser answers', function () {
      win.AI.next = function () { return Promise.reject(Object.assign(new Error('x'), { status: 429 })); };
      send('מקסימום 2 שעות ביום');
      return tick().then(function () {
        ok(/מספר בקשות/.test($('chat-log').textContent));
        ok(/\/ 2 /.test(hours()), hours());
      });
    });

    test('ai: a second request waits for the first', function () {
      var done;
      win.AI.next = function () { return new Promise(function (r) { done = r; }); };
      send('אחת'); send('שתיים');
      eq(win.AI.calls.length, 1); eq($('chat-input').value, 'שתיים', 'the text is kept');
      done(answer({}));
      return tick().then(function () { $('chat-input').value = ''; });
    });

    test('ai: an answer that arrives after the plan was rejected is ignored', function () {
      var done;
      win.AI.next = function () { return new Promise(function (r) { done = r; }); };
      send('להוריד עומס');
      $('reject-btn').click();
      done(answer({ maxPerDay: 1 }));
      return tick().then(function () {
        ok($('draft').hidden, 'the proposal stays closed');
        eq(win.AI.saves, 0);
      });
    });

    return chain;
  }

  function report() {
    var failed = results.filter(function (r) { return !r.ok; }).length;
    var ul = document.getElementById('ai-results');
    results.forEach(function (r) {
      var li = document.createElement('li');
      li.className = r.ok ? 'pass' : 'fail';
      li.textContent = (r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : ': ' + r.err);
      ul.appendChild(li);
    });
    var summary = document.getElementById('ai-summary');
    summary.textContent = results.length ? (results.length - failed) + ' / ' + results.length + ' עברו' : 'דולג: יש להריץ דרך שרת מקומי';
    summary.className = failed ? 'fail' : 'pass';
    window.AI_RESULTS = { total: results.length, failed: failed, skipped: results.length ? 0 : 1, results: results };
  }

  function waitFor(cond) {
    return new Promise(function (resolve, reject) {
      var tries = 0;
      (function wait() { if (cond()) resolve(); else if (++tries > 200) reject(new Error('timeout')); else setTimeout(wait, 50); })();
    });
  }

  var frame = document.createElement('iframe');
  frame.title = 'האפליקציה לבדיקת AI';
  frame.style.cssText = 'position:absolute;left:-10000px;top:0;width:1100px;height:900px;border:0';

  waitFor(function () { return window.A11Y_RESULTS; })
    .then(function () { return fetch('../index.html'); })
    .then(function (r) { return r.text(); })
    .then(function (html) {
      var tag = '<script src="js/cloud.js"><\/script>';
      frame.srcdoc = html.replace('<head>', '<head><base href="' + new URL('../', location.href).href + '">')
        .replace(tag, function () { return tag + FAKE; });
      document.body.appendChild(frame);
      return waitFor(function () {
        var d = frame.contentDocument, v = d && d.getElementById('app-view');
        return frame.contentWindow.AI && v && !v.hidden;
      });
    })
    .then(function () { return appTests(frame.contentWindow); })
    .catch(function (e) { if (location.protocol !== 'file:') results.push({ name: 'ai tests', ok: false, err: e.message }); })
    .then(function () { frame.remove(); report(); });
})();
