/* Tests for js/achievements.js. Registers into window.STUDENIQU_EXTRA_TESTS, which planner.test.js runs and reports. */
(function () {
  'use strict';
  var A = window.Studeniqu.achievements;
  var list = window.STUDENIQU_EXTRA_TESTS = window.STUDENIQU_EXTRA_TESTS || [];
  function test(name, fn) { list.push({ name: name, fn: fn }); }
  function eq(a, b, msg) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa);
  }
  function ok(v, msg) { if (!v) throw new Error(msg || 'expected true'); }

  var T = '2027-01-13'; // a Wednesday; the week is Sunday 10.1 to Saturday 16.1
  function task(id, due, status, extra) { return Object.assign({ id: id, title: 'משימה ' + id, course: '', due: due, status: status || 'todo' }, extra || {}); }
  function earned(list) { return list.filter(function (b) { return b.earned; }).map(function (b) { return b.id; }); }

  test('achievements: the week runs Sunday to Saturday', function () {
    eq(A.weekOf(T), { start: '2027-01-10', end: '2027-01-16' });
    eq(A.weekOf('2027-01-10'), { start: '2027-01-10', end: '2027-01-16' });
    eq(A.weekOf('2027-01-16'), { start: '2027-01-10', end: '2027-01-16' });
  });

  test('achievements: weekly progress counts tasks due this week and tasks completed this week', function () {
    var tasks = [task('a', '2027-01-11', 'done'), task('b', '2027-01-15'), task('c', '2027-01-20', 'done'), task('d', '2027-01-05', 'done')];
    var log = { a: '2027-01-11', c: '2027-01-12', d: '2027-01-04' };
    var w = A.weekProgress(tasks, log, T);
    eq([w.due, w.done, w.percent, w.completed], [2, 1, 50, 2]);
    ok(/1 מתוך 2/.test(w.line), w.line);
    var none = A.weekProgress([task('x', '2027-02-01')], {}, T);
    eq(none.due, 0);
    ok(!/לא|נכשל|פספס/.test(none.line), 'no negative wording: ' + none.line);
  });

  test('achievements: badges come from the real data', function () {
    var state = {
      tasks: [
        task('a', '2027-01-11', 'done', { course: 'סטטיסטיקה' }),
        task('b', '2027-01-12', 'done', { course: 'סטטיסטיקה', subtasks: [{ title: '1', done: true }, { title: '2', done: true }, { title: '3', done: true }] }),
        task('c', '2027-01-20', 'done', { course: 'היסטוריה' }),
        task('d', '2027-01-25', 'todo', { course: 'היסטוריה' })
      ],
      approvedPlan: { days: [] }, planningSessions: []
    };
    var list = A.evaluate(state, { c: '2027-01-13' }, T, {});
    eq(earned(list), ['first', 'steps', 'planner', 'early', 'course', 'week']);
    eq(list.length, A.BADGES.length);
    ok(list.every(function (b) { return b.hint && b.name && b.icon; }), 'every badge says how to earn it');
  });

  test('achievements: a badge once earned is never taken away', function () {
    var list = A.evaluate({ tasks: [task('a', '2027-01-11', 'todo')] }, {}, T, { first: '2027-01-02' });
    eq(earned(list), ['first']);
    eq(A.newlyEarned(list, { first: '2027-01-02' }), []);
  });

  test('achievements: "all done" badges need a task finished now, not a deleted one', function () {
    var state = { tasks: [task('a', '2027-01-11', 'done', { course: 'X' }), task('b', '2027-01-12', 'done', { course: 'X' })] };
    eq(earned(A.evaluate(state, {}, T, {}, false)), ['first'], 'the last open task was deleted');
    eq(earned(A.evaluate(state, {}, T, {}, true)), ['first', 'course', 'week']);
    eq(earned(A.evaluate(state, {}, T, { course: T }, false)), ['first', 'course'], 'kept');
    eq([A.finishedNow({ a: T }, { a: T }), A.finishedNow({ a: T, b: T }, { a: T }), A.finishedNow({ a: T }, { a: T, b: T }), A.finishedNow(undefined, {})],
      [[], [], ['b'], []]);
  });

  test('achievements: completion dates are noted when a task turns done, not for old data', function () {
    var r1 = A.trackCompletions([task('a', '2027-01-20', 'todo'), task('old', '2027-01-01', 'done')], {}, {}, T);
    eq(r1.log, {}, 'first look: nothing dated');
    var r2 = A.trackCompletions([task('a', '2027-01-20', 'done'), task('old', '2027-01-01', 'done')], r1.seen, r1.log, T);
    eq(r2.log, { a: T });
    var r3 = A.trackCompletions([task('a', '2027-01-20', 'done')], r2.seen, r2.log, '2027-01-14');
    eq(r3.log, { a: T }, 'date kept');
    var r4 = A.trackCompletions([task('a', '2027-01-20', 'doing')], r3.seen, r3.log, '2027-01-14');
    eq(r4.log, {}, 'reopened task loses its date');
  });

  test('achievements: the celebration message names the new badges', function () {
    var list = A.evaluate({ tasks: [task('a', '2027-01-11', 'done')] }, {}, T, {});
    var fresh = A.newlyEarned(list, {});
    eq(fresh.map(function (b) { return b.id; }), ['first']);
    ok(/צעד ראשון/.test(A.celebrateText(fresh)) && /כל הכבוד/.test(A.celebrateText(fresh)));
    eq(A.celebrateText([]), '');
  });
})();
