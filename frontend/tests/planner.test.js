(function () {
  'use strict';
  var P = window.Studeniqu.planner;
  var C = window.Studeniqu.chat;
  var results = [];

  function test(name, fn) {
    try { fn(); results.push({ name: name, ok: true }); }
    catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(a, b, msg) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa);
  }
  function ok(v, msg) { if (!v) throw new Error(msg || 'expected true'); }

  // 2026-11-22 is a Sunday (weekday 0)
  var TODAY = '2026-11-22';
  var AVAIL = { 0: 3, 1: 3, 2: 3, 3: 3, 4: 3, 5: 2, 6: 0 };
  function task(id, due, est, extra) {
    return Object.assign({ id: id, title: id, course: '', due: due, estHours: est, status: 'todo', subtasks: [] }, extra || {});
  }
  function hoursFor(plan, id) {
    return plan.days.reduce(function (s, d) {
      return s + d.sessions.filter(function (x) { return x.taskId === id; }).reduce(function (a, x) { return a + x.hours; }, 0);
    }, 0);
  }

  test('date helpers', function () {
    eq(P.weekday(TODAY), 0);
    eq(P.addDays(TODAY, 7), '2026-11-29');
    eq(P.addDays('2026-12-31', 1), '2027-01-01');
  });

  test('remaining hours shrink with completed subtasks', function () {
    eq(P.remainingHours(task('a', TODAY, 4, { subtasks: [{ done: true }, { done: false }] })), 2);
    eq(P.remainingHours(task('a', TODAY, 4, { status: 'done' })), 0);
    eq(P.remainingHours(task('a', TODAY, null)), 0);
  });

  test('days until due and countdown label', function () {
    eq(P.daysUntil('2026-11-25', TODAY), 3);
    eq(P.daysUntil('2026-11-20', TODAY), -2);
    eq(P.daysUntil('2027-01-01', '2026-12-31'), 1, 'across year end');
    eq(P.daysUntil('2027-03-29', '2027-03-26'), 3, 'across a DST change');
    eq(P.dueLabel(task('a', TODAY, 1), TODAY), 'היום');
    eq(P.dueLabel(task('a', '2026-11-23', 1), TODAY), 'מחר');
    eq(P.dueLabel(task('a', '2026-11-27', 1), TODAY), 'בעוד 5 ימים');
    eq(P.dueLabel(task('a', '2026-11-21', 1), TODAY), 'באיחור של יום');
    eq(P.dueLabel(task('a', '2026-11-19', 1), TODAY), 'באיחור של 3 ימים');
    eq(P.dueLabel(task('a', '2026-11-19', 1, { status: 'done' }), TODAY), '', 'done tasks have no countdown');
  });

  test('weekly plan covers 7 days and respects capacity', function () {
    var plan = P.buildPlan([task('a', '2026-11-28', 30)], AVAIL, { mode: 'week' }, TODAY);
    eq(plan.days.length, 7);
    plan.days.forEach(function (d) { ok(d.capacity - d.free <= d.capacity + 1e-9, 'over capacity on ' + d.date); });
    eq(plan.days[6].sessions.length, 0, 'Saturday has 0 availability');
  });

  test('daily plan covers only today', function () {
    var plan = P.buildPlan([task('a', '2026-11-25', 5)], AVAIL, { mode: 'day' }, TODAY);
    eq(plan.days.length, 1);
    eq(hoursFor(plan, 'a'), 3);
  });

  test('earliest deadline is planned first', function () {
    var plan = P.buildPlan([task('late', '2026-11-27', 3), task('soon', '2026-11-23', 3)], AVAIL, { mode: 'week' }, TODAY);
    eq(plan.days[0].sessions[0].taskId, 'soon');
  });

  test('no sessions after the due date', function () {
    var plan = P.buildPlan([task('a', '2026-11-23', 10)], AVAIL, { mode: 'week' }, TODAY);
    plan.days.forEach(function (d) {
      if (d.date > '2026-11-23') eq(d.sessions.length, 0, 'session after due on ' + d.date);
    });
    eq(hoursFor(plan, 'a'), 6);
    eq(plan.shortfall, [{ taskId: 'a', title: 'a', due: '2026-11-23', hours: 4 }]);
  });

  test('sessions are at most 2 hours', function () {
    var plan = P.buildPlan([task('a', '2026-11-28', 10)], AVAIL, { mode: 'week' }, TODAY);
    plan.days.forEach(function (d) { d.sessions.forEach(function (s) { ok(s.hours <= 2); }); });
  });

  test('overdue tasks come first and still get planned', function () {
    var plan = P.buildPlan([task('next', '2026-11-24', 2), task('old', '2026-11-20', 2)], AVAIL, { mode: 'week' }, TODAY);
    eq(plan.days[0].sessions[0].taskId, 'old');
    eq(hoursFor(plan, 'old'), 2);
  });

  test('tasks without estimate are reported, not planned', function () {
    var plan = P.buildPlan([task('x', '2026-11-24', null)], AVAIL, { mode: 'week' }, TODAY);
    eq(plan.missingEstimate, [{ taskId: 'x', title: 'x' }]);
    eq(plan.totalPlanned, 0);
  });

  test('options: excluded day, max per day, extra hours', function () {
    var base = { mode: 'week', excludedDays: [0], maxPerDay: 1, extraHours: { 6: 2 } };
    var plan = P.buildPlan([task('a', '2026-11-28', 20)], AVAIL, base, TODAY);
    eq(plan.days[0].capacity, 0, 'Sunday excluded');
    eq(plan.days[1].capacity, 1, 'max 1 per day');
    eq(plan.days[6].capacity, 2, 'Saturday 0 + 2 extra');
  });

  test('missed sessions are detected for re-planning', function () {
    var tasks = [task('a', '2026-11-25', 2), task('b', '2026-11-25', 2, { status: 'done' })];
    var plan = P.buildPlan(tasks.concat([task('b2', '2026-11-25', 0)]), AVAIL, { mode: 'week' }, TODAY);
    plan.days[0].sessions.push({ taskId: 'b', title: 'b', hours: 1 });
    var missed = P.missedSessions(plan, tasks, '2026-11-23');
    eq(missed.map(function (m) { return m.taskId; }), ['a']);
    eq(P.missedSessions(plan, tasks, TODAY), []);
  });

  test('planner: a limit on one day only affects that day', function () {
    var tasks = [{ id: 'a', title: 'א', due: '2026-12-31', estHours: 10, status: 'todo', subtasks: [] }];
    var av = { 0: 3, 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3 };
    var plan = P.buildPlan(tasks, av, { dayLimits: { 2: 1 }, extraHours: { 2: 2 } }, '2026-12-27');
    eq(plan.days.slice(0, 4).map(function (d) { return d.capacity; }), [3, 3, 1, 3]);
    eq(P.buildPlan(tasks, av, { dayLimits: { 0: 0 } }, '2026-12-27').days[0].capacity, 0);
  });

  test('planner: priority tasks come first, but never after their due date', function () {
    var tasks = [
      { id: 'a', title: 'א', due: '2026-12-28', estHours: 2, status: 'todo', subtasks: [] },
      { id: 'b', title: 'ב', due: '2026-12-29', estHours: 2, status: 'todo', subtasks: [] }
    ];
    var av = { 0: 2, 1: 2, 2: 2, 3: 0, 4: 0, 5: 0, 6: 0 };
    var order = function (o) {
      return P.buildPlan(tasks, av, o, '2026-12-27').days.slice(0, 2).map(function (d) { return d.sessions[0].taskId; });
    };
    eq(order({}), ['a', 'b']);
    eq(order({ priorityTasks: ['b'] }), ['b', 'a']);
  });

  test('planner: skipped tasks are left out and listed', function () {
    var tasks = [{ id: 'a', title: 'א', due: '2026-12-28', estHours: 2, status: 'todo', subtasks: [] }];
    var plan = P.buildPlan(tasks, { 0: 3 }, { skippedTasks: ['a'] }, '2026-12-27');
    eq(plan.totalPlanned, 0); eq(plan.skipped, [{ taskId: 'a', title: 'א' }]); eq(plan.shortfall, []);
  });

  test('chat: exclude a day', function () {
    var r = C.applyCommand('בלי יום שישי', P.defaultOptions());
    ok(r.ok); eq(r.options.excludedDays, [5]);
    eq(C.applyCommand('ללא שני', P.defaultOptions()).options.excludedDays, [1]);
    eq(C.applyCommand('בלי יום ו׳', P.defaultOptions()).options.excludedDays, [5]);
  });

  test('chat: several days in one request', function () {
    var r = C.applyCommand('בלי שישי ושבת', P.defaultOptions());
    ok(r.ok); eq(r.options.excludedDays, [5, 6]);
    eq(r.reply, 'הוצאתי את הימים שישי ושבת מהתוכנית.');
    eq(C.applyCommand('בלי סוף שבוע', P.defaultOptions()).options.excludedDays, [5, 6]);
    eq(C.applyCommand('ללא סופ״ש', P.defaultOptions()).options.excludedDays, [5, 6]);
    eq(C.applyCommand('בלי ראשון, שני ורביעי', P.defaultOptions()).options.excludedDays, [0, 1, 3]);
    eq(C.applyCommand('בלי יום שישי', P.defaultOptions()).reply, 'הוצאתי את יום שישי מהתוכנית.', 'single-day reply unchanged');
    var add = C.applyCommand('הוסף 2 שעות בשני ורביעי', Object.assign(P.defaultOptions(), { excludedDays: [3] }));
    ok(add.ok); eq(add.options.extraHours, { 1: 2, 3: 2 }); eq(add.options.excludedDays, []);
    eq(add.reply, 'הוספתי 2 שעות בכל אחד מהימים שני ורביעי לתוכנית הזאת. הזמינות הקבועה שלך לא השתנתה.');
    eq(C.applyCommand('הוסף 2 שעות ביום חמישי', P.defaultOptions()).reply,
      'הוספתי 2 שעות ביום חמישי לתוכנית הזאת. הזמינות הקבועה שלך לא השתנתה.', 'single-day add reply unchanged');
    eq(C.applyCommand('מקסימום 3 שעות ביום', P.defaultOptions()).options.maxPerDay, 3, 'max per day still works');
    eq(C.applyCommand('תוכנית שבועית', P.defaultOptions()).options.excludedDays, [], 'שבועית is not סוף שבוע');
  });

  test('chat: max hours per day', function () {
    var r = C.applyCommand('מקסימום 3 שעות ביום', P.defaultOptions());
    ok(r.ok); eq(r.options.maxPerDay, 3);
  });

  test('chat: add hours to a day removes exclusion', function () {
    var start = Object.assign(P.defaultOptions(), { excludedDays: [4] });
    var r = C.applyCommand('הוסף 2 שעות ביום חמישי', start);
    ok(r.ok); eq(r.options.extraHours, { 4: 2 }); eq(r.options.excludedDays, []);
    eq(start.excludedDays, [4], 'input not mutated');
  });

  test('chat: mode and reset', function () {
    eq(C.applyCommand('תוכנית יומית', P.defaultOptions()).options.mode, 'day');
    var r = C.applyCommand('התחל מחדש', { mode: 'day', excludedDays: [1], maxPerDay: 2, extraHours: { 3: 1 } });
    eq(r.options, Object.assign(P.defaultOptions(), { mode: 'day' }));
  });

  test('chat: unknown text is not applied', function () {
    var r = C.applyCommand('מה שלומך', P.defaultOptions());
    ok(!r.ok);
    var r2 = C.applyCommand('בלי', P.defaultOptions());
    ok(!r2.ok);
  });

  var D = window.Studeniqu.data;
  var SAMPLE = window.Studeniqu.sampleData;

  test('sample data loads with dates relative to today', function () {
    var s = D.fromSample(SAMPLE, TODAY);
    eq(s.tasks.length, SAMPLE.tasks.length);
    eq(s.tasks[0].due, '2026-11-24');
    eq(s.tasks[0].course, 'מבני נתונים');
    eq(s.approvedPlan, null);
    ok(s.tasks.some(function (t) { return P.isOverdue(t, TODAY); }), 'sample has an overdue task');
  });

  test('sample data is valid for import', function () {
    var s = D.fromSample(SAMPLE, TODAY);
    var back = D.parseImport(D.toExport(s));
    eq(back.tasks, s.tasks);
    eq(back.availability, { 0: 3, 1: 2, 2: 3, 3: 2, 4: 3, 5: 4, 6: 0 });
  });

  test('sample data produces a plan with a shortfall', function () {
    var s = D.fromSample(SAMPLE, TODAY);
    var plan = P.buildPlan(s.tasks, s.availability, { mode: 'week' }, TODAY);
    ok(plan.totalPlanned > 0);
    eq(plan.missingEstimate.map(function (m) { return m.taskId; }), ['sample-5']);
  });

  test('import rejects foreign or broken files', function () {
    function throws(obj) { try { D.parseImport(obj); } catch (e) { return true; } return false; }
    ok(throws(null));
    ok(throws({ app: 'other', version: 1, tasks: [] }));
    ok(throws({ app: 'studeniqu', version: 2, tasks: [] }));
    ok(throws({ app: 'studeniqu', version: 1, tasks: [{ title: '', due: '2026-11-22' }] }));
    ok(throws({ app: 'studeniqu', version: 1, tasks: [{ title: 'x', due: '22/11/2026' }] }));
    ok(throws({ app: 'studeniqu', version: 1, tasks: [{ title: 'x', due: '2026-11-22', estHours: -3 }] }));
  });

  test('import cleans values', function () {
    var r = D.parseImport({ app: 'studeniqu', version: 1, availability: { 0: 30, 1: 2 },
      tasks: [{ id: 'a', title: '  x  ', due: '2026-11-22', status: 'weird', subtasks: [{ title: 's', done: 'yes' }, null] },
              { id: 'a', title: 'y', due: '2026-11-23', estHours: '3' }] });
    eq(r.tasks[0].title, 'x');
    eq(r.tasks[0].status, 'todo');
    eq(r.tasks[0].subtasks, [{ title: 's', done: false }]);
    eq(r.tasks[1].id, 'a-2', 'duplicate id renamed');
    eq(r.tasks[1].estHours, 3);
    eq(r.availability[0], 0, 'out-of-range hours reset');
    eq(r.availability[1], 2);
  });

  var CH = window.Studeniqu.charts;

  test('charts: data from sample with an approved plan', function () {
    var s = D.fromSample(SAMPLE, TODAY);
    s.approvedPlan = P.buildPlan(s.tasks, s.availability, { mode: 'week' }, TODAY);
    var c = CH.chartData(s, TODAY);
    eq(c.hoursByDay.length, 7);
    eq(c.hoursByDay[0].label, 'ראשון');
    eq(Math.round(c.hoursByDay.reduce(function (a, d) { return a + d.planned; }, 0) * 100) / 100, s.approvedPlan.totalPlanned);
    c.hoursByDay.forEach(function (d) { ok(d.planned <= d.capacity, 'planned over capacity'); });
    eq(c.tasksByStatus.map(function (x) { return x.value; }), [4, 1, 1]);
    eq(c.overdue, 1);
  });

  test('charts: remaining hours by course, sorted, done and unestimated excluded', function () {
    var s = { tasks: [
      task('a', '2026-11-25', 4, { course: 'א' }),
      task('b', '2026-11-25', 6, { course: 'ב', subtasks: [{ done: true }, { done: false }] }),
      task('c', '2026-11-25', 5, { course: 'א' }),
      task('d', '2026-11-25', 9, { course: 'ג', status: 'done' }),
      task('e', '2026-11-25', null, { course: 'ד' }),
      task('f', '2026-11-25', 1)
    ], approvedPlan: null };
    var c = CH.chartData(s, TODAY);
    eq(c.remainingByCourse, [{ label: 'א', value: 9 }, { label: 'ב', value: 3 }, { label: 'ללא קורס', value: 1 }]);
    eq(c.hoursByDay, []);
  });

  var S = window.Studeniqu.search;
  var SEARCH_TASKS = [
    task('Exercise 3', TODAY, 2, { title: 'תרגיל 3', course: 'מבני נתונים' }),
    task('essay', TODAY, 3, { title: 'Final Essay', course: 'English B' }),
    task('lab', TODAY, 1, { title: 'דו"ח מעבדה', course: '' })
  ];
  function titles(list) { return list.map(function (t) { return t.title; }); }

  test('search: empty query returns all tasks', function () {
    eq(titles(S.filterTasks(SEARCH_TASKS, '')), ['תרגיל 3', 'Final Essay', 'דו"ח מעבדה']);
    eq(titles(S.filterTasks(SEARCH_TASKS, '   ')), ['תרגיל 3', 'Final Essay', 'דו"ח מעבדה']);
  });

  test('search: matches part of the task title', function () {
    eq(titles(S.filterTasks(SEARCH_TASKS, 'תרגיל')), ['תרגיל 3']);
    eq(titles(S.filterTasks(SEARCH_TASKS, 'מעבדה')), ['דו"ח מעבדה']);
  });

  test('search: matches part of the course name', function () {
    eq(titles(S.filterTasks(SEARCH_TASKS, 'נתונים')), ['תרגיל 3']);
  });

  test('search: ignores letter case and surrounding spaces', function () {
    eq(titles(S.filterTasks(SEARCH_TASKS, '  english ')), ['Final Essay']);
    eq(titles(S.filterTasks(SEARCH_TASKS, 'ESSAY')), ['Final Essay']);
  });

  test('search: no match returns an empty list and keeps the input unchanged', function () {
    eq(S.filterTasks(SEARCH_TASKS, 'פיזיקה'), []);
    eq(SEARCH_TASKS.length, 3);
  });

  test('search: matches a subtask, and tasks without subtasks still work', function () {
    var list = [
      task('a', TODAY, 2, { title: 'פרויקט', subtasks: [{ title: 'לכתוב Intro', done: true }, { title: 'מצגת', done: false }] }),
      { id: 'b', title: 'קריאה', course: '' }
    ];
    eq(titles(S.filterTasks(list, 'מצג')), ['פרויקט']);
    eq(titles(S.filterTasks(list, 'intro')), ['פרויקט']);
    eq(titles(S.filterTasks(list, 'קריאה')), ['קריאה']);
  });

  test('search: matchParts marks every match and keeps the original text', function () {
    eq(S.matchParts('Essay on essays', ' ESSAY '), [{ text: 'Essay', hit: true }, { text: ' on ', hit: false }, { text: 'essay', hit: true }, { text: 's', hit: false }]);
    eq(S.matchParts('תרגיל 3', 'גיל'), [{ text: 'תר', hit: false }, { text: 'גיל', hit: true }, { text: ' 3', hit: false }]);
    eq(S.matchParts('תרגיל 3', ''), [{ text: 'תרגיל 3', hit: false }]);
    eq(S.matchParts('a.b', '.'), [{ text: 'a', hit: false }, { text: '.', hit: true }, { text: 'b', hit: false }]);
    eq(S.matchParts('', 'x'), []);
  });

  var COURSE_TASKS = [
    task('a', TODAY, 1, { title: 'א', course: 'סטטיסטיקה' }),
    task('b', TODAY, 1, { title: 'ב', course: 'English B' }),
    task('c', TODAY, 1, { title: 'ג', course: ' english b ' }),
    task('d', TODAY, 1, { title: 'ד', course: '' }),
    task('e', TODAY, 1, { title: 'ה', course: 'none' })
  ];

  test('course filter: one option per course, with counts that follow the search', function () {
    var all = S.courseOptions(COURSE_TASKS, COURSE_TASKS);
    eq(all[0], { value: 'all', label: 'כל הקורסים', count: 5 });
    eq(all[all.length - 1], { value: 'none', label: 'ללא קורס', count: 1 });
    eq(all.filter(function (o) { return o.label === 'English B'; }), [{ value: 'c:english b', label: 'English B', count: 2 }]);
    eq(all.length, 5);
    var searched = S.courseOptions(COURSE_TASKS, COURSE_TASKS.slice(0, 1));
    eq(searched.length, 5);
    eq(searched.map(function (o) { return o.count; }).reduce(function (a, b) { return a + b; }, 0), 2); // "all" and one course
  });

  test('course filter: shows only the chosen course, or tasks without one', function () {
    eq(titles(S.filterByCourse(COURSE_TASKS, 'all')), ['א', 'ב', 'ג', 'ד', 'ה']);
    eq(titles(S.filterByCourse(COURSE_TASKS, 'c:english b')), ['ב', 'ג']);
    eq(titles(S.filterByCourse(COURSE_TASKS, 'none')), ['ד']);
    eq(titles(S.filterByCourse(COURSE_TASKS, 'c:none')), ['ה']); // a course that is really named "none"
  });

  test('course filter: no "without a course" option when every task has one', function () {
    eq(S.courseOptions(COURSE_TASKS.slice(0, 1), []).map(function (o) { return o.value; }), ['all', 'c:סטטיסטיקה']);
  });

  var STATUS_TASKS = [
    task('a', '2026-11-20', 1, { title: 'באיחור', status: 'todo' }),
    task('b', '2026-11-25', 1, { title: 'לביצוע', status: 'todo' }),
    task('c', '2026-11-21', 1, { title: 'בתהליך באיחור', status: 'doing' }),
    task('d', '2026-11-19', 1, { title: 'הושלם', status: 'done' })
  ];

  test('status filter: "all" (and an unknown value) returns every task', function () {
    eq(S.filterByStatus(STATUS_TASKS, 'all', TODAY).length, 4);
    eq(S.filterByStatus(STATUS_TASKS, 'xyz', TODAY).length, 4);
  });

  test('status filter: todo / doing / done match the task status', function () {
    eq(titles(S.filterByStatus(STATUS_TASKS, 'todo', TODAY)), ['באיחור', 'לביצוע']);
    eq(titles(S.filterByStatus(STATUS_TASKS, 'doing', TODAY)), ['בתהליך באיחור']);
    eq(titles(S.filterByStatus(STATUS_TASKS, 'done', TODAY)), ['הושלם']);
  });

  test('status filter: overdue = open task past its due date (done tasks are never overdue)', function () {
    eq(titles(S.filterByStatus(STATUS_TASKS, 'overdue', TODAY)), ['באיחור', 'בתהליך באיחור']);
  });

  test('status filter: counts per filter, combined with search', function () {
    eq(S.statusCounts(STATUS_TASKS, TODAY), { all: 4, todo: 2, doing: 1, done: 1, overdue: 2 });
    eq(S.statusCounts(S.filterTasks(STATUS_TASKS, 'באיחור'), TODAY), { all: 2, todo: 1, doing: 1, done: 0, overdue: 2 });
    eq(S.statusCounts([], TODAY), { all: 0, todo: 0, doing: 0, done: 0, overdue: 0 });
  });

  test('status filter: result text in Hebrew', function () {
    eq(S.resultText(0, 0), '');
    eq(S.resultText(1, 1), 'מוצגת משימה אחת');
    eq(S.resultText(5, 5), 'מוצגות כל 5 המשימות');
    eq(S.resultText(2, 5), 'מוצגות 2 מתוך 5 משימות');
    eq(S.resultText(0, 5), 'מוצגות 0 מתוך 5 משימות');
  });

  var SORT_TASKS = [
    task('b', '2026-11-25', 1, { title: 'בוחן', course: 'פיזיקה' }),
    task('a', '2026-11-20', 2, { title: 'אנליזה', course: 'מתמטיקה', status: 'doing' }), // overdue
    task('d', '2026-11-19', 9, { title: 'דוח', course: 'אנגלית', status: 'done' }),
    task('c', '', 5, { title: 'גיליון', course: '' }),
    task('e', '2026-11-23', 3, { title: 'הגשה', course: 'מתמטיקה' })
  ];
  function ids(list) { return list.map(function (t) { return t.id; }); }

  test('sort: "smart" keeps the original order (overdue first, then due date, done last)', function () {
    eq(ids(S.sortTasks(SORT_TASKS, 'smart', TODAY)), ['a', 'e', 'b', 'c', 'd']);
    eq(ids(S.sortTasks(SORT_TASKS, 'unknown', TODAY)), ['a', 'e', 'b', 'c', 'd']);
  });

  test('sort: by due date, tasks without a date after the dated ones', function () {
    eq(ids(S.sortTasks(SORT_TASKS, 'due', TODAY)), ['a', 'e', 'b', 'c', 'd']);
  });

  test('sort: by course (Hebrew order, no course last) and by title', function () {
    eq(ids(S.sortTasks(SORT_TASKS, 'course', TODAY)), ['a', 'e', 'b', 'c', 'd']);
    eq(ids(S.sortTasks(SORT_TASKS, 'title', TODAY)), ['a', 'b', 'c', 'e', 'd']);
  });

  test('sort: by hours left, most first; uses the given hours function', function () {
    eq(ids(S.sortTasks(SORT_TASKS, 'hours', TODAY)), ['c', 'e', 'a', 'b', 'd']);
    var half = task('f', '2026-11-24', 8, { subtasks: [{ title: 'x', done: true }, { title: 'y', done: false }] });
    eq(ids(S.sortTasks(SORT_TASKS.concat([half]), 'hours', TODAY, P.remainingHours)), ['c', 'f', 'e', 'a', 'b', 'd']);
  });

  var Pr = window.Studeniqu.priority;

  test('priority: normal is the default and is not stored on the task', function () {
    var t = { id: 'a' };
    eq(Pr.of(t), 'normal');
    eq(Pr.set(t, 'high'), { id: 'a', priority: 'high' });
    eq(Pr.set(t, 'normal'), { id: 'a' });
    eq(Pr.set(t, 'urgent!'), { id: 'a' });
  });

  test('priority: levels are kept per task and put back after loading', function () {
    var map = Pr.toMap([{ id: 'a', priority: 'high' }, { id: 'b' }, { id: 'c', priority: 'low' }]);
    eq(map, { a: 'high', c: 'low' });
    var loaded = [{ id: 'a' }, { id: 'b' }, { id: 'c', priority: 'high' }, { id: 'toString' }];
    Pr.applyMap(loaded, map);
    eq(loaded, [{ id: 'a', priority: 'high' }, { id: 'b' }, { id: 'c', priority: 'high' }, { id: 'toString' }]);
    Pr.applyMap(loaded, null);
    Pr.applyMap(loaded, { b: 'nonsense' });
    eq(loaded[1], { id: 'b' });
  });

  test('priority: kept in backup and restore, and an unknown value becomes normal', function () {
    var file = { app: 'studeniqu', version: 1, availability: {}, tasks: [
      { id: 'a', title: 'x', due: TODAY, priority: 'low' }, { id: 'b', title: 'y', due: TODAY, priority: 5 }, { id: 'c', title: 'z', due: TODAY }
    ] };
    var back = D.parseImport(D.toExport(D.parseImport(file)));
    eq(back.tasks.map(function (t) { return t.priority; }), ['low', undefined, undefined]);
  });

  test('sort: by priority, then due date; done tasks last in both orders', function () {
    var list = [
      task('n1', '2026-11-25', 1, {}), task('l', '2026-11-20', 1, { priority: 'low' }), task('h', '2026-11-28', 1, { priority: 'high' }),
      task('n2', '2026-11-24', 1, {}), task('x', '2026-11-20', 1, { priority: 'high', status: 'done' })
    ];
    eq(ids(S.sortTasks(list, 'priority', TODAY)), ['h', 'n2', 'n1', 'l', 'x']);
    eq(ids(S.sortTasks(list, 'priority', TODAY, null, true)), ['l', 'n2', 'n1', 'h', 'x']);
  });

  test('sort: reversed flips the order, but done tasks and missing values stay last', function () {
    eq(ids(S.sortTasks(SORT_TASKS, 'due', TODAY, null, true)), ['b', 'e', 'a', 'c', 'd']);
    eq(ids(S.sortTasks(SORT_TASKS, 'course', TODAY, null, true)), ['b', 'a', 'e', 'c', 'd']);
    eq(ids(S.sortTasks(SORT_TASKS, 'title', TODAY, null, true)), ['e', 'c', 'b', 'a', 'd']);
    eq(ids(S.sortTasks(SORT_TASKS, 'hours', TODAY, null, true)), ['b', 'a', 'e', 'c', 'd']);
    eq(ids(S.sortTasks(SORT_TASKS, 'smart', TODAY, null, true)), ['a', 'e', 'b', 'c', 'd']);
  });

  test('sort: every sort except "smart" has a text for both orders', function () {
    S.SORT_OPTIONS.forEach(function (o) {
      var normal = S.sortOrderText(o.value, false), reversed = S.sortOrderText(o.value, true);
      if (o.value === 'smart') eq([normal, reversed], ['', '']);
      else eq([!!normal, !!reversed, normal !== reversed], [true, true, true]);
    });
    eq(S.sortOrderText('due', true), 'מהמאוחר למוקדם');
  });

  test('sort: returns a copy and leaves the input unchanged', function () {
    var before = ids(SORT_TASKS);
    S.sortTasks(SORT_TASKS, 'title', TODAY);
    eq(ids(SORT_TASKS), before);
  });

  var M = window.Studeniqu.metrics;

  test('metrics: duration in whole seconds, never negative', function () {
    eq(M.durationSeconds(1000, 86400), 85);
    eq(M.durationSeconds(1000, 1400), 0);
    eq(M.durationSeconds(5000, 1000), 0);
  });

  test('metrics: duration format', function () {
    eq(M.formatDuration(0), '0 שנ׳');
    eq(M.formatDuration(40), '40 שנ׳');
    eq(M.formatDuration(60), '1 דק׳');
    eq(M.formatDuration(85), '1 דק׳ 25 שנ׳');
    eq(M.formatDuration(3720), '1 שע׳ 2 דק׳');
    eq(M.formatDuration(3600), '1 שע׳');
  });

  test('metrics: stats and summary line', function () {
    eq(M.planningStats([]), null);
    eq(M.summaryText(undefined), '');
    var one = [{ seconds: 85, changes: 2 }];
    eq(M.summaryText(one), 'זמן התכנון: 1 דק׳ 25 שנ׳ (2 שינויים בצ׳אט)');
    var three = [{ seconds: 60, changes: 0 }, { seconds: 90, changes: 1 }, { seconds: 30, changes: 0 }];
    var st = M.planningStats(three);
    eq(st.count, 3);
    eq(st.average, 60);
    eq(st.last.seconds, 30);
    eq(M.summaryText(three), 'זמן התכנון: 30 שנ׳ (בלי שינויים בצ׳אט) · ממוצע: 1 דק׳ ב-3 תוכניות');
    eq(M.summaryText([{ seconds: 10, changes: 1 }]), 'זמן התכנון: 10 שנ׳ (שינוי אחד בצ׳אט)');
  });

  test('metrics: savings percent follows the spec formula', function () {
    eq(M.savingsPercent(600, 360), 40);
    eq(M.savingsPercent(300, 200), 33.3);
    eq(M.savingsPercent(300, 450), -50);
    eq(M.savingsPercent(0, 100), null);
    eq(M.savingsPercent(null, 100), null);
  });

  test('metrics: planning sessions survive export and import', function () {
    var s = D.fromSample(SAMPLE, TODAY);
    eq(s.planningSessions, []);
    s.planningSessions = [{ approvedAt: '2026-11-29T10:00:00.000Z', mode: 'week', seconds: 85, changes: 2 }];
    eq(D.parseImport(D.toExport(s)).planningSessions, s.planningSessions);
  });

  test('metrics: import keeps valid sessions only and accepts older files', function () {
    var base = { app: 'studeniqu', version: 1, tasks: [] };
    eq(D.parseImport(base).planningSessions, []);
    var r = D.parseImport(Object.assign({}, base, { planningSessions: [
      { seconds: 70.4, mode: 'day', changes: 1, approvedAt: 'x' },
      { seconds: -5 }, { seconds: 'abc' }, null, { seconds: 999999 },
      { seconds: 30, mode: 'other', changes: -2 }
    ] }));
    eq(r.planningSessions, [
      { approvedAt: 'x', mode: 'day', seconds: 70, changes: 1 },
      { approvedAt: '', mode: 'week', seconds: 30, changes: 0 }
    ]);
  });

  test('weekly hours: sums all seven days', function () {
    eq(P.weeklyHours(AVAIL), 17);
    eq(P.weeklyHours({ 0: 1.5, 1: 2.25, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 }), 3.75);
  });

  test('weekly hours: missing, negative or invalid values count as zero', function () {
    eq(P.weeklyHours({}), 0);
    eq(P.weeklyHours(null), 0);
    eq(P.weeklyHours({ 0: 2, 1: -3, 2: 'abc', 6: '4' }), 6);
  });

  test('week load: work left on open tasks due in the next 7 days, overdue included', function () {
    var tasks = [
      task('late', '2026-11-20', 2),                          // overdue: counted
      task('today', TODAY, 3),                                // today: counted
      task('day7', '2026-11-28', 1.5),                        // today + 6: counted
      task('day8', '2026-11-29', 4),                          // today + 7: not counted
      task('done', TODAY, 5, { status: 'done' }),             // done: not counted
      task('nodue', '', 2),                                   // no due date: not counted
      task('noest', TODAY, 0),                                // no estimate: not counted
      task('half', TODAY, 4, { subtasks: [{ title: 'a', done: true }, { title: 'b', done: false }] }) // half left: 2
    ];
    eq(P.weekLoad(tasks, TODAY), 8.5);
    eq(P.weekLoad([], TODAY), 0);
    eq(P.weekLoad(null, TODAY), 0);
  });

  test('week load: Hebrew line says whether the free hours are enough', function () {
    eq(P.loadText(17, 0), '');
    eq(P.loadText(17, 12), 'עבודה שנותרה למשימות של 7 הימים הקרובים: 12 שעות. יש מספיק שעות פנויות.');
    eq(P.loadText(12, 12), 'עבודה שנותרה למשימות של 7 הימים הקרובים: 12 שעות. יש מספיק שעות פנויות.');
    eq(P.loadText(10, 14.5), 'עבודה שנותרה למשימות של 7 הימים הקרובים: 14.5 שעות. חסרות 4.5 שעות פנויות.');
  });

  var TODAY_PLAN = { days: [
    { date: '2026-11-21', sessions: [{ taskId: 'x', title: 'x', course: '', hours: 2 }] },
    { date: TODAY, sessions: [
      { taskId: 'x', title: 'old name', course: '', hours: 2 },
      { taskId: 'y', title: 'y', course: '', hours: 1.5 },
      { taskId: 'x', title: 'old name', course: '', hours: 0.5 },
      { taskId: 'gone', title: 'deleted', course: '', hours: 1 }
    ] }
  ] };
  var TODAY_TASKS = [
    task('x', TODAY, 5, { title: 'תרגיל 3', course: 'מבני נתונים' }),
    task('y', TODAY, 2, { title: 'קריאה', status: 'done' })
  ];

  test('today: sessions of today, one entry per task, current title, deleted tasks skipped', function () {
    eq(P.todaySessions(TODAY_PLAN, TODAY_TASKS, TODAY), [
      { taskId: 'x', title: 'תרגיל 3', course: 'מבני נתונים', hours: 2.5, done: false },
      { taskId: 'y', title: 'קריאה', course: '', hours: 1.5, done: true }
    ]);
    eq(P.todaySessions(TODAY_PLAN, TODAY_TASKS, '2026-11-23'), []);
    eq(P.todaySessions(null, TODAY_TASKS, TODAY), []);
  });

  test('today: Hebrew line for no plan, nothing today, partly done and all done', function () {
    eq(P.todayText(false, []), 'עדיין אין תוכנית מאושרת. לחצו "הצע תוכנית" ואשרו אותה, ותראו כאן מה לומדים היום.');
    eq(P.todayText(true, []), 'אין להיום מקטעי למידה בתוכנית המאושרת.');
    var list = P.todaySessions(TODAY_PLAN, TODAY_TASKS, TODAY);
    eq(P.todayText(true, list), 'היום מתוכננות 4 שעות ל-2 משימות. הושלמו 1 מתוך 2.');
    eq(P.todayText(true, list.slice(0, 1)), 'היום מתוכננות 2.5 שעות למשימה אחת.');
    eq(P.todayText(true, list.slice(1)), 'היום מתוכננות 1.5 שעות למשימה אחת. כל המשימות של היום הושלמו!');
    eq(P.todayText(true, [{ hours: 1, done: false }]), 'היום מתוכננת שעה אחת למשימה אחת.');
  });

  test('cloud: Hebrew messages for sign-in errors', function () {
    var C = window.Studeniqu.cloud;
    eq(C.authMessage({ code: 'INVALID_EMAIL_OR_PASSWORD' }), 'האימייל או הסיסמה שגויים.');
    eq(C.authMessage({ error: { code: 'USER_ALREADY_EXISTS' } }), 'כבר קיים חשבון עם האימייל הזה. אפשר להתחבר.');
    eq(C.authMessage({ status: 429 }), 'יותר מדי ניסיונות. נסו שוב בעוד דקה.');
    eq(C.authMessage(new TypeError('Failed to fetch')), 'אין חיבור לשרת. בדקו את החיבור לאינטרנט.');
    eq(C.authMessage(null), 'הפעולה נכשלה. נסו שוב.');
  });

  test('cloud: validation and unknown sign-up errors say why', function () {
    var C = window.Studeniqu.cloud;
    eq(C.authMessage({ code: 'VALIDATION_ERROR', message: '[body.email] Invalid email address' }), 'כתובת האימייל אינה תקינה.');
    ok(/סיסמה/.test(C.authMessage({ code: 'VALIDATION_ERROR', message: '[body.password] Too small' })));
    ok(/השם, האימייל והסיסמה/.test(C.authMessage({ error: { code: 'VALIDATION_ERROR', message: '[body.name] Invalid input' } })));
    ok(/דליפות/.test(C.authMessage({ code: 'PASSWORD_COMPROMISED' })));
    eq(C.authMessage({ code: 'SOMETHING_NEW', status: 400 }), 'הפעולה נכשלה (SOMETHING_NEW). נסו שוב.');
    eq(C.authMessage({ message: 'Sign up is disabled' }), 'הפעולה נכשלה (Sign up is disabled). נסו שוב.');
    eq(C.authMessage({ code: 'invalid_credentials' }), 'האימייל או הסיסמה שגויים.', 'Neon client lowercase code');
    eq(C.authMessage({ code: 'user_already_exists' }), 'כבר קיים חשבון עם האימייל הזה. אפשר להתחבר.');
    eq(C.authMessage({ code: 'weak_password' }), 'הסיסמה קצרה מדי (לפחות 8 תווים).');
  });

  test('cloud: password reset sends the email, then the code and the new password', function () {
    var C = window.Studeniqu.cloud, real = window.NeonAuth, calls = [];
    function fake(name) { return function (body) { calls.push([name, body]); return Promise.resolve({ data: { success: true } }); }; }
    window.NeonAuth = { createAuthClient: function () { return { emailOtp: { requestPasswordReset: fake('request'), resetPassword: fake('reset') } }; } };
    try {
      C.requestPasswordReset('a@example.com');
      C.resetPassword('a@example.com', '123456', 'new-password');
    } finally { window.NeonAuth = real; }
    eq(calls, [['request', { email: 'a@example.com' }], ['reset', { email: 'a@example.com', otp: '123456', password: 'new-password' }]]);
    ok(/הקוד שגוי/.test(C.authMessage({ code: 'INVALID_OTP' })));
    ok(/הקוד שגוי/.test(C.authMessage({ code: 'validation_failed', message: 'Invalid OTP', status: 400 })), 'as the Neon client reports it');
    ok(/^תוקף הקוד פג/.test(C.authMessage({ code: 'validation_failed', message: 'OTP expired' })));
    ok(/קוד חדש/.test(C.authMessage({ code: 'TOO_MANY_ATTEMPTS' })));
  });

  test('cloud: load failures name the step that failed', function () {
    var C = window.Studeniqu.cloud;
    ok(/NO_TOKEN/.test(C.loadMessage({ code: 'NO_TOKEN', message: 'no token' })));
    ok(/CORS/.test(C.loadMessage(new TypeError('Failed to fetch'))));
    ok(/API 401/.test(C.loadMessage({ status: 401 })));
    ok(/API 500/.test(C.loadMessage({ status: 500 })));
    ok(/^לא הצלחנו לטעון/.test(C.loadMessage(null)));
  });

  test('cloud: token expiry is read from the JWT', function () {
    var C = window.Studeniqu.cloud;
    var payload = btoa(JSON.stringify({ sub: 'u1', exp: 1800000000 })).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    eq(C.tokenExpiry('h.' + payload + '.s'), 1800000000 * 1000);
    eq(C.tokenExpiry('not-a-jwt'), 0);
    eq(C.tokenExpiry('h.' + btoa('{"sub":"u1"}') + '.s'), 0);
  });

  // Regression: sign-in worked but loading failed, because the token was read from the wrong response.
  function cloudLoadsWithToken() {
    var S = window.Studeniqu, realFetch = window.fetch, calls = [];
    var jwt = 'h.' + btoa(JSON.stringify({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + 900 })) + '.s';
    var name = 'cloud: loading data asks Neon Auth for a token and sends it to the API';
    window.fetch = function (url, opts) {
      calls.push({ url: String(url), opts: opts || {} });
      var body = String(url) === S.config.authUrl + '/token' ? { token: jwt } : { saved: false, tasks: [] };
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    };
    return S.cloud.loadState().then(function (state) {
      eq(calls.map(function (c) { return c.url; }), [S.config.authUrl + '/token', S.config.apiUrl + '/state']);
      eq(calls[0].opts.credentials, 'include');
      eq(calls[1].opts.headers.Authorization, 'Bearer ' + jwt);
      eq(state.saved, false);
    }).then(function () { results.push({ name: name, ok: true }); },
      function (e) { results.push({ name: name, ok: false, err: e.message }); })
      .then(function () { window.fetch = realFetch; });
  }

  (window.STUDENIQU_EXTRA_TESTS || []).forEach(function (t) { test(t.name, t.fn); });

  cloudLoadsWithToken().then(function () {
    var failed = results.filter(function (r) { return !r.ok; }).length;
    var ul = document.getElementById('results');
    results.forEach(function (r) {
      var li = document.createElement('li');
      li.className = r.ok ? 'pass' : 'fail';
      li.textContent = (r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : ': ' + r.err);
      ul.appendChild(li);
    });
    var summary = document.getElementById('summary');
    summary.textContent = (results.length - failed) + ' / ' + results.length + ' עברו';
    summary.className = failed ? 'fail' : 'pass';
    window.TEST_RESULTS = { total: results.length, failed: failed, results: results };
  });
})();
