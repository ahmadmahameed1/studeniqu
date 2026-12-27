/* STUDENIQU planner: pure functions, no DOM access. */
(function (root) {
  'use strict';

  var DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  var MAX_SESSION_HOURS = 2;

  function tr(key, values) { return root.Studeniqu.i18n.t(key, values); }

  /* The weekday (0 = Sunday) in the current language. */
  function dayName(wd) { return tr(DAY_NAMES[wd]); }

  function pad(n) { return n < 10 ? '0' + n : String(n); }

  function toISO(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  function parseISO(iso) {
    var p = iso.split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }

  function addDays(iso, n) {
    var d = parseISO(iso);
    d.setDate(d.getDate() + n);
    return toISO(d);
  }

  function weekday(iso) { return parseISO(iso).getDay(); }

  function round(n) { return Math.round(n * 100) / 100; }

  /* Hours still needed for a task, reduced by completed subtasks. */
  function remainingHours(task) {
    if (task.status === 'done' || !(task.estHours > 0)) return 0;
    var subs = task.subtasks || [];
    if (!subs.length) return task.estHours;
    var open = subs.filter(function (s) { return !s.done; }).length;
    return round(task.estHours * open / subs.length);
  }

  function isOverdue(task, todayISO) {
    return task.status !== 'done' && !!task.due && task.due < todayISO;
  }

  /* Total free study hours in a week (days 0-6). Missing or invalid values count as 0. */
  function weeklyHours(availability) {
    var sum = 0;
    for (var wd = 0; wd < 7; wd++) {
      var v = Number((availability || {})[wd]);
      if (v > 0) sum += v;
    }
    return round(sum);
  }

  /*
   * Hours of work left on open tasks due in the next 7 days (today + 6), overdue tasks included.
   * Tasks without a due date or an estimate are not counted.
   */
  function weekLoad(tasks, todayISO) {
    var last = addDays(todayISO, 6);
    var sum = 0;
    (tasks || []).forEach(function (t) {
      if (t.status === 'done' || !t.due || t.due > last) return;
      sum += remainingHours(t);
    });
    return round(sum);
  }

  /* Line comparing the week's work with the free hours. Empty when there is no work. */
  function loadText(freeHours, loadHours) {
    if (!(loadHours > 0)) return '';
    return tr('עבודה שנותרה למשימות של 7 הימים הקרובים: {n} שעות.', { n: loadHours }) + ' ' + (loadHours <= freeHours ?
      tr('יש מספיק שעות פנויות.') : tr('חסרות {n} שעות פנויות.', { n: round(loadHours - freeHours) }));
  }

  /* Whole days from todayISO to iso (negative when iso is in the past). */
  function daysUntil(iso, todayISO) {
    return Math.round((parseISO(iso) - parseISO(todayISO)) / 86400000);
  }

  /* Short countdown to a task's due date, or '' when not relevant. */
  function dueLabel(task, todayISO) {
    if (task.status === 'done' || !task.due) return '';
    var n = daysUntil(task.due, todayISO);
    if (n === 0) return tr('היום');
    if (n === 1) return tr('מחר');
    if (n > 1) return tr('בעוד {n} ימים', { n: n });
    return n === -1 ? tr('באיחור של יום') : tr('באיחור של {n} ימים', { n: -n });
  }

  function defaultOptions() {
    return {
      mode: 'week', excludedDays: [], maxPerDay: null, extraHours: {},
      dayLimits: {}, priorityTasks: [], skippedTasks: []
    };
  }

  /*
   * Build a proposed plan.
   * tasks: [{id, title, course, due:'YYYY-MM-DD', estHours, status, subtasks:[{title, done}]}]
   * availability: {0..6: hours} (0 = Sunday)
   * options: {mode:'day'|'week', excludedDays:[weekday], maxPerDay:number|null, extraHours:{weekday:hours},
   *           dayLimits:{weekday:hours}, priorityTasks:[taskId] (planned first), skippedTasks:[taskId] (left out)}
   */
  function buildPlan(tasks, availability, options, todayISO) {
    var opts = Object.assign(defaultOptions(), options || {});
    var horizon = opts.mode === 'day' ? 1 : 7;
    var lastDay = addDays(todayISO, horizon - 1);

    var days = [];
    for (var i = 0; i < horizon; i++) {
      var date = addDays(todayISO, i);
      var wd = weekday(date);
      var cap = Number(availability[wd]) || 0;
      if (opts.maxPerDay != null) cap = Math.min(cap, opts.maxPerDay);
      cap += Number(opts.extraHours[wd]) || 0;
      if (opts.dayLimits[wd] != null) cap = Math.min(cap, Number(opts.dayLimits[wd]) || 0);
      if (opts.excludedDays.indexOf(wd) !== -1) cap = 0;
      days.push({ date: date, weekday: wd, capacity: round(cap), free: round(cap), sessions: [] });
    }

    var isSkipped = function (t) { return opts.skippedTasks.indexOf(t.id) !== -1; };
    var rank = function (t) {
      var i = opts.priorityTasks.indexOf(t.id);
      return i === -1 ? opts.priorityTasks.length : i;
    };
    var notDone = tasks.filter(function (t) { return t.status !== 'done'; });
    var skipped = notDone.filter(isSkipped);
    var open = notDone.filter(function (t) { return !isSkipped(t); });
    var missingEstimate = open.filter(function (t) { return !(t.estHours > 0); });
    var plannable = open
      .filter(function (t) { return remainingHours(t) > 0; })
      .sort(function (a, b) {
        if (rank(a) !== rank(b)) return rank(a) - rank(b);
        var ao = isOverdue(a, todayISO), bo = isOverdue(b, todayISO);
        if (ao !== bo) return ao ? -1 : 1;
        var ad = a.due || '9999-12-31', bd = b.due || '9999-12-31';
        return ad < bd ? -1 : ad > bd ? 1 : 0;
      });

    var shortfall = [];
    plannable.forEach(function (task) {
      var left = remainingHours(task);
      var overdue = isOverdue(task, todayISO);
      days.forEach(function (day) {
        if (left <= 0) return;
        if (!overdue && task.due && day.date > task.due) return;
        while (left > 0 && day.free > 0) {
          var chunk = round(Math.min(left, day.free, MAX_SESSION_HOURS));
          day.sessions.push({ taskId: task.id, title: task.title, course: task.course || '', hours: chunk });
          day.free = round(day.free - chunk);
          left = round(left - chunk);
        }
      });
      var dueInHorizon = overdue || (task.due && task.due <= lastDay);
      if (left > 0 && dueInHorizon) {
        shortfall.push({ taskId: task.id, title: task.title, due: task.due, hours: left });
      }
    });

    var totalPlanned = round(days.reduce(function (sum, d) { return sum + (d.capacity - d.free); }, 0));
    return {
      mode: opts.mode,
      startDate: todayISO,
      options: opts,
      days: days,
      shortfall: shortfall,
      missingEstimate: missingEstimate.map(function (t) { return { taskId: t.id, title: t.title }; }),
      skipped: skipped.map(function (t) { return { taskId: t.id, title: t.title }; }),
      totalPlanned: totalPlanned
    };
  }

  /* Approved-plan sessions on past days whose task is still not done. */
  function missedSessions(plan, tasks, todayISO) {
    if (!plan) return [];
    var byId = {};
    tasks.forEach(function (t) { byId[t.id] = t; });
    var missed = [];
    plan.days.forEach(function (day) {
      if (day.date >= todayISO) return;
      day.sessions.forEach(function (s) {
        var t = byId[s.taskId];
        if (t && t.status !== 'done') missed.push({ date: day.date, taskId: s.taskId, title: s.title });
      });
    });
    return missed;
  }

  /*
   * What the approved plan has for today: one entry per task (sessions of the same task are added up),
   * in plan order, with the task's current title, course and status. Sessions of deleted tasks are skipped.
   */
  function todaySessions(plan, tasks, todayISO) {
    if (!plan || !plan.days) return [];
    var day = plan.days.filter(function (d) { return d.date === todayISO; })[0];
    if (!day) return [];
    var byId = {};
    (tasks || []).forEach(function (t) { byId[t.id] = t; });
    var list = [], seen = {};
    day.sessions.forEach(function (s) {
      var t = byId[s.taskId];
      if (!t) return;
      if (seen[s.taskId]) { seen[s.taskId].hours = round(seen[s.taskId].hours + s.hours); return; }
      seen[s.taskId] = { taskId: t.id, title: t.title, course: t.course || '', hours: s.hours, done: t.status === 'done' };
      list.push(seen[s.taskId]);
    });
    return list;
  }

  /* Line for the "today" card. */
  function todayText(hasPlan, list) {
    if (!hasPlan) return tr('עדיין אין תוכנית מאושרת. לחצו "הצע תוכנית" ואשרו אותה, ותראו כאן מה לומדים היום.');
    if (!list.length) return tr('אין להיום מקטעי למידה בתוכנית המאושרת.');
    var hours = round(list.reduce(function (s, x) { return s + x.hours; }, 0));
    var done = list.filter(function (x) { return x.done; }).length;
    var v = { hours: hours, n: list.length };
    var line = hours === 1 ?
      (v.n === 1 ? tr('היום מתוכננת שעה אחת למשימה אחת.') : tr('היום מתוכננת שעה אחת ל-{n} משימות.', v)) :
      (v.n === 1 ? tr('היום מתוכננות {hours} שעות למשימה אחת.', v) : tr('היום מתוכננות {hours} שעות ל-{n} משימות.', v));
    if (done === list.length) return line + ' ' + tr('כל המשימות של היום הושלמו!');
    return done ? line + ' ' + tr('הושלמו {done} מתוך {n}.', { done: done, n: v.n }) : line;
  }

  var api = {
    DAY_NAMES: DAY_NAMES,
    dayName: dayName,
    toISO: toISO,
    addDays: addDays,
    weekday: weekday,
    remainingHours: remainingHours,
    isOverdue: isOverdue,
    daysUntil: daysUntil,
    dueLabel: dueLabel,
    weeklyHours: weeklyHours,
    weekLoad: weekLoad,
    loadText: loadText,
    defaultOptions: defaultOptions,
    buildPlan: buildPlan,
    missedSessions: missedSessions,
    todaySessions: todaySessions,
    todayText: todayText
  };

  root.Studeniqu = root.Studeniqu || {};
  root.Studeniqu.planner = api;
})(window);
