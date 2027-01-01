/* STUDENIQU personal weekly goal: how many tasks the student wants to finish this week. Pure, no DOM.
   The count of finished tasks comes from achievements.js (weekProgress). Positive only: nothing is said about a missed goal. */
(function (root) {
  'use strict';
  var S = root.Studeniqu = root.Studeniqu || {};
  function tr(key, values) { return S.i18n.t(key, values); }

  var MAX = 50;

  /* { target, metWeek } from stored data; target 0 = no goal. metWeek: the week whose goal was already celebrated. */
  function clean(data) {
    var d = data && typeof data === 'object' ? data : {};
    var n = Math.floor(Number(d.target));
    return { target: n > 0 ? Math.min(MAX, n) : 0, metWeek: typeof d.metWeek === 'string' ? d.metWeek : '' };
  }

  /* { percent, met, line } for `done` tasks finished this week. */
  function progress(target, done) {
    if (!target) return { percent: 0, met: false, line: tr('אפשר לבחור יעד קטן. גם משימה אחת בשבוע היא התחלה.') };
    var left = target - done;
    return {
      percent: Math.min(100, Math.round(done / target * 100)),
      met: left <= 0,
      line: left <= 0 ? tr('הגעת ליעד שלך: {done} מתוך {n}. כל הכבוד!', { done: done, n: target }) :
        left === 1 ? tr('{done} מתוך {n}. עוד משימה אחת ליעד.', { done: done, n: target }) :
          tr('{done} מתוך {n} משימות ליעד שלך.', { done: done, n: target })
    };
  }

  /* A goal the student sets when it is already reached is not celebrated as new. */
  function setTarget(target, done, weekStart) {
    var goal = clean({ target: target });
    if (goal.target && done >= goal.target) goal.metWeek = weekStart;
    return goal;
  }

  /* { goal, celebrate }: celebrate once a week, when the goal is reached. */
  function check(goal, done, weekStart) {
    var fresh = goal.target > 0 && done >= goal.target && goal.metWeek !== weekStart;
    return { goal: fresh ? { target: goal.target, metWeek: weekStart } : goal, celebrate: fresh };
  }

  S.goal = { MAX: MAX, clean: clean, progress: progress, setTarget: setTarget, check: check };
})(window);
