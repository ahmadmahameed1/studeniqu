/* Tests for js/syllabus.js. Registers into window.STUDENIQU_EXTRA_TESTS, which planner.test.js runs and reports. */
(function () {
  'use strict';
  var S = window.Studeniqu.syllabus;
  var list = window.STUDENIQU_EXTRA_TESTS = window.STUDENIQU_EXTRA_TESTS || [];
  function test(name, fn) { list.push({ name: name, fn: fn }); }
  function eq(a, b, msg) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa);
  }
  function ok(v, msg) { if (!v) throw new Error(msg || 'expected true'); }

  var T = '2026-12-27';
  function item(title, due, extra) { return Object.assign({ title: title, course: 'סטטיסטיקה', due: due, estHours: null, dateGuessed: false, source: title }, extra); }
  function row(extra) { return Object.assign({ title: 'תרגיל', course: '', due: '2027-01-05', hours: '', selected: true }, extra); }
  function id() { return 'new'; }

  test('syllabus: PDF, Word and pictures are accepted, up to their size', function () {
    eq(S.fileProblem({ name: 'a.pdf', type: 'application/pdf', size: 1000 }), '');
    eq(S.fileProblem({ name: 'A.PDF', type: '', size: 1000 }), '');
    eq(S.fileProblem({ name: 'a.docx', type: '', size: 1000 }), '');
    eq(S.fileProblem({ name: 'a.docx', type: '', size: 9e6 }), '', 'only the text of a Word file is sent');
    ok(/30MB/.test(S.fileProblem({ name: 'a.docx', type: '', size: 4e7 })));
    eq(S.fileProblem({ name: 'IMG_1.jpg', type: 'image/jpeg', size: 8e6 }), '', 'photos are made smaller first');
    ok(/docx/.test(S.fileProblem({ name: 'a.doc', type: 'application/msword', size: 1000 })));
    ok(/PDF, Word/.test(S.fileProblem({ name: 'a.xlsx', type: '', size: 1000 })));
    ok(/גדולה/.test(S.fileProblem({ name: 'a.png', type: 'image/png', size: 3e7 })));
    ok(/גדול/.test(S.fileProblem({ name: 'a.pdf', type: 'application/pdf', size: 4e6 })));
  });

  test('syllabus: a file that is not a Word zip is refused', function () {
    eq(S.slimWord(new Uint8Array(0)), null);
    eq(S.slimWord(new TextEncoder().encode('not a zip at all, just some text')), null);
  });

  test('syllabus: rows that need attention start unselected', function () {
    var rows = S.reviewRows([
      item('תרגיל 4', '2027-01-05'), item('תרגיל 5', '2027-01-19', { dateGuessed: true }), item('מצגת', null),
      item('תרגיל 1', '2026-11-15'), item('עבודה', '2027-01-31', { estHours: 12 })
    ], [{ title: ' עבודה ', course: 'סטטיסטיקה', due: '2027-01-31' }], T);
    eq(rows.map(function (r) { return [r.note, r.selected]; }), [['', true], ['guessed', true], ['nodate', false], ['past', false], ['exists', false]]);
    eq(rows[4].hours, '12'); eq(rows[2].due, '');
  });

  test('syllabus: the same task with another date or course is not a repeat', function () {
    var tasks = [{ title: 'תרגיל 4', course: 'סטטיסטיקה', due: '2027-01-01' }, { title: 'בוחן', course: 'אלגברה', due: '2027-01-05' }];
    eq(S.reviewRows([item('תרגיל 4', '2027-01-05'), item('בוחן', '2027-01-05')], tasks, T).map(function (r) { return r.note; }), ['', '']);
  });

  test('syllabus: only selected rows become tasks', function () {
    eq(S.toTasks([row({ hours: '2.5', course: ' קורס ' }), row({ selected: false, due: '' })], 0, id).tasks,
      [{ id: 'new', title: 'תרגיל', course: 'קורס', due: '2027-01-05', estHours: 2.5, status: 'todo', subtasks: [] }]);
    eq(S.toTasks([row()], 0, id).tasks[0].estHours, null, 'no invented duration');
  });

  test('syllabus: a row to correct is reported and nothing is added', function () {
    eq(S.toTasks([row(), row({ due: '' })], 0, id).field, 'due');
    eq(S.toTasks([row(), row({ due: '' })], 0, id).row, 1);
    eq(S.toTasks([row({ title: ' ' })], 0, id).field, 'title');
    eq(S.toTasks([row({ hours: '201' })], 0, id).field, 'hours');
    ok(S.toTasks([row({ selected: false })], 0, id).error);
    ok(S.toTasks([row()], 500, id).error);
  });

  test('syllabus: messages', function () {
    ok(/לא נמצאו/.test(S.foundText(0))); ok(/משימה אחת/.test(S.foundText(1))); ok(/6 משימות/.test(S.foundText(6)));
    ok(/20 עמודים/.test(S.errorText(422))); ok(/ידנית/.test(S.errorText(502)));
    eq(S.addedText([{ estHours: 2 }]), 'נוספה משימה אחת.');
    ok(/ל-2 משימות חסר משך/.test(S.addedText([{ estHours: null }, { estHours: null }])));
  });
})();
