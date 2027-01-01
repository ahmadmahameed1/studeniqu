/* STUDENIQU study history: what the student reports having studied. Pure, no DOM.
   An entry: { id, date: 'YYYY-MM-DD', minutes, title, course }. Title and course are copied, so an entry stays
   readable after its task is changed or deleted. app.js keeps the list in this browser. */
(function (root) {
  'use strict';
  var S = root.Studeniqu = root.Studeniqu || {};

  var MAX_MINUTES = 720;  // one entry
  var MAX_ENTRIES = 1000; // the newest are kept

  function validDate(iso) {
    return typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) && S.planner.addDays(iso, 0) === iso;
  }

  /* '' when the entry can be added, or the field to correct. */
  function problem(entry, today) {
    if (!validDate(entry.date) || entry.date > today) return 'date';
    return entry.minutes >= 1 && entry.minutes <= MAX_MINUTES && Math.floor(entry.minutes) === entry.minutes ? '' : 'minutes';
  }

  /* Newest day first; inside a day, the last one added first. */
  function sorted(list) {
    return list.map(function (e, i) { return [e, i]; }).sort(function (a, b) {
      return a[0].date < b[0].date ? 1 : a[0].date > b[0].date ? -1 : b[1] - a[1];
    }).map(function (x) { return x[0]; });
  }

  /* Valid entries only, from stored data, in the order they were added. */
  function clean(data, today) {
    return (Array.isArray(data) ? data : []).filter(function (e) {
      return e && typeof e === 'object' && typeof e.id === 'string' && !problem(e, today);
    }).map(function (e) {
      return { id: e.id, date: e.date, minutes: e.minutes, title: String(e.title || ''), course: String(e.course || '') };
    });
  }

  function add(list, entry) {
    var next = list.concat([entry]);
    if (next.length <= MAX_ENTRIES) return next;
    var keep = sorted(next).slice(0, MAX_ENTRIES);
    return next.filter(function (e) { return keep.indexOf(e) !== -1; });
  }
  function remove(list, id) { return list.filter(function (e) { return e.id !== id; }); }

  function between(list, from, to) { return list.filter(function (e) { return e.date >= from && e.date <= to; }); }
  function total(list) { return list.reduce(function (sum, e) { return sum + e.minutes; }, 0); }

  /* [{ date, minutes, entries }], newest day first. */
  function byDay(list) {
    var days = [];
    sorted(list).forEach(function (e) {
      var last = days[days.length - 1];
      if (!last || last.date !== e.date) days.push(last = { date: e.date, minutes: 0, entries: [] });
      last.entries.push(e);
      last.minutes += e.minutes;
    });
    return days;
  }

  /* [{ course, minutes }], most studied first; '' is study without a course. */
  function byCourse(list) {
    var map = {}, out = [];
    list.forEach(function (e) {
      var k = 'c:' + e.course.trim().toLowerCase();
      if (!map[k]) out.push(map[k] = { course: e.course.trim(), minutes: 0 });
      map[k].minutes += e.minutes;
    });
    return out.sort(function (a, b) { return b.minutes - a.minutes; });
  }

  S.studylog = { MAX_MINUTES: MAX_MINUTES, MAX_ENTRIES: MAX_ENTRIES, problem: problem, clean: clean, add: add, remove: remove,
    between: between, total: total, byDay: byDay, byCourse: byCourse };
})(window);
