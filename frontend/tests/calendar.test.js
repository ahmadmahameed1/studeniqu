/* Tests for js/calendar.js. Registers into window.STUDENIQU_EXTRA_TESTS, which planner.test.js runs and reports. */
(function () {
  'use strict';
  var C = window.Studeniqu.calendar;
  var list = window.STUDENIQU_EXTRA_TESTS = window.STUDENIQU_EXTRA_TESTS || [];
  function test(name, fn) { list.push({ name: name, fn: fn }); }
  function eq(a, b, msg) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa);
  }
  function days(month) {
    return C.monthGrid(month, [], null, '2027-01-01').map(function (w) { return w.map(function (d) { return d ? d.day : 0; }); });
  }
  var TASKS = [
    { id: 'a', title: 'תרגיל', due: '2027-01-05', status: 'done', subtasks: [] },
    { id: 'b', title: 'בוחן', due: '2027-01-05', status: 'todo', subtasks: [] },
    { id: 'c', title: 'אחר', due: '2027-02-05', status: 'todo', subtasks: [] },
    { id: 'd', title: 'בלי מועד', due: '', status: 'todo', subtasks: [] }
  ];
  var PLAN = { days: [{ date: '2027-01-04', sessions: [
    { taskId: 'b', title: 'בוחן', hours: 2 }, { taskId: 'b', title: 'בוחן', hours: 0.5 }, { taskId: 'c', title: 'אחר', hours: 1 }, { taskId: 'deleted', title: 'x', hours: 9 }
  ] }] };

  test('calendar: weeks start on Sunday and are always 7 days long', function () {
    var jan = days('2027-01'); // 1.1.2027 is a Friday
    eq(jan[0], [0, 0, 0, 0, 0, 1, 2]);
    eq(jan[jan.length - 1], [31, 0, 0, 0, 0, 0, 0]);
    eq(jan.length, 6);
    eq(days('2026-02'), [[1, 2, 3, 4, 5, 6, 7], [8, 9, 10, 11, 12, 13, 14], [15, 16, 17, 18, 19, 20, 21], [22, 23, 24, 25, 26, 27, 28]]);
  });

  test('calendar: every day appears once, also in a leap year and when the clock changes', function () {
    [['2028-02', 29], ['2027-03', 31], ['2027-10', 31], ['2027-04', 30]].forEach(function (m) {
      var flat = [].concat.apply([], days(m[0])).filter(Boolean);
      eq(flat.length, m[1], m[0]);
      flat.forEach(function (d, i) { eq(d, i + 1, m[0]); });
    });
  });

  test('calendar: moving between months crosses years', function () {
    eq(C.shiftMonth('2027-01', -1), '2026-12');
    eq(C.shiftMonth('2026-12', 1), '2027-01');
    eq(C.shiftMonth('2027-01', 14), '2028-03');
    eq(C.monthTitle('2027-01'), 'ינואר 2027');
  });

  test('calendar: a day shows its tasks (open first) and the study hours of the approved plan', function () {
    var due = C.dayInfo('2027-01-05', TASKS, PLAN, '2027-01-05');
    eq(due.tasks.map(function (t) { return t.id; }), ['b', 'a']);
    eq([due.isToday, due.hours, C.hasItems(due)], [true, 0, true]);
    var study = C.dayInfo('2027-01-04', TASKS, PLAN, '2027-01-05');
    eq([study.isToday, study.tasks.length, study.hours], [false, 0, 3.5]); // the deleted task is not counted
    eq(C.hasItems(C.dayInfo('2027-01-06', TASKS, PLAN, '2027-01-05')), false);
    eq(C.hasItems(C.dayInfo('2027-01-04', TASKS, null, '2027-01-05')), false);
  });

  test('calendar: the label of a day lists everything in it', function () {
    eq(C.dayLabel(C.dayInfo('2027-01-05', TASKS, PLAN, '2027-01-05'), 'יום שלישי 5.1'), 'יום שלישי 5.1 · היום · להגשה: בוחן, תרגיל');
    eq(C.dayLabel(C.dayInfo('2027-01-04', TASKS, PLAN, '2027-01-05'), 'יום שני 4.1'), 'יום שני 4.1 · למידה: 3.5 ש׳');
  });
})();
