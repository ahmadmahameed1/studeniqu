/* AI planning and syllabus import in the real app, in an iframe with a fake account and a fake AI answer. Runs after a11y.test.js. */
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
    'C.saveState = function (s) { window.AI.saves++; window.AI.saved = s; return Promise.resolve({ ok: true }); };' +
    'C.readSyllabus = function (doc) { window.AI.calls.push(doc); return window.AI.next(); };' +
    'C.suggestTask = function (task) { window.AI.calls.push(task.title); return window.AI.next(); };' +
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

    var found = function () {
      return { items: [
        { title: 'תרגיל 4', course: 'סטטיסטיקה', due: '2098-01-05', estHours: null, dateGuessed: false, source: 'תרגיל 4 5.1.98' },
        { title: 'מצגת', course: 'סטטיסטיקה', due: null, estHours: null, dateGuessed: false, source: 'מצגת, יפורסם בהמשך' }
      ] };
    };
    var readText = function () {
      $('syllabus').open = true;
      $('syl-text').value = 'תרגיל 4 5.1.98';
      $('syl-form').requestSubmit();
      return tick();
    };
    var titles = function () { return Array.prototype.map.call(win.document.querySelectorAll('.task-title'), function (t) { return t.textContent; }); };

    test('syllabus: found items wait for approval, and cancel adds nothing', function () {
      win.AI.next = function () { return Promise.resolve(found()); };
      return readText().then(function () {
        eq(win.AI.calls[0], { text: 'תרגיל 4 5.1.98' });
        ok(!$('syl-review').hidden);
        eq($('syl-list').children.length, 2);
        eq($('syl-add').textContent, 'הוספת משימה אחת');
        ok(/במסמך: "תרגיל 4 5.1.98"/.test($('syl-list').textContent));
        ok($('syl-form').hidden, 'only the review is shown');
        eq(titles(), ['עבודה']);
        $('syl-cancel').click();
        ok(!$('syl-form').hidden);
        ok($('syl-review').hidden); eq(titles(), ['עבודה']); eq(win.AI.saves, 0);
      });
    });

    test('syllabus: every field of the review has its own name', function () {
      win.AI.next = function () { return Promise.resolve(found()); };
      return readText().then(function () {
        eq(window.StudeniquA11y.audit(win.document), []);
        var names = Array.prototype.map.call($('syl-list').querySelectorAll('input'), window.StudeniquA11y.accessibleName);
        eq(names.filter(function (n, i) { return names.indexOf(n) !== i; }), [], 'repeated names');
        $('syl-cancel').click();
      });
    });

    test('syllabus: a photo is sent as a smaller JPEG', function () {
      var canvas = document.createElement('canvas');
      canvas.width = 3000; canvas.height = 1500;
      win.AI.next = function () { return Promise.resolve({ items: [] }); };
      return new Promise(function (r) { canvas.toBlob(r, 'image/png'); }).then(function (blob) {
        var dt = new win.DataTransfer();
        dt.items.add(new win.File([blob], 'photo.png', { type: 'image/png' }));
        $('syl-file').files = dt.files;
        $('syl-form').requestSubmit();
        return waitFor(function () { return win.AI.calls.length; });
      }).then(function () {
        return new Promise(function (resolve, reject) {
          var img = new Image();
          img.onload = function () { resolve(img); };
          img.onerror = reject;
          img.src = 'data:image/jpeg;base64,' + win.AI.calls[0].file;
        });
      }).then(function (img) {
        eq([img.width, img.height], [2000, 1000]);
        ok(/^\/9j\//.test(win.AI.calls[0].file), 'JPEG');
        ok(/לא נמצאו/.test($('syl-status').textContent));
        $('syl-form').reset();
      });
    });

    test('syllabus: a failed read explains itself and adds nothing', function () {
      win.AI.next = function () { return Promise.reject(Object.assign(new Error('x'), { status: 422 })); };
      return readText().then(function () {
        ok(/20 עמודים/.test($('syl-status').textContent));
        ok($('syl-review').hidden); ok(!$('syl-read').disabled); eq(titles(), ['עבודה']);
      });
    });

    test('syllabus: approved items are saved with the corrections', function () {
      win.AI.next = function () { return Promise.resolve(found()); };
      return readText().then(function () {
        var set = function (id, v) { $(id).value = v; $(id).dispatchEvent(new win.Event('input', { bubbles: true })); };
        set('syl-hours-0', '3');
        set('syl-due-1', '2098-02-01'); // a date for the item that had none also selects it
        eq($('syl-add').textContent, 'הוספת 2 משימות');
        $('syl-review').requestSubmit();
        eq(titles().slice().sort(), ['מצגת', 'עבודה', 'תרגיל 4'].sort());
        ok($('syl-review').hidden);
        return new Promise(function (r) { setTimeout(r, 700); });
      }).then(function () {
        eq(win.AI.saves, 1);
        var t = win.AI.saved.tasks.filter(function (x) { return x.title === 'תרגיל 4'; })[0];
        eq([t.due, t.estHours, t.status], ['2098-01-05', 3, 'todo']);
      });
    });

    var suggestBtn = function () { return win.document.querySelector('[data-focus="suggest-t1"]'); };
    var reply = { estHours: 4, subtasks: ['קריאה', 'כתיבה'], reason: 'לפי עבודה קצרה.' };

    test('suggest: the suggestion is a draft, and cancel saves nothing', function () {
      win.AI.next = function () { return Promise.resolve(reply); };
      var saves = win.AI.saves;
      suggestBtn().focus();
      suggestBtn().click();
      ok(/מכין הצעה/.test($('task-list').textContent), 'shows that it is working');
      return tick().then(function () {
        eq(win.document.activeElement.id, 'sug-title');
        ok(!$('sug-use-hours').checked, 'the student already wrote 10 hours');
        ok(/עכשיו: 10/.test($('task-list').textContent));
        eq(window.StudeniquA11y.audit(win.document), []);
        $('sug-cancel').click();
        ok(!$('sug-title'));
        eq(win.document.activeElement, suggestBtn());
        eq(win.AI.saves, saves);
      });
    });

    test('suggest: a failure is explained and the task stays as it was', function () {
      win.AI.next = function () { return Promise.reject(Object.assign(new Error('x'), { status: 429 })); };
      suggestBtn().click();
      return tick().then(function () {
        ok(/ידנית/.test($('task-list').textContent));
        ok(/10 שעות/.test($('task-list').textContent));
      });
    });

    test('suggest: approving adds only what is selected, and saves it', function () {
      win.AI.next = function () { return Promise.resolve(reply); };
      suggestBtn().click();
      return tick().then(function () {
        $('task-list').querySelectorAll('.sug .subtasks input')[1].click();
        $('sug-approve').click();
        ok(/10 שעות/.test($('task-list').textContent), 'hours kept');
        ok(/0\/1 תתי-משימות/.test($('task-list').textContent), $('task-list').textContent);
        return waitFor(function () { return win.AI.saved && win.AI.saved.tasks.some(function (x) { return x.subtasks.length; }); });
      }).then(function () {
        eq(win.AI.saved.tasks.filter(function (x) { return x.id === 't1'; })[0].subtasks, [{ title: 'קריאה', done: false }]);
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
