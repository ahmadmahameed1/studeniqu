/* STUDENIQU smart notifications (stage 1: in the site only, no external service). No DOM access.
   Notifications are computed from the student's real tasks every time they change:
   exams and deadlines that are getting close, tasks due today and overdue tasks.
   The student chooses which reminders to get and how many days before.
   An exam is recognized by its title (e.g. "מבחן", "בוחן"), since tasks have no type field. */
(function (root) {
  'use strict';
  var S = root.Studeniqu = root.Studeniqu || {};
  function tr(key, values) { return S.i18n.t(key, values); }

  var DAY_CHOICES = [1, 2, 3, 7, 14];
  var DEFAULTS = { exams: true, examDays: [1, 3, 7], deadlines: true, deadlineDays: [1, 3], dueToday: true, overdue: true };
  /* Whole words only, so "מועד אחרון" is not "מועד א". Preparing for an exam ("תרגיל הכנה למבחן") and a "final project" are not exams. */
  var EXAM_RE = /(^|[^א-ת])[הב]?(מבחן|מבחנים|מבחני|בוחן|בחינה|בחינת|בחינות|מועד [אבג])(?![א-ת])/;
  var EXAM_EN_RE = /\b(exams?|quiz|midterms?|finals?(?!\s+(project|paper|report|assignment|essay|presentation|submission)))\b/i;
  var EXAM_AR_RE = /(^|[^\u0621-\u064A])(ال)?(امتحان|امتحانات|اختبار|اختبارات|كويز|بجروت)(?![\u0621-\u064A])/;
  var PREP_RE = /הכנה|הכנות|להתכונן|לקראת|חזרה|ללמוד|\b(prep\w*|study|practice|review)\b|تحضير|استعداد|مراجعة|دراسة/i;

  function isExam(task) {
    var title = task.title || '';
    return !PREP_RE.test(title) && (EXAM_RE.test(title) || EXAM_EN_RE.test(title) || EXAM_AR_RE.test(title));
  }

  /* Fills in missing or invalid preferences with the defaults. */
  function normalizePrefs(p) {
    p = p || {};
    function days(list, fallback) {
      if (!Array.isArray(list)) return fallback.slice();
      var out = list.filter(function (d) { return DAY_CHOICES.indexOf(d) >= 0; });
      out.sort(function (a, b) { return a - b; });
      return out.filter(function (d, i) { return out.indexOf(d) === i; });
    }
    function bool(v, fallback) { return typeof v === 'boolean' ? v : fallback; }
    return {
      exams: bool(p.exams, DEFAULTS.exams),
      examDays: days(p.examDays, DEFAULTS.examDays),
      deadlines: bool(p.deadlines, DEFAULTS.deadlines),
      deadlineDays: days(p.deadlineDays, DEFAULTS.deadlineDays),
      dueToday: bool(p.dueToday, DEFAULTS.dueToday),
      overdue: bool(p.overdue, DEFAULTS.overdue)
    };
  }

  function daysBetween(fromIso, toIso) {
    var a = Date.UTC(+fromIso.slice(0, 4), +fromIso.slice(5, 7) - 1, +fromIso.slice(8, 10));
    var b = Date.UTC(+toIso.slice(0, 4), +toIso.slice(5, 7) - 1, +toIso.slice(8, 10));
    return Math.round((b - a) / 86400000);
  }

  function inDays(d) {
    if (d === 1) return tr('מחר');
    if (d === 2) return tr('בעוד יומיים');
    return tr('בעוד {n} ימים', { n: d });
  }

  function ago(d) { return d === 1 ? tr('אתמול') : d === 2 ? tr('שלשום') : tr('לפני {n} ימים', { n: d }); }

  /* Exams that are not over, closest first: { task, days, when, hours }. hours: study left by the task's estimate (0 = unknown). */
  function upcomingExams(tasks, today) {
    return (tasks || []).filter(function (t) {
      return t && t.status !== 'done' && !!t.due && t.due >= today && isExam(t);
    }).map(function (t) {
      var d = daysBetween(today, t.due);
      return { task: t, days: d, when: d === 0 ? tr('היום') : inDays(d), hours: S.planner.remainingHours(t) };
    }).sort(function (a, b) { return a.days - b.days || a.task.title.localeCompare(b.task.title); });
  }

  function label(task) { return S.i18n.iso('"' + task.title + '"' + (task.course ? ' (' + task.course + ')' : '')); }

  /* The notifications for today, most urgent first. Each id includes the task, its due date and the reminder step,
     so a reminder that was read does not come back, but the next step (e.g. "מחר" after "בעוד 3 ימים") does. */
  function build(tasks, prefs, today) {
    prefs = normalizePrefs(prefs);
    var out = [];
    (tasks || []).forEach(function (t) {
      if (!t || t.status === 'done' || !t.due) return;
      var d = daysBetween(today, t.due);
      var exam = isExam(t);
      var base = t.id + ':' + t.due + ':';
      if (d < 0) {
        if (!prefs.overdue) return;
        out.push({ id: base + 'overdue', taskId: t.id, kind: 'overdue', days: d, due: t.due,
          text: exam ? tr('המבחן {task} היה {when}. אפשר לסמן את המשימה כ"הושלם".', { task: label(t), when: ago(-d) }) :
            tr('המועד של {task} עבר {when}. עוד אפשר להשלים, ו"תכנון מחדש מהיום" ימצא לזה זמן.', { task: label(t), when: ago(-d) }) });
      } else if (d === 0) {
        if (!prefs.dueToday) return;
        out.push({ id: base + 'today', taskId: t.id, kind: 'today', days: 0, due: t.due,
          text: exam ? tr('המבחן {task} היום. בהצלחה!', { task: label(t) }) : tr('ההגשה של {task} היום. כמעט שם!', { task: label(t) }) });
      } else {
        var on = exam ? prefs.exams : prefs.deadlines;
        var steps = exam ? prefs.examDays : prefs.deadlineDays;
        var step = steps.filter(function (s) { return d <= s; })[0];
        if (!on || step === undefined) return;
        out.push({ id: base + (exam ? 'exam' : 'deadline') + ':' + step, taskId: t.id, kind: exam ? 'exam' : 'deadline',
          days: d, due: t.due,
          text: tr(exam ? 'מבחן {when}: {task}.' : 'הגשה {when}: {task}.', { when: inDays(d), task: label(t) }) });
      }
    });
    out.sort(function (a, b) { return a.days - b.days || (a.id < b.id ? -1 : 1); });
    return out;
  }

  function unreadCount(list, read) {
    return list.filter(function (n) { return !(read && read[n.id]); }).length;
  }

  /* A new read map with these ids marked, keeping only ids that are still shown (so storage stays small). */
  function markRead(read, ids, list) {
    var next = {};
    var live = {};
    list.forEach(function (n) { live[n.id] = true; });
    Object.keys(read || {}).forEach(function (id) { if (live[id]) next[id] = true; });
    ids.forEach(function (id) { if (live[id]) next[id] = true; });
    return next;
  }

  /* Snoozed notifications: { id: first day it shows again }. Invalid entries are dropped. */
  function cleanSnoozed(map) {
    var next = {};
    if (!map || typeof map !== 'object') return next;
    Object.keys(map).forEach(function (id) { if (/^\d{4}-\d{2}-\d{2}$/.test(map[id])) next[id] = map[id]; });
    return next;
  }

  /* A new map with this id hidden until tomorrow. Entries that are over are dropped, so storage stays small. */
  function snooze(map, id, today) {
    var clean = cleanSnoozed(map), next = {};
    Object.keys(clean).forEach(function (k) { if (clean[k] > today) next[k] = clean[k]; });
    next[id] = S.planner.addDays(today, 1);
    return next;
  }

  /* The notifications that are not snoozed today. */
  function awake(list, map, today) {
    var clean = cleanSnoozed(map);
    return list.filter(function (n) { return !(clean[n.id] > today); });
  }

  /* On the due day itself there is no "tomorrow" to wait for. */
  function canSnooze(n) { return n.kind !== 'today'; }

  /* Text for the bell button, read by screen readers. */
  function bellLabel(count) {
    if (!count) return tr('התראות, אין התראות חדשות');
    return count === 1 ? tr('התראות, התראה אחת שלא נקראה') : tr('התראות, {n} התראות שלא נקראו', { n: count });
  }

  S.notify = {
    DAY_CHOICES: DAY_CHOICES,
    DEFAULTS: DEFAULTS,
    isExam: isExam,
    upcomingExams: upcomingExams,
    normalizePrefs: normalizePrefs,
    build: build,
    unreadCount: unreadCount,
    markRead: markRead,
    cleanSnoozed: cleanSnoozed,
    snooze: snooze,
    awake: awake,
    canSnooze: canSnooze,
    bellLabel: bellLabel
  };
})(this);
