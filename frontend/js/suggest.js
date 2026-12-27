/* AI help with one task: hours and steps the student checks before anything is saved. Pure, no DOM. */
(function (root) {
  'use strict';

  var MAX_SUBTASKS = 50; // same as backend/src/app.ts

  function tr(key, values) { return root.Studeniqu.i18n.t(key, values); }

  /* The answer as an editable draft. Hours the student already wrote stay unless they choose to replace them. */
  function toDraft(task, answer) {
    return {
      hours: answer.estHours == null ? '' : String(answer.estHours),
      useHours: answer.estHours != null && !(task.estHours > 0),
      steps: (answer.subtasks || []).map(function (t) { return { title: t, selected: true }; }),
      reason: answer.reason || ''
    };
  }

  function isEmpty(draft) { return draft.hours === '' && !draft.steps.length; }

  /* { estHours, subtasks } for the task, or { error } when the draft can't be used. The task itself is not changed. */
  function apply(task, draft) {
    var picked = draft.steps.filter(function (s) { return s.selected && s.title.trim(); });
    if (!draft.useHours && !picked.length) return { error: tr('סמנו לפחות דבר אחד להוספה.') };
    var hours = Number(draft.hours);
    if (draft.useHours && !(hours > 0 && hours <= 200)) return { error: tr('כתבו מספר שעות בין 0.5 ל-200.') };
    var subs = (task.subtasks || []).concat(picked.map(function (s) { return { title: s.title.trim(), done: false }; }));
    if (subs.length > MAX_SUBTASKS) return { error: tr('אפשר לשמור עד {n} תתי-משימות. סמנו פחות.', { n: MAX_SUBTASKS }) };
    return { estHours: draft.useHours ? hours : task.estHours, subtasks: subs };
  }

  function errorText(status) {
    return status === 429 ? tr('הגעת למספר ההצעות להיום. אפשר למלא שעות ותתי-משימות ידנית.') :
      tr('אין הצעה כרגע. אפשר לנסות שוב בעוד כמה דקות, או למלא ידנית.');
  }

  root.Studeniqu = root.Studeniqu || {};
  root.Studeniqu.suggest = { toDraft: toDraft, isEmpty: isEmpty, apply: apply, errorText: errorText };
})(window);
