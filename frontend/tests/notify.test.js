/* Tests for js/notify.js. Registers into window.STUDENIQU_EXTRA_TESTS, which planner.test.js runs and reports. */
(function () {
  'use strict';
  var N = window.Studeniqu.notify;
  var list = window.STUDENIQU_EXTRA_TESTS = window.STUDENIQU_EXTRA_TESTS || [];
  function test(name, fn) { list.push({ name: name, fn: fn }); }
  function eq(a, b, msg) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa);
  }
  function ok(v, msg) { if (!v) throw new Error(msg || 'expected true'); }

  var T = '2027-01-10';
  function task(id, title, due, status) { return { id: id, title: title, course: 'סטטיסטיקה', due: due, status: status || 'todo' }; }

  test('notify: exams are recognized by title', function () {
    ok(N.isExam({ title: 'בוחן אמצע' }));
    ok(N.isExam({ title: 'מבחן מועד א' }));
    ok(N.isExam({ title: 'Final exam' }));
    ok(!N.isExam({ title: 'תרגיל 3' }));
    ['מבחן מסכם', 'המבחן בסטטיסטיקה', "מועד ב' אלגברה", 'Midterm', 'Finals'].forEach(function (t) { ok(N.isExam({ title: t }), t); });
    ['עבודה: מועד אחרון להגשה', 'תרגיל הכנה למבחן', 'חזרה לקראת מבחן', 'Final project', 'Study for exam', 'Example 3']
      .forEach(function (t) { ok(!N.isExam({ title: t }), t); });
  });

  test('notify: upcoming exams are the open ones from today on, closest first', function () {
    var T = '2027-01-10';
    function t(id, title, due, status, hours) { return { id: id, title: title, due: due, status: status || 'todo', estHours: hours || null, subtasks: [] }; }
    var list = N.upcomingExams([
      t('far', 'מבחן מסכם', '2027-02-10', 'todo', 8), t('past', 'בוחן', '2027-01-09'), t('done', 'בוחן', '2027-01-12', 'done'),
      t('nodate', 'מבחן', ''), t('task', 'תרגיל 3', '2027-01-11'), t('prep', 'תרגיל הכנה למבחן', '2027-01-11'),
      t('two', 'Midterm', '2027-01-12'), t('today', 'בוחן אמצע', T), t('one', 'בחינה בפיזיקה', '2027-01-11')
    ], T);
    eq(list.map(function (x) { return x.task.id; }), ['today', 'one', 'two', 'far']);
    eq(list.map(function (x) { return x.when; }), ['היום', 'מחר', 'בעוד יומיים', 'בעוד 31 ימים']);
    eq(list[3].hours, 8);
    eq(list[0].hours, 0, 'no estimate');
    eq(N.upcomingExams(null, T), []);
  });

  test('notify: an exam that is over is not something to complete', function () {
    var text = N.build([task('a', 'מבחן מסכם', '2027-01-03')], null, T)[0].text;
    ok(/היה לפני 7 ימים/.test(text) && !/עוד אפשר להשלים/.test(text), text);
  });

  test('notify: reminders for close exams and deadlines, today and overdue, most urgent first', function () {
    var list = N.build([
      task('a', 'תרגיל 3', '2027-01-13'),     // 3 days: deadline step 3
      task('b', 'בוחן אמצע', '2027-01-15'),   // 5 days: exam step 7
      task('c', 'דוח מעבדה', '2027-01-09'),   // overdue
      task('d', 'עבודה', '2027-01-10'),       // today
      task('e', 'עבודה רחוקה', '2027-02-01'), // too far
      task('f', 'תרגיל 2', '2027-01-11', 'done')
    ], null, T);
    eq(list.map(function (n) { return n.kind; }), ['overdue', 'today', 'deadline', 'exam']);
    eq(list[2].id, 'a:2027-01-13:deadline:3');
    eq(list[3].id, 'b:2027-01-15:exam:7');
    ok(/בעוד 5 ימים/.test(list[3].text) && /סטטיסטיקה/.test(list[3].text), list[3].text);
    ok(/אתמול/.test(list[0].text) && /עוד אפשר להשלים/.test(list[0].text), 'overdue is encouraging');
  });

  test('notify: the student chooses which reminders and how many days before', function () {
    var tasks = [task('a', 'תרגיל', '2027-01-13'), task('b', 'מבחן', '2027-01-12'), task('c', 'ישן', '2027-01-01')];
    eq(N.build(tasks, { deadlines: false, overdue: false }, T).map(function (n) { return n.taskId; }), ['b']);
    eq(N.build(tasks, { examDays: [1], deadlineDays: [7], overdue: false }, T).map(function (n) { return n.id; }),
      ['a:2027-01-13:deadline:7']);
    eq(N.normalizePrefs({ examDays: [7, 99, 1, 1], exams: 'yes' }).examDays, [1, 7]);
    eq(N.normalizePrefs({ exams: 'yes' }).exams, true, 'invalid value falls back to default');
  });

  test('notify: a read reminder stays read, the next step is new', function () {
    var three = N.build([task('a', 'תרגיל', '2027-01-13')], null, T);
    var read = N.markRead({}, [three[0].id], three);
    eq(N.unreadCount(three, read), 0);
    var tomorrow = N.build([task('a', 'תרגיל', '2027-01-13')], null, '2027-01-12');
    eq(tomorrow[0].id, 'a:2027-01-13:deadline:1');
    eq(N.unreadCount(tomorrow, read), 1, 'step "מחר" is a new reminder');
    eq(N.markRead(read, [], tomorrow), {}, 'ids no longer shown are dropped');
  });

  test('notify: the bell label says how many are unread', function () {
    eq(N.bellLabel(0), 'התראות, אין התראות חדשות');
    eq(N.bellLabel(1), 'התראות, התראה אחת שלא נקראה');
    eq(N.bellLabel(3), 'התראות, 3 התראות שלא נקראו');
  });
})();
