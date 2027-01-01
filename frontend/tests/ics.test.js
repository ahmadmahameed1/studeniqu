/* Tests for js/ics.js. Registers into window.STUDENIQU_EXTRA_TESTS, which planner.test.js runs. */
(function () {
  'use strict';
  var X = window.Studeniqu.ics;
  var list = window.STUDENIQU_EXTRA_TESTS = window.STUDENIQU_EXTRA_TESTS || [];
  function test(name, fn) { list.push({ name: name, fn: fn }); }
  function eq(a, b, msg) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa);
  }
  var NOW = new Date(Date.UTC(2027, 0, 5, 9, 30, 0));
  function t(id, title, due, more) { return Object.assign({ id: id, title: title, course: '', due: due, status: 'todo' }, more); }
  function unfold(text) { return text.replace(/\r\n /g, '').split('\r\n'); }
  function build(tasks, describe) { return X.build(tasks, NOW, 'STUDENIQU', describe); }

  test('calendar file: an all-day event that ends the next day, also at the end of a month', function () {
    eq(unfold(build([t('x1', 'תרגיל 3', '2027-01-31', { course: 'לוגיקה' })], function () { return 'א\nב'; })), [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//STUDENIQU//Tasks//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:STUDENIQU',
      'BEGIN:VEVENT', 'UID:x1@studeniqu', 'DTSTAMP:20270105T093000Z', 'DTSTART;VALUE=DATE:20270131', 'DTEND;VALUE=DATE:20270201',
      'SUMMARY:תרגיל 3 (לוגיקה)', 'DESCRIPTION:א\\nב', 'TRANSP:TRANSPARENT', 'END:VEVENT', 'END:VCALENDAR', '']);
  });

  test('calendar file: only open tasks with a date, the earliest first', function () {
    var tasks = [t('b', 'B', '2027-02-02'), t('done', 'D', '2027-01-01', { status: 'done' }), t('none', 'N', ''), t('a', 'A', '2027-01-09')];
    eq(X.events(tasks).map(function (x) { return x.id; }), ['a', 'b']);
    eq(tasks[0].id, 'b', 'the list itself is not sorted');
    eq(unfold(build([])).length, 8, 'an empty calendar');
  });

  test('calendar file: a title cannot add lines to the file', function () {
    var lines = unfold(build([t('a', 'x; y, z\\w\r\nEND:VEVENT\rBEGIN:VALARM\u2028q', '2027-01-09')]));
    eq(lines.filter(function (l) { return l.indexOf('SUMMARY:') === 0; }), ['SUMMARY:x\\; y\\, z\\\\w\\nEND:VEVENT\\nBEGIN:VALARM\\nq']);
    eq(lines.filter(function (l) { return l === 'END:VEVENT' || l === 'BEGIN:VALARM'; }), ['END:VEVENT']);
  });

  test('calendar file: long Hebrew and emoji lines are folded at 75 bytes without breaking a character', function () {
    var title = new Array(30).join('עבודה 📚 ');
    var text = build([t('a', title, '2027-01-09')]);
    text.split('\r\n').forEach(function (l) {
      var size = new TextEncoder().encode(l).length;
      if (size > 75) throw new Error('line of ' + size + ' bytes');
    });
    eq(text.indexOf('\uFFFD'), -1);
    eq(unfold(text).indexOf('SUMMARY:' + title) !== -1, true, 'the whole title is back after unfolding');
  });
})();
