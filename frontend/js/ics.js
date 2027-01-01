/* STUDENIQU export of the due dates to a calendar file (.ics, RFC 5545). Pure, no DOM and no network.
   One all-day event for each open task with a due date. */
(function (root) {
  'use strict';
  var S = root.Studeniqu = root.Studeniqu || {};

  var TYPE = 'text/calendar;charset=utf-8';

  /* Text from the student can never start a new line of the file. */
  function escape(text) {
    return String(text).replace(/\r\n?|\u2028|\u2029/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ')
      .replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  }

  function bytes(ch) {
    var c = ch.codePointAt(0);
    return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }

  /* At most 75 bytes a line, as the format asks; the next line starts with a space. Never cuts inside a character. */
  function fold(line) {
    var out = '', size = 0;
    Array.from(line).forEach(function (ch) {
      var n = bytes(ch);
      if (size + n > 75) { out += '\r\n '; size = 1; }
      out += ch;
      size += n;
    });
    return out;
  }

  function day(iso) { return iso.replace(/-/g, ''); }

  function events(tasks) {
    return (tasks || []).filter(function (t) { return t.status !== 'done' && /^\d{4}-\d{2}-\d{2}$/.test(t.due || ''); })
      .sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; });
  }

  /* now: a Date. name: the calendar's name. describe(task): the text of the event, or ''.
     The UID is fixed for each task, so a calendar that compares UIDs can recognize it in a later file. */
  function build(tasks, now, name, describe) {
    var stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//STUDENIQU//Tasks//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'X-WR-CALNAME:' + escape(name)];
    events(tasks).forEach(function (t) {
      var text = describe ? describe(t) : '';
      lines.push('BEGIN:VEVENT', 'UID:' + escape(t.id) + '@studeniqu', 'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + day(t.due), 'DTEND;VALUE=DATE:' + day(S.planner.addDays(t.due, 1)),
        'SUMMARY:' + escape(t.title + (t.course ? ' (' + t.course + ')' : '')));
      if (text) lines.push('DESCRIPTION:' + escape(text));
      lines.push('TRANSP:TRANSPARENT', 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.map(fold).join('\r\n') + '\r\n';
  }

  S.ics = { TYPE: TYPE, events: events, build: build };
})(window);
