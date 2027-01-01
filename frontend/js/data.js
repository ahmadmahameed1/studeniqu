/* STUDENIQU data: sample loading, export and import validation. Pure, no DOM. */
(function (root) {
  'use strict';

  var P = root.Studeniqu.planner;
  var Pr = root.Studeniqu.priority;
  var I = root.Studeniqu.i18n;
  function tr(key, values) { return I.t(key, values); }
  var STATUSES = ['todo', 'doing', 'done'];
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  /* Turn sample data (relative dates, course ids) into app state, in the current language. */
  function fromSample(sample, todayISO) {
    var courseName = {};
    sample.courses.forEach(function (c) { courseName[c.id] = c.name; });
    return {
      tasks: sample.tasks.map(function (t) {
        return Pr.set({
          id: t.id,
          title: tr(t.title),
          course: courseName[t.courseId] ? tr(courseName[t.courseId]) : '',
          due: P.addDays(todayISO, t.dueInDays),
          estHours: t.estHours,
          status: t.status,
          subtasks: t.subtasks.map(function (s) { return { title: tr(s.title), done: !!s.done }; })
        }, t.priority);
      }),
      availability: Object.assign({}, sample.availability),
      approvedPlan: null,
      planningSessions: []
    };
  }

  /*
   * The sample tasks follow the language. Changes, in place, only texts of sample tasks (id "sample-N") that are still
   * exactly as they were loaded, in any language. Tasks the student wrote or edited are never changed.
   */
  function relabelSample(state, sample) {
    var known = {};
    var learn = function (he) {
      var now = tr(he), current = I.lang();
      Object.keys(I.LANGS).forEach(function (code) { I.use(code); known[tr(he)] = now; });
      I.use(current);
    };
    sample.courses.forEach(function (c) { learn(c.name); });
    sample.tasks.forEach(function (t) { learn(t.title); t.subtasks.forEach(function (s) { learn(s.title); }); });
    var fix = function (o) {
      ['title', 'course'].forEach(function (k) { if (Object.prototype.hasOwnProperty.call(known, o[k])) o[k] = known[o[k]]; });
    };
    var ours = function (id) { return /^sample-\d+$/.test(id); };
    state.tasks.forEach(function (t) {
      if (!ours(t.id)) return;
      fix(t);
      (t.subtasks || []).forEach(fix);
    });
    ((state.approvedPlan && state.approvedPlan.days) || []).forEach(function (d) {
      (d.sessions || []).forEach(function (s) { if (ours(s.taskId)) fix(s); });
    });
  }

  function toExport(state) {
    return {
      app: 'studeniqu',
      version: 1,
      exportedAt: new Date().toISOString(),
      availability: state.availability,
      tasks: state.tasks,
      approvedPlan: state.approvedPlan || null,
      planningSessions: state.planningSessions || []
    };
  }

  /* Keep only valid planning-time records; older files without the field give []. */
  function cleanSessions(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(function (s) {
      return s && typeof s === 'object' && typeof s.seconds === 'number' && s.seconds >= 0 && s.seconds <= 86400;
    }).map(function (s) {
      return {
        approvedAt: str(s.approvedAt, 40),
        mode: s.mode === 'day' ? 'day' : 'week',
        seconds: Math.round(s.seconds),
        changes: s.changes >= 0 ? Math.floor(s.changes) : 0
      };
    });
  }

  function fail(msg) { throw new Error(msg); }

  function str(v, max) { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }

  /* Validate an imported file (see data/schema.json). Returns clean state or throws with a message for the student. */
  function parseImport(obj) {
    if (!obj || typeof obj !== 'object' || obj.app !== 'studeniqu') fail(tr('הקובץ אינו קובץ נתונים של STUDENIQU.'));
    if (obj.version !== 1) fail(tr('גרסת הקובץ אינה נתמכת.'));
    if (!Array.isArray(obj.tasks)) fail(tr('בקובץ חסרה רשימת משימות.'));

    var seen = {};
    var tasks = obj.tasks.map(function (t, i) {
      var n = i + 1;
      if (!t || typeof t !== 'object') fail(tr('משימה {n} אינה תקינה.', { n: n }));
      var title = str(t.title, 120);
      if (!title) fail(tr('למשימה {n} אין כותרת.', { n: n }));
      if (typeof t.due !== 'string' || !DATE_RE.test(t.due)) fail(tr('למשימה "{title}" אין מועד הגשה תקין.', { title: title }));
      var id = str(t.id, 64) || ('import-' + n);
      if (seen[id]) id = id + '-' + n;
      seen[id] = true;
      var est = t.estHours == null || t.estHours === '' ? null : Number(t.estHours);
      if (est !== null && !(est >= 0 && est <= 200)) fail(tr('למשימה "{title}" יש משך לא תקין.', { title: title }));
      return Pr.set({
        id: id,
        title: title,
        course: str(t.course, 80),
        due: t.due,
        estHours: est,
        status: STATUSES.indexOf(t.status) !== -1 ? t.status : 'todo',
        subtasks: (Array.isArray(t.subtasks) ? t.subtasks : [])
          .filter(function (s) { return s && str(s.title, 120); })
          .map(function (s) { return { title: str(s.title, 120), done: s.done === true }; })
      }, t.priority);
    });

    var availability = {};
    for (var d = 0; d < 7; d++) {
      var v = obj.availability ? Number(obj.availability[d]) : 0;
      availability[d] = v >= 0 && v <= 24 ? v : 0;
    }

    var plan = obj.approvedPlan;
    var approvedPlan = plan && typeof plan === 'object' && Array.isArray(plan.days) ? plan : null;

    return { tasks: tasks, availability: availability, approvedPlan: approvedPlan, planningSessions: cleanSessions(obj.planningSessions) };
  }

  root.Studeniqu.data = { fromSample: fromSample, relabelSample: relabelSample, toExport: toExport, parseImport: parseImport };
})(window);
