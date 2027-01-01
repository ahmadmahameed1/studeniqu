/*
 * STUDENIQU monthly calendar (experimental): tasks by due date, and study hours from the approved plan.
 * Pure, no DOM. Months are 'YYYY-MM' strings; weeks start on Sunday. It only shows data and changes nothing.
 */
(function (root) {
  'use strict';

  var P = root.Studeniqu.planner;
  function tr(key, values) { return root.Studeniqu.i18n.t(key, values); }

  var MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  var DAY_LETTERS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

  function monthOf(iso) { return iso.slice(0, 7); }

  /* The month n months after (or before, when negative) the given one. */
  function shiftMonth(month, n) {
    return monthOf(P.toISO(new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + n, 1)));
  }

  /* For example "ינואר 2027". */
  function monthTitle(month) { return tr(MONTHS[Number(month.slice(5)) - 1]) + ' ' + month.slice(0, 4); }

  /*
   * One day: { date, day, isToday, tasks, study, hours }.
   * tasks: due on this day, open ones first. study: what the approved plan has for this day (see planner.todaySessions).
   */
  function dayInfo(date, tasks, plan, todayISO) {
    var study = P.todaySessions(plan, tasks, date);
    var due = tasks.filter(function (t) { return t.due === date; });
    return {
      date: date,
      day: Number(date.slice(8)),
      isToday: date === todayISO,
      tasks: due.filter(function (t) { return t.status !== 'done'; }).concat(due.filter(function (t) { return t.status === 'done'; })),
      study: study,
      hours: Math.round(study.reduce(function (sum, s) { return sum + s.hours; }, 0) * 100) / 100
    };
  }

  /* The weeks of a month: arrays of 7 days, with null for days of the previous or next month. */
  function monthGrid(month, tasks, plan, todayISO) {
    var weeks = [];
    var week = [];
    for (var i = P.weekday(month + '-01'); i > 0; i--) week.push(null);
    for (var date = month + '-01'; monthOf(date) === month; date = P.addDays(date, 1)) {
      week.push(dayInfo(date, tasks, plan, todayISO));
      if (week.length === 7) { weeks.push(week); week = []; }
    }
    if (week.length) {
      while (week.length < 7) week.push(null);
      weeks.push(week);
    }
    return weeks;
  }

  /* A day with something to show can be opened. */
  function hasItems(info) { return info.tasks.length > 0 || info.study.length > 0; }

  /* Everything in a day as one line, for screen readers. dateText is the full date. */
  function dayLabel(info, dateText) {
    var parts = [dateText];
    if (info.isToday) parts.push(tr('היום'));
    if (info.tasks.length) parts.push(tr('להגשה: {list}', { list: info.tasks.map(function (t) { return t.title; }).join(', ') }));
    if (info.hours) parts.push(tr('למידה: {n} ש׳', { n: info.hours }));
    return parts.join(' · ');
  }

  root.Studeniqu = root.Studeniqu || {};
  root.Studeniqu.calendar = {
    DAY_LETTERS: DAY_LETTERS,
    monthOf: monthOf,
    shiftMonth: shiftMonth,
    monthTitle: monthTitle,
    dayInfo: dayInfo,
    monthGrid: monthGrid,
    hasItems: hasItems,
    dayLabel: dayLabel
  };
})(window);
