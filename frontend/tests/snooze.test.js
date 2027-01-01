/* Tests for snoozed notifications (js/notify.js). Registers into window.STUDENIQU_EXTRA_TESTS, which planner.test.js runs. */
(function () {
  'use strict';
  var N = window.Studeniqu.notify;
  var list = window.STUDENIQU_EXTRA_TESTS = window.STUDENIQU_EXTRA_TESTS || [];
  function eq(a, b) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error('expected ' + sb + ' got ' + sa);
  }
  function task(id, due) { return { id: id, title: 'תרגיל ' + id, due: due, status: 'todo', subtasks: [] }; }
  var tasks = [task('a', '2027-01-08'), task('b', '2027-01-13')];
  function ids(map, day) { return N.awake(N.build(tasks, null, day), map, day).map(function (n) { return n.taskId; }); }

  list.push({ name: 'snooze: hidden today, and back tomorrow', fn: function () {
    eq(ids({}, '2027-01-10'), ['a', 'b']);
    var late = N.build(tasks, null, '2027-01-10')[0];
    var map = N.snooze({}, late.id, '2027-01-10');
    eq(ids(map, '2027-01-10'), ['b']);
    eq(ids(map, '2027-01-11'), ['a', 'b']);
  } });
  list.push({ name: 'snooze: the last day of a month, old entries and damaged data', fn: function () {
    eq(N.snooze({ old: '2027-01-31', keep: '2027-02-01', bad: 5 }, 'x', '2027-01-31'), { keep: '2027-02-01', x: '2027-02-01' });
    eq(N.cleanSnoozed(null), {});
    eq(N.cleanSnoozed('text'), {});
  } });
  list.push({ name: 'snooze: not offered on the due day itself', fn: function () {
    eq(N.build([task('a', '2027-01-10'), task('b', '2027-01-11')], null, '2027-01-10').map(N.canSnooze), [false, true]);
  } });
})();
