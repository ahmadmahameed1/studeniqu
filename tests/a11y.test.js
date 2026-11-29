/*
 * Accessibility tests (WCAG 2.2 AA). Pure checks run right away; the rest load the real app
 * (index.html) in a hidden iframe and test it with the keyboard-focus API and an automatic audit.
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
    light: { text: '#1d2433', muted: '#5d6679', bg: '#f6f7fb', card: '#ffffff', chip: '#eef1fb', warn: '#c2410c',
      'warn-bg': '#fff4ed', primary: '#3355dd', 'primary-text': '#ffffff', 'control-border': '#7b8496', focus: '#3355dd' },
    dark: { text: '#e6e9f0', muted: '#98a2b3', bg: '#11141b', card: '#1a1f2a', chip: '#232a38', warn: '#fb923c',
      'warn-bg': '#2a1d14', primary: '#6d8bff', 'primary-text': '#0b0e14', 'control-border': '#7a849c', focus: '#8aa2ff' }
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

  var KEYS = ['studeniqu.v1', 'studeniqu.chartsPrefs'];
  var saved = {};
  function backup() { KEYS.forEach(function (k) { saved[k] = localStorage.getItem(k); localStorage.removeItem(k); }); }
  function restore() { KEYS.forEach(function (k) { if (saved[k] == null) localStorage.removeItem(k); else localStorage.setItem(k, saved[k]); }); }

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

    record('app: every task control names its task', function () {
      var first = doc.querySelector('#task-list > li');
      var title = first.querySelector('.task-title').textContent;
      ok(first.querySelector('.task-title').tagName === 'H3', 'task title is a heading');
      Array.prototype.forEach.call(first.querySelectorAll('select, .task-actions button'), function (c) {
        ok(A.accessibleName(c).indexOf(title) !== -1, A.accessibleName(c) + ' should mention ' + title);
      });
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

    record('app: ticking a subtask keeps keyboard focus on it', function () {
      var cb = doc.querySelector('#task-list .subtasks input[type="checkbox"]');
      var k = cb.getAttribute('data-focus');
      cb.focus();
      cb.click();
      eq(key(), k);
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

    record('app: deleting a task moves focus to the task list heading', function () {
      var n = doc.querySelectorAll('#task-list > li').length;
      doc.querySelector('#task-list .btn.danger').click();
      eq(doc.querySelectorAll('#task-list > li').length, n - 1);
      eq(active().id, 'tasks-title');
    });

    record('app: skip link is first, appears on focus and leads to <main>', function () {
      var skip = doc.querySelector('.skip-link');
      ok(skip.getBoundingClientRect().bottom <= 0, 'hidden before focus');
      // :focus only matches while the browser window has focus, which a test page may not have,
      // so check the rules: fixed position (visible even when scrolled) and moved into view on :focus.
      eq(win.getComputedStyle(skip).position, 'fixed');
      var shown = false;
      Array.prototype.forEach.call(doc.styleSheets, function (sheet) {
        Array.prototype.forEach.call(sheet.cssRules, function (r) {
          if (r.selectorText === '.skip-link:focus' && parseFloat(r.style.top) >= 0) shown = true;
        });
      });
      ok(shown, '.skip-link:focus moves it into view');
      eq(skip.getAttribute('href'), '#main');
      eq($('main').getAttribute('tabindex'), '-1');
    });

    record('app: focus ring rule exists and is at least 2px', function () {
      var found = false;
      Array.prototype.forEach.call(doc.styleSheets, function (sheet) {
        Array.prototype.forEach.call(sheet.cssRules, function (r) {
          // outline uses var(), so read the shorthand ("3px solid var(--focus)") instead of outline-width.
          if (r.selectorText === ':focus-visible' && parseFloat(r.style.outline || r.style.outlineWidth) >= 2) found = true;
        });
      });
      ok(found, ':focus-visible { outline >= 2px } missing');
    });

    record('app: small buttons are at least 24x24 px (WCAG 2.5.8)', function () {
      Array.prototype.forEach.call(doc.querySelectorAll('.btn.small'), function (b) {
        var r = b.getBoundingClientRect();
        ok(r.width >= 24 && r.height >= 24, A.accessibleName(b) + ' is ' + Math.round(r.width) + 'x' + Math.round(r.height));
      });
    });

    record('app: CSS colors match the tested palette (current color scheme)', function () {
      var dark = win.matchMedia('(prefers-color-scheme: dark)').matches;
      var p = PALETTE[dark ? 'dark' : 'light'];
      var cs = win.getComputedStyle(doc.documentElement);
      Object.keys(p).forEach(function (name) {
        eq(cs.getPropertyValue('--' + name).trim().toLowerCase(), p[name], '--' + name + ' (' + (dark ? 'dark' : 'light') + ')');
      });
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
  frame.onload = function () {
    var win;
    try { win = frame.contentWindow; void win.document.body; }
    catch (e) { win = null; }
    if (!win || !win.Studeniqu) {
      results.push({ name: 'app tests in iframe', ok: false, skipped: true, err: 'דולג: יש להריץ דרך שרת מקומי (file:// חוסם גישה ל-iframe)' });
    } else {
      try { appTests(win); }
      catch (e) { results.push({ name: 'app tests crashed', ok: false, err: e.message }); }
    }
    restore();
    frame.remove();
    report();
  };
  frame.src = '../index.html';
  document.body.appendChild(frame);
})();
