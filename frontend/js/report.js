/* STUDENIQU weekly report: what was finished, what is still open and what comes next. Pure, no DOM.
   Completion dates come from achievements.js (trackCompletions), which knows only tasks marked done in this browser. */
(function (root) {
  'use strict';
  var S = root.Studeniqu = root.Studeniqu || {};

  function byDue(a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; }

  /* The week (Sunday to Saturday) `back` weeks before today's: { start, end, finished, open, planned, next }.
     open: due in that week and not done. planned: hours the approved plan has in it.
     next: open tasks due in the week after, only for the current week. */
  function build(state, log, today, back) {
    var P = S.planner;
    var w = S.achievements.weekOf(P.addDays(today, -7 * (back || 0)));
    var tasks = (state && state.tasks) || [];
    var days = (state && state.approvedPlan && state.approvedPlan.days) || [];
    function due(from, to) {
      return tasks.filter(function (t) { return t.status !== 'done' && !!t.due && t.due >= from && t.due <= to; }).sort(byDue);
    }
    var hours = 0;
    days.forEach(function (d) {
      if (d.date >= w.start && d.date <= w.end) d.sessions.forEach(function (s) { hours += s.hours; });
    });
    return {
      start: w.start,
      end: w.end,
      finished: tasks.filter(function (t) {
        var d = log && log[t.id];
        return t.status === 'done' && !!d && d >= w.start && d <= w.end;
      }).sort(function (a, b) { return log[a.id] < log[b.id] ? -1 : log[a.id] > log[b.id] ? 1 : 0; }),
      open: due(w.start, w.end),
      planned: Math.round(hours * 100) / 100,
      next: back ? [] : due(P.addDays(w.end, 1), P.addDays(w.end, 7))
    };
  }

  /* The report as plain text, for copying. Sections: [{ title, lines }]. */
  function toText(title, sections) {
    return [title].concat(sections.map(function (s) {
      return '\n' + s.title + '\n' + s.lines.map(function (l) { return '- ' + l; }).join('\n');
    })).join('\n');
  }

  S.report = { build: build, toText: toText };
})(window);
