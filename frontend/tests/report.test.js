/* Tests for js/report.js. Registers into window.STUDENIQU_EXTRA_TESTS, which planner.test.js runs. */
(function () {
  'use strict';
  var R = window.Studeniqu.report;
  var list = window.STUDENIQU_EXTRA_TESTS = window.STUDENIQU_EXTRA_TESTS || [];
  function test(name, fn) { list.push({ name: name, fn: fn }); }
  function eq(a, b, msg) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa);
  }
  function ids(l) { return l.map(function (t) { return t.id; }); }
  function t(id, due, status) { return { id: id, title: id, due: due, status: status || 'todo' }; }
  // 2027-01-06 is a Wednesday; its week is 3-9 January.
  var T = '2027-01-06';
  var state = {
    tasks: [t('sat', '2027-01-09'), t('sun', '2027-01-03'), t('before', '2027-01-02'), t('next', '2027-01-10'), t('later', '2027-01-17'),
      t('d2', '2027-01-20', 'done'), t('d1', '2027-01-04', 'done'), t('old', '2026-12-30', 'done'), t('undated', '2027-01-05', 'done'), t('nodue', '')],
    approvedPlan: { days: [{ date: '2027-01-02', sessions: [{ hours: 5 }] }, { date: T, sessions: [{ hours: 1.5 }, { hours: 2 }] }, { date: '2027-01-10', sessions: [{ hours: 2 }] }] }
  };
  var log = { d1: '2027-01-04', d2: '2027-01-05', old: '2026-12-29', sat: '2027-01-04' };

  test('report: this week, from Sunday to Saturday', function () {
    var r = R.build(state, log, T, 0);
    eq([r.start, r.end], ['2027-01-03', '2027-01-09']);
    eq(ids(r.finished), ['d1', 'd2'], 'by completion date; a reopened task and one without a date are not counted');
    eq(ids(r.open), ['sun', 'sat']);
    eq(r.planned, 3.5);
    eq(ids(r.next), ['next']);
  });

  test('report: last week, across the new year', function () {
    var r = R.build(state, log, T, 1);
    eq([r.start, r.end, r.planned], ['2026-12-27', '2027-01-02', 5]);
    eq([ids(r.finished), ids(r.open), r.next], [['old'], ['before'], []]);
  });

  test('report: an empty account, and the text for copying', function () {
    var r = R.build({ tasks: [], approvedPlan: null }, {}, T, 0);
    eq([r.finished, r.open, r.planned, r.next], [[], [], 0, []]);
    eq(R.toText('W', [{ title: 'A', lines: ['x', 'y'] }, { title: 'B', lines: ['z'] }]), 'W\n\nA\n- x\n- y\n\nB\n- z');
  });
})();
