/* STUDENIQU undo for a deleted task: take a task out of the list and put it back where it was. Pure, no DOM. */
(function (root) {
  'use strict';
  var S = root.Studeniqu = root.Studeniqu || {};

  /* { tasks, removed: { task, index } }; removed is null when the task is not in the list. */
  function remove(tasks, id) {
    var removed = null;
    var rest = tasks.filter(function (t, i) {
      if (t.id !== id || removed) return true;
      removed = { task: t, index: i };
      return false;
    });
    return { tasks: rest, removed: removed };
  }

  /* The list with the task back in its place, or at the end when the list is shorter now. Never adds it twice. */
  function restore(tasks, removed) {
    if (!removed || tasks.some(function (t) { return t.id === removed.task.id; })) return tasks;
    var next = tasks.slice();
    next.splice(Math.min(removed.index, next.length), 0, removed.task);
    return next;
  }

  S.undo = { remove: remove, restore: restore };
})(window);
