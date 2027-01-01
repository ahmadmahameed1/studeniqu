/*
 * STUDENIQU task priority (experimental): high, normal or low, chosen by the student. Pure, no DOM.
 * A normal task has no "priority" field. The API and the database do not have the field yet, so app.js
 * keeps the choices in this browser (toMap / applyMap). They do not change the plan.
 */
(function (root) {
  'use strict';

  var LEVELS = [
    { value: 'high', label: 'עדיפות גבוהה' },
    { value: 'normal', label: 'עדיפות רגילה' },
    { value: 'low', label: 'עדיפות נמוכה' }
  ];

  /* A valid level; anything else is "normal". */
  function clean(value) { return value === 'high' || value === 'low' ? value : 'normal'; }

  function of(task) { return clean(task.priority); }

  /* Sets the level on the task, in place. */
  function set(task, value) {
    var level = clean(value);
    if (level === 'normal') delete task.priority;
    else task.priority = level;
    return task;
  }

  /* 0 = high, 1 = normal, 2 = low. */
  function rank(task) { return { high: 0, normal: 1, low: 2 }[of(task)]; }

  /* { taskId: 'high' | 'low' } for the tasks that are not normal. */
  function toMap(tasks) {
    var map = {};
    tasks.forEach(function (t) { if (of(t) !== 'normal') map[t.id] = of(t); });
    return map;
  }

  /* Puts stored levels back on the tasks, in place. A level already on a task is kept. */
  function applyMap(tasks, map) {
    if (!map || typeof map !== 'object') return;
    tasks.forEach(function (t) {
      if (!t.priority && Object.prototype.hasOwnProperty.call(map, t.id)) set(t, map[t.id]);
    });
  }

  root.Studeniqu = root.Studeniqu || {};
  root.Studeniqu.priority = { LEVELS: LEVELS, clean: clean, of: of, set: set, rank: rank, toMap: toMap, applyMap: applyMap };
})(window);
