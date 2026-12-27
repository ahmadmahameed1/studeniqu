/* Tests for js/suggest.js. Registers into window.STUDENIQU_EXTRA_TESTS, which planner.test.js runs and reports. */
(function () {
  'use strict';
  var S = window.Studeniqu.suggest;
  var list = window.STUDENIQU_EXTRA_TESTS = window.STUDENIQU_EXTRA_TESTS || [];
  function test(name, fn) { list.push({ name: name, fn: fn }); }
  function eq(a, b, msg) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa);
  }
  function ok(v, msg) { if (!v) throw new Error(msg || 'expected true'); }
  var answer = { estHours: 4, subtasks: ['קריאה', 'פתרון'], reason: 'הערכה' };

  test('suggest: hours the student wrote are not replaced by default', function () {
    eq(S.toDraft({ estHours: null }, answer).useHours, true);
    var task = { estHours: 6, subtasks: [] };
    eq(S.apply(task, S.toDraft(task, answer)).estHours, 6);
  });

  test('suggest: only selected steps are added, after the existing ones, and the task is not changed', function () {
    var task = { estHours: null, subtasks: [{ title: 'א', done: true }] };
    var draft = S.toDraft(task, answer);
    draft.steps[1].selected = false;
    draft.hours = '5.5';
    eq(S.apply(task, draft), { estHours: 5.5, subtasks: [{ title: 'א', done: true }, { title: 'קריאה', done: false }] });
    eq(task, { estHours: null, subtasks: [{ title: 'א', done: true }] });
  });

  test('suggest: a draft that can\'t be used says why', function () {
    var task = { estHours: null, subtasks: [] };
    ['', '0', '-3', '500'].forEach(function (h) {
      var d = S.toDraft(task, answer); d.hours = h;
      ok(/שעות/.test(S.apply(task, d).error), h);
    });
    var none = S.toDraft(task, answer); none.useHours = false; none.steps.forEach(function (s) { s.selected = false; });
    ok(/לפחות/.test(S.apply(task, none).error));
    ok(/50/.test(S.apply({ subtasks: new Array(49) }, S.toDraft(task, answer)).error));
    ok(S.isEmpty(S.toDraft(task, { estHours: null, subtasks: [] })));
  });
})();
