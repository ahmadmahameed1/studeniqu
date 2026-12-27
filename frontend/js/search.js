/* STUDENIQU search: filter tasks by title or course, and by status. Pure, no DOM. */
(function (root) {
  'use strict';

  function normalize(text) {
    return String(text || '').trim().toLowerCase();
  }

  /*
   * Returns the tasks whose title or course contains the query.
   * An empty query returns all tasks. The input array is not changed.
   */
  function filterTasks(tasks, query) {
    var q = normalize(query);
    if (!q) return tasks.slice();
    return tasks.filter(function (t) {
      return normalize(t.title).indexOf(q) !== -1 || normalize(t.course).indexOf(q) !== -1;
    });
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

  /* Hebrew line for screen readers and the list header, e.g. "מוצגות 2 מתוך 5 משימות". */
  function resultText(shown, total) {
    if (total === 0) return '';
    if (shown === total) return total === 1 ? 'מוצגת משימה אחת' : 'מוצגות כל ' + total + ' המשימות';
    return 'מוצגות ' + shown + ' מתוך ' + total + ' משימות';
  }

  root.Studeniqu = root.Studeniqu || {};
  root.Studeniqu.search = {
    filterTasks: filterTasks,
    STATUS_FILTERS: STATUS_FILTERS,
    filterByStatus: filterByStatus,
    statusCounts: statusCounts,
    resultText: resultText
  };
})(window);
