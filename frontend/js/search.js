/* STUDENIQU search: filter tasks by title, course or subtask, by course and by status, and sort them. Pure, no DOM. */
(function (root) {
  'use strict';

  function tr(key, values) { return root.Studeniqu.i18n.t(key, values); }

  function normalize(text) {
    return String(text || '').trim().toLowerCase();
  }

  /*
   * Returns the tasks whose title, course or one of its subtasks contains the query.
   * An empty query returns all tasks. The input array is not changed.
   */
  function filterTasks(tasks, query) {
    var q = normalize(query);
    if (!q) return tasks.slice();
    return tasks.filter(function (t) {
      return normalize(t.title).indexOf(q) !== -1 || normalize(t.course).indexOf(q) !== -1 ||
        (t.subtasks || []).some(function (s) { return normalize(s.title).indexOf(q) !== -1; });
    });
  }

  /*
   * Splits text into parts for highlighting: [{ text, hit }], where hit marks each match of the query.
   * The parts joined together are always the original text.
   */
  function matchParts(text, query) {
    var full = String(text || '');
    var low = full.toLowerCase();
    var q = normalize(query);
    // A few letters change length in lower case; positions would be wrong, so do not highlight.
    if (!q || low.length !== full.length) return full ? [{ text: full, hit: false }] : [];
    var parts = [], from = 0, at;
    while ((at = low.indexOf(q, from)) !== -1) {
      if (at > from) parts.push({ text: full.slice(from, at), hit: false });
      parts.push({ text: full.slice(at, at + q.length), hit: true });
      from = at + q.length;
    }
    if (from < full.length) parts.push({ text: full.slice(from), hit: false });
    return parts;
  }

  /* Filter value of a task's course. The prefix keeps a course named "all" or "none" apart from those values. */
  function courseKey(task) {
    var name = normalize(task.course);
    return name ? 'c:' + name : 'none';
  }

  /*
   * Options of the course filter: [{ value, label, count }]. "all" first, then the courses by name,
   * then "none" when some task has no course. Courses come from all tasks; counts come from the
   * matching ones (after the search), so a course never disappears while typing.
   */
  function courseOptions(tasks, matching) {
    var byKey = {};
    var counts = {};
    tasks.forEach(function (t) {
      var k = courseKey(t);
      if (k !== 'none' && !byKey[k]) byKey[k] = { value: k, label: String(t.course).trim() };
    });
    matching.forEach(function (t) { var k = courseKey(t); counts[k] = (counts[k] || 0) + 1; });
    var list = Object.keys(byKey).map(function (k) { return byKey[k]; })
      .sort(function (a, b) { return compareText(a.label, b.label); });
    if (tasks.some(function (t) { return courseKey(t) === 'none'; })) list.push({ value: 'none', label: tr('ללא קורס') });
    list.forEach(function (o) { o.count = counts[o.value] || 0; });
    return [{ value: 'all', label: tr('כל הקורסים'), count: matching.length }].concat(list);
  }

  /* Returns the tasks of one course. "all" returns every task. The input array is not changed. */
  function filterByCourse(tasks, value) {
    return tasks.filter(function (t) { return value === 'all' || courseKey(t) === value; });
  }

  /* Returns the tasks with one priority level. "all" returns every task. The input array is not changed. */
  function filterByPriority(tasks, value) {
    return tasks.filter(function (t) { return value === 'all' || root.Studeniqu.priority.of(t) === value; });
  }

  /* Options of the priority filter: [{ value, label, count }], "all" first and then high, normal, low. */
  function priorityOptions(tasks) {
    return [{ value: 'all', label: tr('כל העדיפויות'), count: tasks.length }].concat(root.Studeniqu.priority.LEVELS.map(function (l) {
      return { value: l.value, label: tr(l.label), count: filterByPriority(tasks, l.value).length };
    }));
  }

  /* Status filters, in the order they are shown. "overdue" is any open task past its due date. */
  var STATUS_FILTERS = [
    { value: 'all', label: 'הכול' },
    { value: 'todo', label: 'לביצוע' },
    { value: 'doing', label: 'בתהליך' },
    { value: 'done', label: 'הושלם' },
    { value: 'overdue', label: 'באיחור' }
  ];

  /* Same rule as planner.isOverdue: not done, has a due date, and the date is before today. */
  function isOverdue(task, todayISO) {
    return task.status !== 'done' && !!task.due && task.due < todayISO;
  }

  function matchesStatus(task, status, todayISO) {
    if (status === 'overdue') return isOverdue(task, todayISO);
    if (status === 'todo' || status === 'doing' || status === 'done') return task.status === status;
    return true; // 'all' or an unknown value
  }

  /* Returns the tasks that match the status filter. The input array is not changed. */
  function filterByStatus(tasks, status, todayISO) {
    return tasks.filter(function (t) { return matchesStatus(t, status, todayISO); });
  }

  /* How many tasks each status filter would show: { all, todo, doing, done, overdue }. */
  function statusCounts(tasks, todayISO) {
    var counts = {};
    STATUS_FILTERS.forEach(function (f) {
      counts[f.value] = filterByStatus(tasks, f.value, todayISO).length;
    });
    return counts;
  }

  /* Line for screen readers and the list header, e.g. "מוצגות 2 מתוך 5 משימות". */
  function resultText(shown, total) {
    if (total === 0) return '';
    if (shown === total) return total === 1 ? tr('מוצגת משימה אחת') : tr('מוצגות כל {n} המשימות', { n: total });
    return tr('מוצגות {shown} מתוך {n} משימות', { shown: shown, n: total });
  }

  /* Sort orders for the task list, in the order they are shown. "smart" is the original order. */
  var SORT_OPTIONS = [
    { value: 'smart', label: 'חכם (באיחור קודם, ואז לפי מועד)' },
    { value: 'due', label: 'מועד הגשה' },
    { value: 'course', label: 'קורס' },
    { value: 'priority', label: 'עדיפות' },
    { value: 'title', label: 'שם המשימה' },
    { value: 'hours', label: 'שעות שנותרו' }
  ];

  /* The order each sort shows: [normal, reversed]. "smart" has one order only. */
  var SORT_ORDERS = {
    due: ['מהמוקדם למאוחר', 'מהמאוחר למוקדם'],
    course: ['לפי האלף-בית', 'בסדר אלף-בית הפוך'],
    priority: ['מהגבוהה לנמוכה', 'מהנמוכה לגבוהה'],
    title: ['לפי האלף-בית', 'בסדר אלף-בית הפוך'],
    hours: ['מהרבה למעט', 'ממעט להרבה']
  };

  /* Text of the current order, or '' when the sort cannot be reversed. */
  function sortOrderText(by, reversed) {
    return SORT_ORDERS[by] ? tr(SORT_ORDERS[by][reversed ? 1 : 0]) : '';
  }

  function compareText(a, b) {
    return String(a || '').localeCompare(String(b || ''), root.Studeniqu.i18n.lang());
  }

  /* Due dates are ISO strings; a task without a due date goes after the dated ones. */
  function compareDue(a, b) {
    if (!a.due !== !b.due) return a.due ? -1 : 1;
    return a.due < b.due ? -1 : a.due > b.due ? 1 : 0;
  }

  /*
   * Returns a sorted copy of the tasks. Done tasks always go last. Ties are broken by due date,
   * then by title, so the order is always the same. hoursFn(task) gives the hours left (for "hours");
   * without it the estimate is used. An unknown sort value falls back to "smart".
   * "reversed" flips the chosen order only: done tasks and tasks without a due date (or a course)
   * stay last, and "smart" does not change.
   */
  function sortTasks(tasks, by, todayISO, hoursFn, reversed) {
    var sign = reversed ? -1 : 1;
    var hours = hoursFn || function (t) { return t.estHours > 0 ? t.estHours : 0; };
    return tasks.slice().sort(function (a, b) {
      var ad = a.status === 'done', bd = b.status === 'done';
      if (ad !== bd) return ad ? 1 : -1;
      var c = 0;
      if (by === 'course') {
        if (!a.course !== !b.course) return a.course ? -1 : 1; // tasks without a course go last
        c = sign * compareText(a.course, b.course);
      } else if (by === 'priority') {
        c = sign * (root.Studeniqu.priority.rank(a) - root.Studeniqu.priority.rank(b));
      } else if (by === 'title') {
        c = sign * compareText(a.title, b.title);
      } else if (by === 'hours') {
        c = sign * (hours(b) - hours(a));
      } else if (by === 'due') {
        c = a.due && b.due ? sign * compareDue(a, b) : 0; // a missing date is handled below
      } else {
        var ao = isOverdue(a, todayISO), bo = isOverdue(b, todayISO);
        if (ao !== bo) return ao ? -1 : 1;
      }
      return c || compareDue(a, b) || compareText(a.title, b.title);
    });
  }

  root.Studeniqu = root.Studeniqu || {};
  root.Studeniqu.search = {
    filterTasks: filterTasks,
    matchParts: matchParts,
    courseOptions: courseOptions,
    filterByCourse: filterByCourse,
    filterByPriority: filterByPriority,
    priorityOptions: priorityOptions,
    STATUS_FILTERS: STATUS_FILTERS,
    filterByStatus: filterByStatus,
    statusCounts: statusCounts,
    resultText: resultText,
    SORT_OPTIONS: SORT_OPTIONS,
    sortOrderText: sortOrderText,
    sortTasks: sortTasks
  };
})(window);
