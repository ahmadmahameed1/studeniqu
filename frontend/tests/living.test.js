/* Tests for js/living.js. Registers into window.STUDENIQU_EXTRA_TESTS, which planner.test.js runs and reports. */
(function () {
  'use strict';
  var L = window.Studeniqu.living;
  var list = window.STUDENIQU_EXTRA_TESTS = window.STUDENIQU_EXTRA_TESTS || [];
  function test(name, fn) { list.push({ name: name, fn: fn }); }
  function eq(a, b, msg) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa);
  }
  function ok(v, msg) { if (!v) throw new Error(msg || 'expected true'); }
  var T0 = '2027-01-05';
  function task(id, status, due, title) { return { id: id, status: status, due: due || '2027-02-01', title: title || 'תרגיל' }; }
  function line(tasks, hour, doneToday) { return L.dayLine({ tasks: tasks, today: T0, hour: hour === undefined ? 10 : hour, doneToday: doneToday || 0 }); }

  test('living: a finished task gives one leaf, and the plant never shrinks', function () {
    var g = L.grow(null, [task('a', 'done'), task('b', 'todo')]);
    eq([g.ids, g.added], [['a'], 1]);
    eq(L.grow(g.ids, [task('a', 'todo')]).ids, ['a'], 'reopened');
    eq(L.grow(g.ids, []).ids, ['a'], 'deleted');
    eq(L.grow(g.ids, [task('a', 'done')]).added, 0, 'the same task does not count twice');
    eq(L.grow([1, null, 'x', 'x'], [task('__proto__', 'done')]).ids, ['x', '__proto__'], 'damaged storage');
  });

  test('living: stages, the distance to the next one, and a drawing for each', function () {
    eq([0, 1, 3, 6, 10, 15, 500].map(L.stage), ['seed', 'sprout', 'young', 'bud', 'bloom', 'full', 'full']);
    ok(/עוד משימה אחת/.test(L.nextText(0)) && /עוד 4 משימות/.test(L.nextText(6)) && /^15 /.test(L.nextText(15)));
    for (var n = 0; n <= 40; n++) {
      var s = L.shape(n), before = L.shape(Math.max(0, n - 1));
      eq(s.leaves.length, Math.min(n, L.MAX_LEAVES));
      ok(s.height >= before.height && s.flowers.length >= before.flowers.length, 'never smaller at ' + n);
      ok(s.top >= 18, 'inside the picture at ' + n);
      ok(L.stageName(L.stage(n)) && L.praise(n), 'texts at ' + n);
    }
  });

  test('living: the greeting follows the hour and uses the first name', function () {
    eq([4, 5, 12, 17, 22].map(function (h) { return L.hello(h, ''); }), ['שלום!', 'בוקר טוב!', 'צהריים טובים!', 'ערב טוב!', 'שלום!']);
    eq(L.hello(9, ' נועה כהן '), 'בוקר טוב, נועה!');
  });

  test('living: the sky follows the hour, tips take turns, and a course keeps its color', function () {
    eq([4, 5, 11, 17, 22].map(L.timeOf), ['night', 'morning', 'day', 'evening', 'night']);
    for (var i = 0; i < 20; i++) ok(L.tip(i) && L.tip(i) !== L.tip(i + 1), 'tip ' + i);
    var tasks = ['a', 'b', ' a ', 'c', '', 'd', 'e'].map(function (c) { return { course: c }; });
    eq(['a', 'b', 'c', '', 'd', 'e', ' b', 'unknown'].map(function (c) { return L.tint(tasks, c); }), [0, 1, 2, 3, 4, 0, 1, 0]);
  });

  test('living: the line of the day says the most useful thing', function () {
    ok(/משימה ראשונה/.test(line([])));
    ok(/סיימת הכול/.test(line([task('a', 'done')], 10, 1)));
    ok(/^היום: "מבחן/.test(line([task('a', 'todo', T0, 'מבחן באלגברה')], 10, 2)), 'an exam today comes first');
    ok(/^2 משימות כבר הושלמו/.test(line([task('a', 'todo')], 10, 2)));
    ok(/^מחר: "מבחן/.test(line([task('a', 'todo', '2027-01-06', 'מבחן באלגברה')])));
    ok(/קטן עליך/.test(line([task('a', 'todo', T0)])));
    ok(/להיום 2 משימות/.test(line([task('a', 'todo', T0), task('b', 'todo', T0)])));
    ok(/^בעוד 3 ימים: "מבחן/.test(line([task('a', 'todo', '2027-01-08', 'מבחן באלגברה')])));
    ok(/כבר מאוחר/.test(line([task('a', 'todo')], 23)));
    ok(/עשר דקות/.test(line([task('a', 'todo', '2027-01-01')])), 'overdue work is an invitation, not a reproach');
    ok(/להקדים משהו קטן/.test(line([task('a', 'todo')])));
  });
})();
