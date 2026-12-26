/* Tests for js/motivation.js. Registers into window.STUDENIQU_EXTRA_TESTS, which planner.test.js runs and reports. */
(function () {
  'use strict';
  var M = window.Studeniqu.motivation;
  var list = window.STUDENIQU_EXTRA_TESTS = window.STUDENIQU_EXTRA_TESTS || [];
  function test(name, fn) { list.push({ name: name, fn: fn }); }
  function eq(a, b, msg) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa);
  }
  function ok(v, msg) { if (!v) throw new Error(msg || 'expected true'); }

  test('motivation: one quote per day, changing the next day', function () {
    eq(M.quoteFor('2026-12-27'), M.quoteFor('2026-12-27'));
    ok(M.quoteFor('2026-12-27') !== M.quoteFor('2026-12-28'), 'next day differs');
    var seen = {};
    for (var i = 0; i < M.QUOTES.length; i++) {
      var d = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
      seen[M.quoteFor(d)] = true;
    }
    eq(Object.keys(seen).length, M.QUOTES.length, 'every quote appears once per cycle');
    ok(M.QUOTES.indexOf('כל צעד קטן מקרב אותך למטרה.') !== -1);
    ok(typeof M.quoteFor('not-a-date') === 'string', 'bad input still returns a quote');
  });

  test('motivation: progress counts completed tasks', function () {
    eq(M.progress([]).percent, 0);
    ok(/משימה ראשונה/.test(M.progress([]).line));
    var p = M.progress([{ status: 'done' }, { status: 'todo' }, { status: 'doing' }, { status: 'done' }]);
    eq([p.done, p.total, p.percent], [2, 4, 50]);
    ok(/חצי הדרך/.test(p.line));
    eq(M.progress([{ status: 'done' }]).percent, 100);
    ok(/כל הכבוד/.test(M.progress([{ status: 'done' }]).line));
  });
})();
