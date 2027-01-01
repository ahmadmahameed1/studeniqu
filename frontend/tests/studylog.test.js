/* Tests for js/studylog.js. Registers into window.STUDENIQU_EXTRA_TESTS, which planner.test.js runs. */
(function () {
  'use strict';
  var L = window.Studeniqu.studylog;
  var list = window.STUDENIQU_EXTRA_TESTS = window.STUDENIQU_EXTRA_TESTS || [];
  function test(name, fn) { list.push({ name: name, fn: fn }); }
  function eq(a, b, msg) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa);
  }
  var T = '2027-01-10';
  function e(id, date, minutes, course) { return { id: id, date: date, minutes: minutes, title: 'תרגיל', course: course || '' }; }
  function ids(l) { return l.map(function (x) { return x.id; }); }

  test('study log: future dates, impossible dates and wrong durations are refused', function () {
    eq(L.problem(e('a', T, 45), T), '');
    eq(['2027-01-11', '2027-02-30', '', null].map(function (d) { return L.problem(e('a', d, 45), T); }), ['date', 'date', 'date', 'date']);
    eq([0, -5, 1.5, 721, NaN].map(function (m) { return L.problem(e('a', T, m), T); }), ['minutes', 'minutes', 'minutes', 'minutes', 'minutes']);
  });

  test('study log: days are newest first, with totals', function () {
    var days = L.byDay([e('a', '2027-01-08', 30), e('b', T, 45), e('c', '2027-01-08', 15)]);
    eq(days.map(function (d) { return [d.date, d.minutes, ids(d.entries)]; }), [[T, 45, ['b']], ['2027-01-08', 45, ['c', 'a']]]);
  });

  test('study log: a date range, and totals by course', function () {
    var all = [e('a', '2027-01-02', 99, 'X'), e('b', '2027-01-03', 20, 'Stats'), e('c', T, 30, 'stats '), e('d', T, 60), e('f', T, 10, 'X')];
    var week = L.between(all, '2027-01-03', T);
    eq(L.total(week), 120);
    eq(L.byCourse(week), [{ course: '', minutes: 60 }, { course: 'Stats', minutes: 50 }, { course: 'X', minutes: 10 }]);
  });

  test('study log: damaged data is dropped, and the oldest go when the list is full', function () {
    eq(L.clean('x', T), []);
    eq(ids(L.clean([null, e('ok', T, 5), { id: 3 }, e('future', '2028-01-01', 5)], T)), ['ok']);
    eq(ids(L.remove([e('a', T, 5), e('b', T, 5)], 'a')), ['b']);
    var full = [e('old', '2026-01-01', 5)];
    for (var i = 1; i < L.MAX_ENTRIES; i++) full.push(e('n' + i, T, 5));
    var next = L.add(full, e('new', T, 5));
    eq([next.length, ids(next).indexOf('old'), next[next.length - 1].id], [L.MAX_ENTRIES, -1, 'new']);
  });
})();
