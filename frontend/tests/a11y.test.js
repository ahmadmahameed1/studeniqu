/*
 * Accessibility tests (WCAG 2.2 AA). Pure checks run right away; the rest load the real app
 * (index.html) in a hidden iframe, signed in as a fake user (no network calls), and test it with the keyboard-focus API and an automatic audit.
 * The iframe tests need a local static server (file:// blocks access to the iframe); without one
 * they are reported as skipped, not as passed.
 * The tests use the app's localStorage, so they save it first and restore it at the end.
 */
(function () {
  'use strict';
  var A = window.StudeniquA11y;
  var CH = window.Studeniqu.charts;
  var results = [];

  function record(name, fn) {
    try { fn(); results.push({ name: name, ok: true }); }
    catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(a, b, msg) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa);
  }
  function ok(v, msg) { if (!v) throw new Error(msg || 'expected true'); }

  /* Keep in sync with :root in css/style.css (the iframe test checks the current scheme matches). */
  var PALETTE = {
    light: { text: '#2b1d16', muted: '#6e5245', bg: '#fff8f1', card: '#ffffff', chip: '#fff0e6', warn: '#b32626',
      'warn-bg': '#ffe5e2', primary: '#ff8a4c', 'primary-text': '#2b1408', 'control-border': '#94705c', focus: '#6447c9',
      'title-1': '#b0461a', 'title-2': '#b32626', 'title-3': '#6447c9',
      'bg-glow-1': '#ffe3d3', 'bg-glow-2': '#ece4ff', 'bg-glow-3': '#fff1c7' },
    dark: { text: '#fbefe6', muted: '#d2b8a9', bg: '#1c1411', card: '#271c17', chip: '#33251e', warn: '#ff9494',
      'warn-bg': '#3d2323', primary: '#ff8a4c', 'primary-text': '#2b1408', 'control-border': '#a78a7a', focus: '#c6b4ff',
      'title-1': '#ffa877', 'title-2': '#ff9494', 'title-3': '#c6b4ff',
      'bg-glow-1': '#3a2318', 'bg-glow-2': '#2a2140', 'bg-glow-3': '#33281a' }
  };
  var SURFACES = ['bg', 'card', 'chip', 'warn-bg'];

  function contrastProblems(p) {
    var bad = [];
    SURFACES.forEach(function (s) {
      ['text', 'muted', 'warn'].forEach(function (t) {          // text: 4.5:1 (1.4.3)
        var r = A.contrastRatio(p[t], p[s]);
        if (r < 4.5) bad.push(t + ' on ' + s + ' = ' + r);
      });
      ['control-border', 'focus'].forEach(function (u) {        // UI parts and focus ring: 3:1 (1.4.11)
        var r = A.contrastRatio(p[u], p[s]);
        if (r < 3) bad.push(u + ' on ' + s + ' = ' + r);
      });
    });
    ['bg-glow-1', 'bg-glow-2', 'bg-glow-3'].forEach(function (g) { // page background glows: text, muted, warn and title stay 4.5:1
      ['text', 'muted', 'warn', 'title-1', 'title-2', 'title-3'].forEach(function (t) {
        var r = A.contrastRatio(p[t], p[g]);
        if (r < 4.5) bad.push(t + ' on ' + g + ' = ' + r);
      });
    });
    ['title-1', 'title-2', 'title-3'].forEach(function (t) {      // main title gradient stops on the page: 4.5:1
      var r = A.contrastRatio(p[t], p.bg);
      if (r < 4.5) bad.push(t + ' on bg = ' + r);
    });
    var btn = A.contrastRatio(p['primary-text'], p.primary);
    if (btn < 4.5) bad.push('primary button text = ' + btn);
    return bad;
  }

  /* ---------- pure tests ---------- */

  record('a11y: contrast ratio formula', function () {
    eq(A.contrastRatio('#000000', '#ffffff'), 21);
    eq(A.contrastRatio('#fff', '#fff'), 1);
    eq(A.contrastRatio('#767676', '#ffffff'), 4.54);
  });

  record('a11y: light palette meets WCAG AA contrast', function () { eq(contrastProblems(PALETTE.light), []); });
  record('a11y: dark palette meets WCAG AA contrast', function () { eq(contrastProblems(PALETTE.dark), []); });

  record('a11y: old colors would fail (regression guard)', function () {
    ok(A.contrastRatio('#667085', '#eef1fb') < 4.5, 'old muted on chip');
    ok(A.contrastRatio('#e3e6ee', '#ffffff') < 3, 'old input border');
  });

  record('a11y: chart summaries read every value', function () {
    eq(CH.barsSummary([{ label: 'לביצוע', value: 4 }, { label: 'הושלם', value: 1 }], 'משימות'),
      'לביצוע: 4 משימות; הושלם: 1 משימות');
    eq(CH.columnsSummary([{ label: 'ראשון', planned: 2, capacity: 3 }], 'שעות'), 'ראשון: 2 שעות מתוך 3 פנויות');
  });

  record('a11y: accessible name helper', function () {
    var box = document.createElement('div');
    box.innerHTML = '<label>שם<input id="x1"></label><label for="x2">קורס</label><input id="x2">' +
      '<button aria-label="מחיקה">✕</button><button>שמירה</button><input id="x3">';
    document.body.appendChild(box);
    var q = function (s) { return box.querySelector(s); };
    eq(A.accessibleName(q('#x1')), 'שם');
    eq(A.accessibleName(q('#x2')), 'קורס');
    eq(A.accessibleName(q('button')), 'מחיקה');
    eq(A.accessibleName(q('button:nth-of-type(2)')), 'שמירה');
    eq(A.accessibleName(q('#x3')), '');
    box.remove();
  });

  /* ---------- tests on the real app (iframe) ---------- */

  var KEYS = ['studeniqu.lang', 'studeniqu.v1', 'studeniqu.chartsPrefs', 'studeniqu.priority.guest'];
  KEYS.push('studeniqu.theme');
  var saved = {};
  function backup() { KEYS.forEach(function (k) { saved[k] = localStorage.getItem(k); localStorage.removeItem(k); }); }
  function restore() { KEYS.forEach(function (k) { if (saved[k] == null) localStorage.removeItem(k); else localStorage.setItem(k, saved[k]); }); }
  KEYS.push('studeniqu.accent');

  /* The browser blocks reading rules of stylesheets from other sites (Google Fonts). */
  function ownSheets(doc) {
    return Array.prototype.filter.call(doc.styleSheets, function (s) { return !s.href || s.href.indexOf(location.origin) === 0; });
  }

  function appTests(win) {
    var doc = win.document;
    var $ = function (id) { return doc.getElementById(id); };
    var active = function () { return doc.activeElement; };
    var key = function () { return active() && active().getAttribute('data-focus'); };
    win.confirm = function () { return true; };

    record('app: automatic audit passes on the empty page', function () { eq(A.audit(doc), []); });

    $('sample-btn').click();

    record('app: automatic audit passes with sample data and charts', function () {
      ok(doc.querySelectorAll('#task-list > li').length > 0, 'sample tasks shown');
      eq(A.audit(doc), []);
    });

    record('app: the calendar export downloads the open tasks and says how many', function () {
      var make = win.URL.createObjectURL, click = win.HTMLAnchorElement.prototype.click, got = {};
      win.URL.createObjectURL = function (blob) { got.type = blob.type; got.size = blob.size; return 'blob:test'; };
      win.HTMLAnchorElement.prototype.click = function () { got.name = this.download; };
      try { $('ics-btn').click(); } finally {
        win.URL.createObjectURL = make;
        win.HTMLAnchorElement.prototype.click = click;
      }
      ok(/^studeniqu-\d{4}-\d{2}-\d{2}\.ics$/.test(got.name), got.name);
      ok(got.type.indexOf('text/calendar') === 0 && got.size > 200);
      eq(Number($('data-msg').textContent.match(/\d+/)[0]), doc.querySelectorAll('#task-list > li:not(.done)').length);
    });

    record('app: every task control names its task', function () {
      var first = doc.querySelector('#task-list > li');
      var title = first.querySelector('.task-title').textContent;
      ok(first.querySelector('.task-title').tagName === 'H3', 'task title is a heading');
      Array.prototype.forEach.call(first.querySelectorAll('select, .task-actions button'), function (c) {
        ok(A.accessibleName(c).indexOf(title) !== -1, A.accessibleName(c) + ' should mention ' + title);
      });
    });

    record('app: search highlights a subtask match with readable contrast and keeps names', function () {
      var box = doc.getElementById('task-search');
      var sub = doc.querySelector('#task-list .subtasks li span').textContent;
      var search = function (v) { box.value = v; box.dispatchEvent(new win.Event('input')); };
      var hex = function (c) { return '#' + c.match(/\d+/g).slice(0, 3).map(function (n) { return ('0' + Number(n).toString(16)).slice(-2); }).join(''); };
      search(sub);
      var mark = doc.querySelector('#task-list .subtasks mark');
      ok(mark, 'the matching subtask is highlighted');
      eq(mark.textContent, sub);
      var cs = win.getComputedStyle(mark);
      ok(A.contrastRatio(hex(cs.color), hex(cs.backgroundColor)) >= 4.5, 'highlight contrast');
      eq(A.accessibleName(mark.closest('li').querySelector('input')), sub);
      search('');
      eq(doc.querySelectorAll('#task-list mark').length, 0);
    });

    record('app: course filter has a name, filters the list and keeps focus', function () {
      var select = doc.getElementById('task-course-filter');
      var count = function () { return doc.querySelectorAll('#task-list > li').length; };
      var pick = function (v) { select.value = v; select.dispatchEvent(new win.Event('change')); };
      var before = count();
      var course = Array.prototype.filter.call(select.options, function (o) { return o.value.indexOf('c:') === 0; })[0];
      var expected = Number(course.textContent.match(/\((\d+)\)$/)[1]);
      ok(A.accessibleName(select).indexOf('סינון לפי קורס') !== -1, 'accessible name');
      select.focus();
      pick(course.value);
      eq(count(), expected);
      ok(expected < before, 'the list is shorter');
      ok(doc.activeElement === select, 'focus stays on the select');
      pick('all');
      eq(count(), before);
    });

    record('app: sort order button is named, flips the list, keeps focus and hides for "smart"', function () {
      var select = doc.getElementById('task-sort');
      var button = doc.getElementById('task-sort-dir');
      var first = function () { return doc.querySelector('#task-list .task-title').textContent; };
      var pick = function (v) { select.value = v; select.dispatchEvent(new win.Event('change')); };
      ok(button.hidden, 'hidden for the smart sort');
      pick('due');
      ok(!button.hidden, 'shown for the due date sort');
      ok(A.accessibleName(button).indexOf('מהמוקדם למאוחר') !== -1, 'the name has the visible order');
      var earliest = first();
      button.focus();
      button.click();
      ok(first() !== earliest, 'the order changed');
      ok(A.accessibleName(button).indexOf('מהמאוחר למוקדם') !== -1, 'the name follows the order');
      ok(doc.activeElement === button, 'focus stays on the button');
      pick('smart');
      ok(button.hidden, 'hidden again');
    });

    record('app: a deleted task can be brought back, with its place, completion date and keyboard focus', function () {
      var ACH = 'studeniqu.achievements.guest';
      var order = function () { return Array.prototype.map.call(doc.querySelectorAll('#task-list .task-title'), function (t) { return t.textContent; }); };
      var before = order();
      var done = doc.querySelector('#task-list > li.done [data-focus^="status-"]');
      var id = done.getAttribute('data-focus').slice(7);
      var store = JSON.parse(localStorage.getItem(ACH)) || {};
      var hadDate = (store.log || {})[id];
      store.log = Object.assign({}, store.log);
      store.log[id] = '2026-01-05';
      localStorage.setItem(ACH, JSON.stringify(store));
      ok($('undo-btn').hidden, 'nothing to undo yet');

      done.closest('li').querySelector('.task-actions .danger').click();
      eq(order().length, before.length - 1);
      eq(active().id, 'tasks-title');
      ok(!$('undo-btn').hidden && /נמחקה/.test($('undo-text').textContent));
      eq(JSON.parse(localStorage.getItem(ACH)).log[id], undefined, 'the date went with the task');
      eq(A.audit(doc), []);

      $('undo-btn').click();
      eq(order(), before, 'same place');
      eq(key(), 'edit-' + id);
      eq(JSON.parse(localStorage.getItem(ACH)).log[id], '2026-01-05');
      ok($('undo-btn').hidden && /חזרה לרשימה/.test($('undo-text').textContent));
      $('undo-close').click();
      eq([$('undo-text').textContent, $('undo-close').hidden], ['', true]);
      store = JSON.parse(localStorage.getItem(ACH));
      if (hadDate) store.log[id] = hadDate; else delete store.log[id];
      localStorage.setItem(ACH, JSON.stringify(store));
    });

    record('app: a deletion cannot be undone into other data', function () {
      doc.querySelector('#task-list .task-actions .danger').click();
      ok(!$('undo-btn').hidden);
      $('sample-btn').click();
      eq([$('undo-btn').hidden, $('undo-text').textContent], [true, '']);
    });

    record('app: upcoming exams are listed, and editing one moves focus to the form', function () {
      var items = doc.querySelectorAll('#exams-list li');
      eq(items.length, 1, 'the sample data has one exam');
      ok(doc.getElementById('exams-empty').hidden);
      var title = items[0].querySelector('.exam-title').textContent;
      var edit = items[0].querySelector('button');
      ok(A.accessibleName(edit).indexOf(title) !== -1, 'the button names the exam');
      edit.click();
      eq(doc.activeElement.id, 'task-title');
      eq(doc.activeElement.value, title);
      doc.getElementById('task-cancel').click();
    });

    record('app: marking a priority keeps focus, is readable and is stored', function () {
      var find = function () { return doc.querySelector('#task-list select.priority'); };
      var hex = function (c) { return '#' + c.match(/\d+/g).slice(0, 3).map(function (n) { return ('0' + Number(n).toString(16)).slice(-2); }).join(''); };
      var set = function (v) { var s = find(); s.focus(); s.value = v; s.dispatchEvent(new win.Event('change')); };
      var k = find().getAttribute('data-focus');
      var id = k.replace('priority-', '');
      var stored = function () {
        return JSON.parse(localStorage.getItem('studeniqu.priority.guest'))[id]; // the fake user has no id
      };
      set('high');
      eq(key(), k);
      eq(find().value, 'high');
      var cs = win.getComputedStyle(find());
      ok(A.contrastRatio(hex(cs.color), hex(cs.backgroundColor)) >= 4.5, 'contrast of the high level');
      eq(stored(), 'high');
      set('normal');
      eq(stored(), undefined);
    });

    record('app: priority filter has a name, filters the list and keeps focus', function () {
      var select = $('task-priority-filter');
      ok(A.accessibleName(select).indexOf('סינון לפי עדיפות') === 0, A.accessibleName(select));
      var all = doc.querySelectorAll('#task-list > li').length;
      var high = Array.prototype.filter.call(doc.querySelectorAll('#task-list select.priority'), function (s) { return s.value === 'high'; }).length;
      var choose = function (v) { select.value = v; select.dispatchEvent(new win.Event('change')); };
      select.focus();
      choose('high');
      eq(doc.querySelectorAll('#task-list > li').length, high);
      eq(active().id, 'task-priority-filter');
      eq(select.value, 'high');
      choose('all');
      eq(doc.querySelectorAll('#task-list > li').length, all);
    });

    record('app: the calendar title hides and shows the calendar and keeps the choice', function () {
      var KEY = 'studeniqu.calendarHidden', before = win.localStorage.getItem(KEY);
      var toggle = doc.getElementById('cal-toggle'), panel = doc.getElementById('cal-panel');
      try {
        if (panel.hidden) toggle.click();
        eq(toggle.getAttribute('aria-expanded'), 'true');
        toggle.focus();
        toggle.click();
        ok(panel.hidden, 'hidden');
        eq(panel.getBoundingClientRect().height, 0, 'takes no room');
        eq(toggle.getAttribute('aria-expanded'), 'false');
        eq(doc.activeElement.id, 'cal-toggle', 'focus stays on the button');
        eq(win.localStorage.getItem(KEY), '1', 'the choice is kept');
        toggle.click();
        ok(!panel.hidden, 'shown again');
        eq(win.localStorage.getItem(KEY), '0');
      } finally {
        if (before === null) win.localStorage.removeItem(KEY); else win.localStorage.setItem(KEY, before);
      }
    });

    record('app: the charts title hides and shows the charts and keeps the choice', function () {
      var KEY = 'studeniqu.chartsPrefs', before = win.localStorage.getItem(KEY);
      var toggle = doc.getElementById('charts-toggle'), body = doc.getElementById('charts-body');
      try {
        if (body.hidden) toggle.click();
        ok(body.querySelector('svg, table, p'), 'charts are drawn');
        toggle.focus();
        toggle.click();
        ok(body.hidden && doc.getElementById('charts-controls').hidden, 'charts and the table option are hidden');
        eq(toggle.getAttribute('aria-expanded'), 'false');
        eq(doc.activeElement.id, 'charts-toggle', 'focus stays on the button');
        eq(JSON.parse(win.localStorage.getItem(KEY)).show, false, 'the choice is kept');
        toggle.click();
        ok(!body.hidden && !doc.getElementById('charts-controls').hidden, 'shown again');
        eq(toggle.getAttribute('aria-expanded'), 'true');
      } finally {
        if (before === null) win.localStorage.removeItem(KEY); else win.localStorage.setItem(KEY, before);
      }
    });

    record('app: calendar days are named buttons that open the day and keep focus', function () {
      var C = win.Studeniqu.calendar;
      var total = 0;
      var month = function () { return doc.getElementById('cal-month').textContent; };
      var start = month();
      // The sample tasks are near today, so they are in the previous, current or next month.
      doc.getElementById('cal-prev').click();
      for (var i = 0; i < 3; i++) {
        Array.prototype.forEach.call(doc.querySelectorAll('#cal-body .cal-count'), function (c) { total += Number(c.textContent); });
        if (i < 2) doc.getElementById('cal-next').click();
      }
      eq(total, doc.querySelectorAll('#task-list > li').length, 'every task is in the calendar');
      doc.getElementById('cal-now').click();
      eq(month(), start);
      eq(key() || doc.activeElement.id, 'cal-next', 'focus is not lost on the disabled button');
      eq(doc.querySelectorAll('#cal-body [aria-current="date"]').length, 1);
      if (!doc.querySelector('#cal-body .cal-task')) doc.getElementById('cal-next').click();
      var day = doc.querySelector('#cal-body .cal-task').closest('button');
      var title = day.querySelector('.cal-task').textContent;
      ok(A.accessibleName(day).indexOf(title) !== -1, 'the name has the task');
      var k = day.getAttribute('data-focus');
      day.focus();
      day.click();
      eq(key(), k);
      eq(active().getAttribute('aria-pressed'), 'true');
      ok(doc.getElementById('cal-detail').textContent.indexOf(title) !== -1, 'the day is open');
      eq(A.audit(doc), []);
      doc.getElementById('cal-now').click();
      ok(C, 'module loaded');
    });

    record('app: changing a task status keeps keyboard focus on it', function () {
      var sel = doc.querySelector('#task-list select');
      var k = sel.getAttribute('data-focus');
      sel.focus();
      sel.value = 'doing';
      sel.dispatchEvent(new win.Event('change'));
      eq(key(), k);
      ok(active() !== sel, 'list was re-rendered (new element)');
    });

    record('app: study history explains a mistake, adds and deletes an entry, and keeps focus', function () {
      var KEY = 'studeniqu.studylog.guest', old = localStorage.getItem(KEY);
      var submit = function (minutes) { $('log-minutes').value = minutes; $('log-form').requestSubmit(); };
      try {
        localStorage.removeItem(KEY);
        submit('');
        eq([active().id, $('log-minutes').getAttribute('aria-invalid')], ['log-minutes', 'true']);
        ok(/1 ל-720/.test($('log-status').textContent));
        var option = $('log-task').options[1];
        $('log-task').value = option.value;
        submit('90');
        eq($('log-minutes').getAttribute('aria-invalid'), 'false');
        eq(JSON.parse(localStorage.getItem(KEY)).length, 1);
        ok(/1 שע׳ 30 דק׳/.test($('log-week').textContent), $('log-week').textContent);
        var item = doc.querySelector('#log-days li');
        eq(item.querySelector('.log-name').textContent, option.textContent);
        $('log-details').open = true;
        eq(A.audit(doc), []);
        item.querySelector('button').click();
        eq([doc.querySelectorAll('#log-days li').length, active().id], [0, 'log-title']);
        submit('30');
        localStorage.removeItem(KEY); // the data was reset in another tab
        submit('20');
        eq(JSON.parse(localStorage.getItem(KEY)).map(function (x) { return x.minutes; }), [20], 'deleted entries do not come back');
      } finally {
        $('log-task').value = '';
        $('log-details').open = false;
        if (old === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, old);
      }
    });

    record('app: ticking a subtask keeps keyboard focus on it', function () {
      var cb = doc.querySelector('#task-list .subtasks input[type="checkbox"]');
      var k = cb.getAttribute('data-focus');
      cb.focus();
      cb.click();
      eq(key(), k);
    });

    record('app: finishing a task grows the plant once, and the celebration can be turned off', function () {
      var KEY = 'studeniqu.plant.guest', old = localStorage.getItem(KEY);
      var open = doc.querySelector('#task-list > li:not(.done) [data-focus^="status-"]');
      var id = open.getAttribute('data-focus'), was = open.value;
      var mark = function (v) {
        var s = doc.querySelector('#task-list [data-focus="' + id + '"]');
        s.value = v;
        s.dispatchEvent(new win.Event('change'));
      };
      var leaves = function () { return doc.querySelectorAll('#plant-pic .p-leaf').length; };
      var clear = function () {
        $('toast-close').click();
        Array.prototype.forEach.call(doc.querySelectorAll('.confetti'), function (c) { c.remove(); });
      };
      try {
        ok($('hello').textContent && $('hello-line').textContent, 'greeting');
        ok(/^הצמח שלך: ./.test($('plant-btn').getAttribute('aria-label')));
        var said = $('hello-line').textContent;
        $('plant-btn').click();
        ok($('hello-line').textContent && $('hello-line').textContent !== said, 'the plant answers');
        clear();
        var before = leaves();
        mark('done');
        eq(leaves(), before + 1);
        ok($('toast-text').textContent, 'praise');
        var still = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
        eq(doc.querySelectorAll('.confetti[aria-hidden="true"]').length, still ? 0 : 1);
        eq(A.audit(doc), []);
        clear();
        mark(was);
        eq(leaves(), before + 1, 'reopening takes nothing away');
        mark('done');
        eq(doc.querySelectorAll('.confetti').length, 0, 'the same task is not celebrated twice');
        mark(was);
        clear();
        $('celebrate').click();
        localStorage.setItem(KEY, JSON.stringify({ ids: [], celebrate: false }));
        mark('done');
        eq([doc.querySelectorAll('.confetti').length, $('celebrate').checked], [0, false]);
      } finally {
        mark(was);
        clear();
        if (old === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, old);
        $('celebrate').checked = true;
      }
    });

    record('app: a weekly goal is named, and reaching it is announced once', function () {
      var KEY = 'studeniqu.goal.guest', old = localStorage.getItem(KEY);
      var input = $('goal-target');
      var choose = function (v) { input.value = v; input.dispatchEvent(new win.Event('change')); };
      var mark = function (id, v) {
        var s = doc.querySelector('#task-list [data-focus="' + id + '"]');
        s.value = v;
        s.dispatchEvent(new win.Event('change'));
      };
      var open = doc.querySelector('#task-list > li:not(.done) select');
      var id = open.getAttribute('data-focus'), was = open.value;
      try {
        ok(A.accessibleName(input).indexOf('היעד שלי') === 0);
        choose('1');
        var start = Number($('goal-line').textContent.match(/\d+/)[0]); // tasks already finished this week
        choose(String(start + 1));
        ok(!$('goal-bar').hidden);
        mark(id, 'done');
        eq($('goal-bar').getAttribute('aria-valuenow'), '100');
        ok(/הגעת ליעד השבועי שלך/.test($('toast-text').textContent), $('toast-text').textContent);
        eq(A.audit(doc), []);
        $('toast-close').click();
        mark(id, was);
        mark(id, 'done');
        ok(!/היעד השבועי/.test($('toast-text').textContent), 'not announced twice');
        localStorage.removeItem(KEY); // the data was reset in another tab
        mark(id, was);
        ok($('goal-bar').hidden, 'a deleted goal does not come back');
      } finally {
        mark(id, was);
        choose('');
        ok($('goal-bar').hidden, 'no goal, no bar');
        if (old === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, old);
      }
    });

    record('app: adding a subtask keeps focus in its input', function () {
      var input = doc.querySelector('#task-list .sub-form input');
      var k = input.getAttribute('data-focus');
      var before = doc.querySelectorAll('#task-list .subtasks li').length;
      input.focus();
      input.value = 'בדיקת נגישות';
      input.form.requestSubmit();
      eq(key(), k);
      eq(doc.querySelectorAll('#task-list .subtasks li').length, before + 1);
    });

    record('app: the focus timer is named, runs, and announces a finished round', function () {
      var KEY = 'studeniqu.pomodoro.guest', old = localStorage.getItem(KEY);
      try {
        $('pomo-reset').click();
        var toggle = $('pomo-toggle');
        eq(toggle.textContent, 'התחלת ריכוז');
        eq($('pomo-task').options.length, 1 + doc.querySelectorAll('#task-list > li:not(.done)').length, 'open tasks');
        toggle.focus();
        toggle.click();
        eq([toggle.textContent, active().id], ['השהיה', 'pomo-toggle']);
        var s = JSON.parse(localStorage.getItem(KEY));
        ok(s.endsAt > Date.now() + 24 * 60000, 'the end is stored');
        s.endsAt = Date.now() - 1;
        s.rounds = 0;
        localStorage.setItem(KEY, JSON.stringify(s));
        $('lang-switch').querySelector('[value="en"]').click(); // re-renders the page
        $('lang-switch').querySelector('[value="he"]').click();
        eq($('pomo-phase').textContent, 'הפסקה');
        ok(/^סבבי ריכוז היום: 1 /.test($('pomo-count').textContent), $('pomo-count').textContent);
        ok(/סיימת סבב ריכוז/.test($('toast-text').textContent), 'announced');
        eq(A.audit(doc), []);
        $('toast-close').click();
      } finally {
        $('pomo-reset').click();
        if (old === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, old);
      }
    });

    record('app: the focus timer follows a second tab, and a reset there is not undone here', function () {
      var KEY = 'studeniqu.pomodoro.guest', old = localStorage.getItem(KEY);
      var fromOtherTab = function (value) {
        if (value === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, value);
        win.dispatchEvent(new win.StorageEvent('storage', { key: KEY, newValue: value }));
      };
      try {
        $('pomo-reset').click();
        var s = JSON.parse(localStorage.getItem(KEY));
        s.status = 'running';
        s.minutes = 50;
        s.endsAt = Date.now() + 40 * 60000;
        s.rounds = 3;
        fromOtherTab(JSON.stringify(s));
        eq([$('pomo-toggle').textContent, $('pomo-minutes').value], ['השהיה', '50']);
        ok(/^(40:00|39:5\d)$/.test($('pomo-clock').textContent), $('pomo-clock').textContent);
        $('pomo-toggle').click(); // this tab has now saved too
        fromOtherTab(null);
        eq([$('pomo-toggle').textContent, $('pomo-clock').textContent], ['התחלת ריכוז', '25:00']);
        ok(!/\d/.test($('pomo-count').textContent), $('pomo-count').textContent);
      } finally {
        $('pomo-reset').click();
        if (old === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, old);
      }
    });

    record('app: plan proposal moves focus to the proposal heading', function () {
      $('propose-btn').focus();
      $('propose-btn').click();
      eq(active().id, 'draft-title');
    });

    record('app: chat change keeps focus in the chat input', function () {
      $('chat-input').focus();
      $('chat-input').value = 'בלי יום שישי';
      $('chat-form').requestSubmit();
      eq(active().id, 'chat-input');
      ok($('chat-log').getAttribute('role') === 'log', 'chat log is a live log');
    });

    record('app: reject returns focus to "propose plan"', function () {
      $('reject-btn').click();
      eq(active().id, 'propose-btn');
    });

    record('app: approve moves focus to the approved plan', function () {
      $('propose-btn').click();
      $('approve-btn').click();
      eq(active().id, 'approved-title');
    });

    record('app: the weekly report opens in a named dialog, lists the tasks and can show last week', function () {
      $('report-btn').click();
      ok($('report-dialog').open);
      eq(active().id, 'report-title');
      eq(A.audit(doc), []);
      ok(doc.querySelectorAll('#report-body h3').length >= 2);
      var range = doc.querySelector('.report-range').textContent;
      $('report-week').value = '1';
      $('report-week').dispatchEvent(new win.Event('change'));
      ok(doc.querySelector('.report-range').textContent !== range, 'another week');
      $('report-close').click();
      ok(!$('report-dialog').open);
    });

    record('app: deleting a task moves focus to the task list heading', function () {
      var n = doc.querySelectorAll('#task-list > li').length;
      doc.querySelector('#task-list .btn.danger').click();
      eq(doc.querySelectorAll('#task-list > li').length, n - 1);
      eq(active().id, 'tasks-title');
    });

    record('app: a snoozed notification leaves the list, keeps focus in the panel and can be shown again', function () {
      $('notif-btn').click();
      var count = function () { return doc.querySelectorAll('#notif-list > li').length; };
      var before = count();
      var button = doc.querySelector('#notif-list .notif-snooze');
      ok(A.accessibleName(button).length > button.textContent.length, 'the button names its notification');
      button.click();
      eq(count(), before - 1);
      eq(active().id, 'notif-title');
      ok(!$('notif-snoozed').hidden);
      eq(A.audit(doc), []);
      $('notif-wake').click();
      eq(count(), before);
      ok($('notif-snoozed').hidden);
      $('notif-close').click();
    });

    record('app: skip link is first, appears on focus and leads to <main>', function () {
      var skip = doc.querySelector('.skip-link');
      ok(skip.getBoundingClientRect().bottom <= 0, 'hidden before focus');
      // :focus only matches while the browser window has focus, which a test page may not have,
      // so check the rules: fixed position (visible even when scrolled) and moved into view on :focus.
      eq(win.getComputedStyle(skip).position, 'fixed');
      var shown = false;
      ownSheets(doc).forEach( function (sheet) {
        Array.prototype.forEach.call(sheet.cssRules, function (r) {
          if (r.selectorText === '.skip-link:focus' && parseFloat(r.style.top) >= 0) shown = true;
        });
      });
      ok(shown, '.skip-link:focus moves it into view');
      eq(skip.getAttribute('href'), '#app-view');
      eq($('app-view').getAttribute('tabindex'), '-1');
    });

    record('app: focus ring rule exists and is at least 2px', function () {
      var found = false;
      ownSheets(doc).forEach( function (sheet) {
        Array.prototype.forEach.call(sheet.cssRules, function (r) {
          // outline uses var(), so read the shorthand ("3px solid var(--focus)") instead of outline-width.
          if (r.selectorText === ':focus-visible' && parseFloat(r.style.outline || r.style.outlineWidth) >= 2) found = true;
        });
      });
      ok(found, ':focus-visible { outline >= 2px } missing');
    });

    record('app: main title keeps its text, animates only without reduced motion, and has a high-contrast fallback', function () {
      var h1 = doc.querySelector('h1');
      eq(h1.textContent.trim(), 'STUDENIQU'); // screen readers read the heading text
      var animated = [], motionSafe = false, forced = false;
      ownSheets(doc).forEach(function (sheet) {
        Array.prototype.forEach.call(sheet.cssRules, function (r) {
          if (r.style && r.style.animationName && /\.brand/.test(r.selectorText)) animated.push(r.selectorText);
          if (!r.media) return;
          var inner = Array.prototype.map.call(r.cssRules, function (x) { return x.cssText; }).join(' ');
          if (/prefers-reduced-motion: no-preference/.test(r.media.mediaText) && /\.brand-text[^}]*animation/.test(inner)) motionSafe = true;
          if (/forced-colors: active/.test(r.media.mediaText) && /\.brand-text[^}]*canvastext/i.test(inner)) forced = true;
        });
      });
      eq(animated, [], 'title animations outside a reduced-motion check');
      ok(motionSafe, 'title entry animation inside @media (prefers-reduced-motion: no-preference)');
      ok(forced, 'title falls back to CanvasText in forced-colors mode');
    });

    record('app: the close button of the success message has the color of its text, in light and dark', function () {
      eq(win.getComputedStyle($('toast-close')).color, win.getComputedStyle($('toast')).color);
    });

    record('app: the achievements card comes after the tasks and the plan, with its badges folded', function () {
      var card = doc.querySelector('.achievements');
      ok(doc.getElementById('plan-title').compareDocumentPosition(card) & 4, 'card is after the plan'); // 4 = following
      ok(!doc.querySelector('.ach-details').open, 'badges start folded');
    });

    record('app: light and dark can be chosen, match the palette, and are remembered', function () {
      var select = $('theme-select');
      eq(A.accessibleName(select).indexOf('מראה האתר'), 0);
      eq(select.value, 'auto');
      var root = win.getComputedStyle(doc.documentElement);
      var choose = function (v) { select.value = v; select.dispatchEvent(new win.Event('change')); };
      ['dark', 'light'].forEach(function (scheme) {
        choose(scheme);
        Object.keys(PALETTE[scheme]).forEach(function (name) {
          if (name === 'primary' || name === 'focus') return; // these point to another variable
          eq(root.getPropertyValue('--' + name).trim().toLowerCase().replace(/^#fff$/, '#ffffff'), PALETTE[scheme][name], scheme + ' ' + name);
        });
        eq(root.colorScheme, scheme === 'dark' ? 'dark' : 'normal');
        eq(localStorage.getItem('studeniqu.theme'), scheme);
      });
      eq(win.Studeniqu.theme.clean('constructor'), 'auto', 'an unknown value');
      choose('auto');
      eq(root.getPropertyValue('--bg').trim().toLowerCase(), PALETTE[win.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'].bg);
    });

    record('app: small buttons are at least 24x24 px (WCAG 2.5.8)', function () {
      Array.prototype.forEach.call(doc.querySelectorAll('.btn.small'), function (b) {
        if (!b.offsetParent) return; // hidden, for example on the sign-in screen
        var r = b.getBoundingClientRect();
        ok(r.width >= 24 && r.height >= 24, A.accessibleName(b) + ' is ' + Math.round(r.width) + 'x' + Math.round(r.height));
      });
    });

    record('app: every accent color is readable, changes the buttons and is remembered', function () {
      var ACC = win.Studeniqu.accent;
      var root = win.getComputedStyle(doc.documentElement);
      var text = root.getPropertyValue('--primary-text').trim();
      var before = root.getPropertyValue('--grad-warm').trim();
      Object.keys(ACC.COLORS).reverse().forEach(function (name) { // orange, already chosen, goes last
        var input = doc.querySelector('#accent input[value="' + name + '"]');
        ok(A.accessibleName(input), 'named');
        input.click();
        ACC.COLORS[name].forEach(function (c) { ok(A.contrastRatio(text, c) >= 4.5, name + ' ' + c + ' = ' + A.contrastRatio(text, c)); });
        eq(root.getPropertyValue('--grad-warm').trim().toLowerCase(), ACC.gradient(name).toLowerCase());
        eq(localStorage.getItem('studeniqu.accent'), name);
      });
      eq(A.audit(doc), []);
      doc.querySelector('#accent input[value="orange"]').click();
      eq(root.getPropertyValue('--grad-warm').trim(), before, 'the default is the design as it was');
    });

    record('app: CSS colors match the tested palette (current color scheme)', function () {
      var dark = win.matchMedia('(prefers-color-scheme: dark)').matches;
      var p = PALETTE[dark ? 'dark' : 'light'];
      var cs = win.getComputedStyle(doc.documentElement);
      Object.keys(p).forEach(function (name) {
        eq(cs.getPropertyValue('--' + name).trim().toLowerCase(), p[name], '--' + name + ' (' + (dark ? 'dark' : 'light') + ')');
      });
    });

    record('app: deleting the last open task is not celebrated, and finishing it is', function () {
      var KEY = 'studeniqu.achievements.guest', old = localStorage.getItem(KEY);
      var P = win.Studeniqu.planner, t0 = P.toISO(new Date());
      var add = function (title) {
        $('task-title').value = title;
        $('task-course').value = 'קורס בדיקה';
        $('task-due').value = t0;
        $('task-form').requestSubmit();
      };
      var item = function (title) {
        return Array.prototype.filter.call(doc.querySelectorAll('#task-list > li'), function (li) { return li.querySelector('.task-title').textContent === title; })[0];
      };
      var finish = function (title) {
        var s = item(title).querySelector('[data-focus^="status-"]');
        s.value = 'done';
        s.dispatchEvent(new win.Event('change'));
      };
      try {
        add('א'); add('ב'); add('ג');
        finish('א'); finish('ב');
        var store = JSON.parse(localStorage.getItem(KEY));
        store.earned = { first: t0, early: t0, steps: t0, planner: t0 };
        store.weekCelebrated = null;
        localStorage.setItem(KEY, JSON.stringify(store));
        $('toast-close').click();
        for (var li; (li = doc.querySelector('#task-list > li:not(.done)'));) {
          li.querySelector('.task-actions .danger').click();
          eq($('toast-text').textContent, '', 'after a deletion');
        }
        add('ד');
        finish('ד');
        var text = $('toast-text').textContent;
        ok(/השלמת את כל המשימות של השבוע/.test(text) && /קורס סגור/.test(text), text);
      } finally {
        $('toast-close').click();
        $('sample-btn').click();
        if (old === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, old);
      }
    });

    record('app: Hebrew right-to-left layout is kept', function () {
      eq(win.getComputedStyle(doc.body).direction, 'rtl');
      var skip = doc.querySelector('.skip-link');
      var r = skip.getBoundingClientRect();
      ok(r.right > win.innerWidth / 2, 'skip link sits on the right (inline start)');
      eq(win.getComputedStyle(doc.querySelector('.task-form')).direction, 'rtl');
    });
  }

  function report() {
    var failed = results.filter(function (r) { return !r.ok && !r.skipped; }).length;
    var ul = document.getElementById('a11y-results');
    results.forEach(function (r) {
      var li = document.createElement('li');
      li.className = r.skipped ? 'skip' : r.ok ? 'pass' : 'fail';
      li.textContent = (r.skipped ? '– ' : r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : ': ' + r.err);
      ul.appendChild(li);
    });
    var done = results.filter(function (r) { return !r.skipped; }).length;
    var summary = document.getElementById('a11y-summary');
    var skipped = results.length - done;
    summary.textContent = (done - failed) + ' / ' + done + ' עברו' + (skipped ? ' (' + skipped + ' דולגו)' : '');
    summary.className = failed ? 'fail' : 'pass';
    window.A11Y_RESULTS = { total: done, failed: failed, skipped: skipped, results: results };
  }

  var frame = document.createElement('iframe');
  frame.title = 'האפליקציה לבדיקה';
  frame.style.cssText = 'position:absolute;left:-10000px;top:0;width:1100px;height:900px;border:0';
  backup();

  /* Replaces the account and API calls in the iframe, so the app opens without signing in. */
  var FAKE_CLOUD = '<script>(function () {' +
    'var C = window.Studeniqu.cloud, never = function () { return new Promise(function () {}); };' +
    'C.available = function () { return true; };' +
    'C.currentUser = function () { return Promise.resolve({ name: "בדיקה" }); };' +
    'C.loadState = function () { return Promise.resolve({ saved: false, tasks: [] }); };' +
    'C.saveState = function () { return Promise.resolve({ ok: true }); };' +
    'C.sealNotes = C.addNote = C.deleteNote = never;' +
    '})();<\/script>';

  function run(win) {
    if (!win || !win.Studeniqu || win.document.getElementById('app-view').hidden) {
      results.push({ name: 'app tests in iframe', ok: false, skipped: true, err: 'דולג: יש להריץ דרך שרת מקומי (file:// חוסם גישה ל-iframe)' });
    } else {
      try { appTests(win); }
      catch (e) { results.push({ name: 'app tests crashed', ok: false, err: e.message }); }
    }
    restore();
    frame.remove();
    report();
  }

  frame.onload = function () {
    var win = frame.contentWindow, tries = 0;
    (function wait() {
      var view = win.document.getElementById('app-view');
      if ((view && !view.hidden) || ++tries > 50) return run(win);
      setTimeout(wait, 50);
    })();
  };
  /* planner.test.js replaces window.fetch for a moment, so start after it reports. */
  function plannerTestsDone() {
    return new Promise(function (resolve) {
      var tries = 0;
      (function wait() { if (window.TEST_RESULTS || ++tries > 100) resolve(); else setTimeout(wait, 50); })();
    });
  }

  plannerTestsDone().then(function () { return fetch('../index.html'); }).then(function (r) { return r.text(); }).then(function (html) {
    var tag = '<script src="js/cloud.js"><\/script>';
    frame.srcdoc = html.replace('<head>', '<head><base href="' + new URL('../', location.href).href + '">')
      .replace(tag, function () { return tag + FAKE_CLOUD; });
    document.body.appendChild(frame);
  }).catch(function () { run(null); });
})();
