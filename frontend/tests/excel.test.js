/* Tests for js/excel.js. Registers into window.STUDENIQU_EXTRA_TESTS, which planner.test.js runs. */
(function () {
  'use strict';
  var U = window.Studeniqu, X = U.excel, I = U.i18n;
  var list = window.STUDENIQU_EXTRA_TESTS = window.STUDENIQU_EXTRA_TESTS || [];
  function test(name, fn) { list.push({ name: name, fn: function () { try { fn(); } finally { I.use('he'); } } }); }
  function eq(a, b, msg) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa);
  }
  function ok(v, msg) { if (!v) throw new Error(msg || 'expected true'); }
  function parse(xml) {
    var doc = new DOMParser().parseFromString(xml, 'application/xml');
    ok(!doc.querySelector('parsererror'), 'invalid XML');
    return doc;
  }
  function sample() {
    var s = U.data.fromSample(U.sampleData, '2026-12-27');
    s.approvedPlan = U.planner.buildPlan(s.tasks, s.availability, null, '2026-12-27');
    return s;
  }

  test('excel: tasks by due date, and the plan with its total', function () {
    var s = sample(), sheets = X.sheets(s);
    eq(sheets.map(function (x) { return x.name; }), ['משימות ומועדים', 'תוכנית מאושרת']);
    eq(sheets[0].rows.length, s.tasks.length);
    var dues = sheets[0].rows.map(function (r) { return r[2].date; });
    eq(dues, dues.slice().sort());
    eq(sheets[1].total[4].sum, s.approvedPlan.totalPlanned);
    eq(sheets[1].rows[0].length, 5);
    s.approvedPlan = null;
    eq(X.sheets(s)[1].rows, [['עדיין אין תוכנית מאושרת.']]);
    ok(!X.sheets(s)[1].total);
  });

  test('excel: real dates and numbers, a missing estimate stays empty', function () {
    var s = { tasks: [{ id: 'a', title: 'x', course: '', due: '2027-01-12', estHours: 2.5, status: 'doing', subtasks: [{ title: 'y', done: true }, { title: 'z', done: false }] },
      { id: 'b', title: 'w', course: '', due: '2027-01-13', estHours: null, status: 'todo', subtasks: [] }], approvedPlan: null };
    var doc = parse(X.files(s)['xl/worksheets/sheet1.xml']);
    var cell = function (ref) { return doc.querySelector('c[r="' + ref + '"]'); };
    eq([cell('C2').textContent, cell('D2').textContent, cell('D3').textContent], ['46399', '2.5', '']);
    eq(cell('E2').textContent, 'בתהליך');
    eq(cell('F2').textContent, '✓ y\n○ z');
  });

  test('excel: what the student wrote is text, never XML or a formula', function () {
    var title = '=1+1 <b>&"\u0001';
    var doc = parse(X.files({ tasks: [{ id: 'a', title: title, course: '', due: '2027-01-12', estHours: 1, status: 'todo', subtasks: [] }], approvedPlan: null })['xl/worksheets/sheet1.xml']);
    eq(doc.querySelector('c[r="A2"]').textContent, '=1+1 <b>&"');
    eq(doc.querySelector('c[r="A2"]').getAttribute('t'), 'inlineStr');
    ok(!doc.querySelector('f'));
  });

  test('excel: the language and direction follow the app', function () {
    var rtl = function () { return parse(X.files(sample())['xl/worksheets/sheet1.xml']).querySelector('sheetView').getAttribute('rightToLeft'); };
    eq(rtl(), '1');
    I.use('en');
    eq(rtl(), null);
    var s = X.sheets(sample());
    eq([s[0].name, s[1].head], ['Tasks and due dates', ['Date', 'Day', 'Task name', 'Course', 'Study hours']]);
    I.use('ar');
    eq(rtl(), '1');
    ok(!/[\u05D0-\u05EA]/.test(JSON.stringify(X.sheets(sample()))), 'Hebrew left');
  });

  test('excel: the file is a readable ZIP with every part', function () {
    var s = sample(), bytes = X.workbook(s), files = X.files(s), view = new DataView(bytes.buffer), at = 0, found = {};
    while (view.getUint32(at, true) === 0x04034b50) {
      var size = view.getUint32(at + 18, true), n = view.getUint16(at + 26, true);
      var name = new TextDecoder().decode(bytes.subarray(at + 30, at + 30 + n));
      found[name] = new TextDecoder().decode(bytes.subarray(at + 30 + n, at + 30 + n + size));
      at += 30 + n + size;
    }
    eq(found, files);
    Object.keys(files).forEach(function (k) { parse(files[k]); });
    eq(view.getUint32(bytes.length - 6, true), at, 'directory offset');
    eq(view.getUint16(bytes.length - 12, true), 7);
  });
})();
