/* Tests for js/i18n.js and the English and Arabic texts. Registers into window.STUDENIQU_EXTRA_TESTS, which planner.test.js runs.
   ai.test.js checks that every text in the code is translated, and switches the language in the real page. */
(function () {
  'use strict';
  var U = window.Studeniqu, I = U.i18n;
  var list = window.STUDENIQU_EXTRA_TESTS = window.STUDENIQU_EXTRA_TESTS || [];
  function test(name, fn) {
    list.push({ name: name, fn: function () { try { fn(); } finally { I.use('he'); } } });
  }
  function eq(a, b, msg) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa);
  }
  function ok(v, msg) { if (!v) throw new Error(msg || 'expected true'); }
  function plain(text) { return text.replace(/[\u2068\u2069]/g, ''); }

  test('i18n: Hebrew is the text itself, and an unknown language changes nothing', function () {
    eq(I.t('בעוד {n} ימים', { n: 3 }), 'בעוד 3 ימים');
    ok(!I.use('fr') && !I.use('toString') && !I.use(null));
    eq(I.lang(), 'he');
    I.use('en');
    eq(I.t('טקסט שאין לו תרגום'), 'טקסט שאין לו תרגום');
  });

  test('i18n: English and Arabic number forms', function () {
    var h = function (n) { return I.t('{n} שעות', { n: n }); };
    I.use('en');
    eq([1, 2, 2.5].map(h), ['1 hour', '2 hours', '2.5 hours']);
    I.use('ar');
    eq([1, 2, 3, 10, 11, 100, 103, 2.5].map(h),
      ['ساعة واحدة', 'ساعتان', '3 ساعات', '10 ساعات', '11 ساعة', '100 ساعة', '103 ساعات', '2.5 ساعة']);
  });

  test('i18n: a Hebrew title inside an English sentence is isolated', function () {
    I.use('en');
    eq(I.t('למחוק את "{title}"?', { title: 'תרגיל 3' }), 'Delete "\u2068תרגיל 3\u2069"?');
    eq(I.t('למחוק את "{title}"?', { title: 'Exercise 3' }), 'Delete "Exercise 3"?');
  });

  test('i18n: a message on the page can be shown in another language, and other text is left alone', function () {
    var msg = U.syllabus.addedText([{ estHours: 2 }, { estHours: null }, { estHours: null }]);
    I.use('en');
    eq(I.again(msg), '3 tasks added. 2 tasks have no estimate, and will enter the plan only after you add one by editing them.');
    I.use('he');
    eq(I.again(U.syllabus.addedText([{ estHours: 2 }])), 'נוספה משימה אחת.');
    eq(I.again('תשובה של ה-AI'), 'תשובה של ה-AI');
  });

  test('i18n: dates and weekdays', function () {
    eq(I.shortDate('2027-01-05'), '5.1');
    I.use('en');
    eq([I.shortDate('2027-01-05'), U.planner.dayName(0)], ['5 Jan', 'Sunday']);
    I.use('ar');
    eq([I.shortDate('2027-01-05'), U.planner.dayName(5)], ['5.1', 'الجمعة']);
  });

  test('i18n: chat commands work in English and Arabic', function () {
    var run = function (text) { var r = U.chat.applyCommand(text, U.planner.defaultOptions()); ok(r.ok, text); return r; };
    I.use('en');
    eq(run('no Friday').options.excludedDays, [5]);
    eq(run('Without Friday and Saturday please').options.excludedDays, [5, 6]);
    eq(run('no weekend').options.excludedDays, [5, 6]);
    eq(run('maximum 3 hours a day').options.maxPerDay, 3);
    eq([run('max 2 hours daily').options.maxPerDay, run('max 2 hours daily').options.mode], [2, 'week']);
    eq(run('add 2 hours on Thursday').options.extraHours, { 4: 2 });
    eq(run('daily plan').options.mode, 'day');
    eq(run('no Friday').reply, 'I took Friday out of the plan.');
    I.use('ar');
    eq(run('بدون يوم الجمعة').options.excludedDays, [5]);
    eq(run('بدون الجمعة والسبت').options.excludedDays, [5, 6]);
    eq(run('بدون نهاية الأسبوع').options.excludedDays, [5, 6]);
    eq(run('بحد أقصى 3 ساعات في اليوم').options.maxPerDay, 3);
    eq(run('أضف 2 ساعات يوم الخميس').options.extraHours, { 4: 2 });
    eq(run('خطة يومية').options.mode, 'day');
    eq(run('خطة أسبوعية').options.mode, 'week');
    ok(!U.chat.applyCommand('مرحبا', U.planner.defaultOptions()).ok && !U.chat.applyCommand('hello', U.planner.defaultOptions()).ok);
  });

  test('i18n: every example in the chat help is understood in its own language', function () {
    Object.keys(I.LANGS).forEach(function (code) {
      I.use(code);
      var examples = U.chat.help().match(/"[^"]+"/g);
      eq(examples.length, 8, code);
      examples.forEach(function (x) { ok(U.chat.applyCommand(x.slice(1, -1), U.planner.defaultOptions()).ok, code + ' ' + x); });
    });
  });

  test('i18n: spoken numbers in English and Arabic', function () {
    var n = U.voice.normalizeSpeech;
    eq(n('add two hours on Thursday.'), 'add 2 hours on Thursday');
    eq(n('add an hour and a half on Monday'), 'add 1.5 hours on Monday');
    eq(n('أضف ساعتين يوم الخميس'), 'أضف 2 ساعات يوم الخميس');
    eq(n('بحد أقصى ثلاث ساعات في اليوم'), 'بحد أقصى 3 ساعات في اليوم');
  });

  test('i18n: exams are recognized in Arabic', function () {
    var isExam = function (t) { return U.notify.isExam({ title: t }); };
    ok(isExam('امتحان نهائي') && isExam('الامتحان') && isExam('اختبار نصفي'));
    ok(!isExam('تحضير للامتحان') && !isExam('مراجعة قبل امتحان') && !isExam('تمرين 3'));
  });

  test('i18n: sample tasks follow the language, the student\'s own texts never change', function () {
    var state = U.data.fromSample(U.sampleData, '2026-12-27');
    state.tasks[1].title = 'בוחן אמצע שלי';
    state.tasks.push({ id: 'mine', title: 'תרגיל 3', course: 'סטטיסטיקה', subtasks: [] });
    state.approvedPlan = U.planner.buildPlan(state.tasks, state.availability, null, '2026-12-27');
    I.use('en');
    U.data.relabelSample(state, U.sampleData);
    eq([state.tasks[0].title, state.tasks[0].course, state.tasks[0].subtasks[0].title], ['Exercise 3', 'Data Structures', 'Question 1']);
    eq([state.tasks[1].title, state.tasks[1].course], ['בוחן אמצע שלי', 'Statistics']);
    eq([state.tasks[6].title, state.tasks[6].course], ['תרגיל 3', 'סטטיסטיקה']);
    ok(state.approvedPlan.days.some(function (d) { return d.sessions.some(function (s) { return s.title === 'Exercise 3'; }); }));
    eq(I.lang(), 'en');
    I.use('ar');
    U.data.relabelSample(state, U.sampleData);
    eq(state.tasks[0].title, 'تمرين 3');
    I.use('he');
    U.data.relabelSample(state, U.sampleData);
    eq(state.tasks[0].title, 'תרגיל 3');
  });

  test('i18n: notifications read naturally in English', function () {
    I.use('en');
    var n = U.notify.build([{ id: 'a', title: 'Midterm', course: 'Statistics', due: '2026-12-30', status: 'todo' }], null, '2026-12-27');
    eq(plain(n[0].text), 'Exam in 3 days: "Midterm" (Statistics).');
  });
})();
