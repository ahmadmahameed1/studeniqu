/* STUDENIQU achievements: badges, weekly progress and positive messages. No DOM access.
   Everything is computed from the student's real data (tasks, subtasks, approved plan, planning sessions).
   The only extra fact is when a task was completed, which app.js notes in this browser the moment it happens.
   Positive only: a badge, once earned, is never taken away, and there are no streaks to lose. */
(function (root) {
  'use strict';
  var S = root.Studeniqu = root.Studeniqu || {};
  function tr(key, values) { return S.i18n.t(key, values); }

  function dayNum(iso) { return Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000; }
  function isoOf(n) { return new Date(n * 86400000).toISOString().slice(0, 10); }

  /* Sunday to Saturday of the week that contains `today` (the Israeli week). */
  function weekOf(today) {
    var n = dayNum(today);
    var dow = new Date(n * 86400000).getUTCDay();
    return { start: isoOf(n - dow), end: isoOf(n - dow + 6) };
  }

  function doneTasks(tasks) { return (tasks || []).filter(function (t) { return t.status === 'done'; }); }

  /* Each badge: id, name, how to earn it (shown while locked), and a test on the data.
     finish: "all tasks are done" can also become true by deleting or moving a task, so it is earned only by finishing one. */
  var BADGES = [
    { id: 'first', icon: '🌱', name: 'צעד ראשון', hint: 'השלימו משימה אחת',
      test: function (d) { return d.done.length >= 1; } },
    { id: 'five', icon: '⭐', name: 'חמש משימות', hint: 'השלימו 5 משימות',
      test: function (d) { return d.done.length >= 5; } },
    { id: 'ten', icon: '🏆', name: 'עשר משימות', hint: 'השלימו 10 משימות',
      test: function (d) { return d.done.length >= 10; } },
    { id: 'steps', icon: '🧩', name: 'מפרקים ומנצחים', hint: 'סמנו את כל תתי-המשימות (3 לפחות) של משימה אחת',
      test: function (d) {
        return d.tasks.some(function (t) {
          var s = t.subtasks || [];
          return s.length >= 3 && s.every(function (x) { return x.done; });
        });
      } },
    { id: 'planner', icon: '🗓️', name: 'מתכננים מראש', hint: 'אשרו תוכנית לימודים',
      test: function (d) { return !!d.approvedPlan || d.planningSessions.length > 0; } },
    { id: 'early', icon: '⏰', name: 'מקדימים את הזמן', hint: 'השלימו משימה יומיים או יותר לפני המועד',
      test: function (d) {
        return d.done.some(function (t) { return d.log[t.id] && t.due && dayNum(t.due) - dayNum(d.log[t.id]) >= 2; });
      } },
    { id: 'course', finish: true, icon: '🎓', name: 'קורס סגור', hint: 'השלימו את כל המשימות (2 לפחות) של קורס אחד',
      test: function (d) {
        var by = {};
        d.tasks.forEach(function (t) {
          if (!t.course) return;
          var c = by[t.course] = by[t.course] || { all: 0, done: 0 };
          c.all++;
          if (t.status === 'done') c.done++;
        });
        return Object.keys(by).some(function (k) { return by[k].all >= 2 && by[k].done === by[k].all; });
      } },
    { id: 'week', finish: true, icon: '🌞', name: 'יעד שבועי', hint: 'השלימו את כל המשימות שמועדן השבוע (2 לפחות)',
      test: function (d) { return d.week.due >= 2 && d.week.done === d.week.due; } }
  ];

  /* Progress this week: tasks due this week and how many are done, and how many tasks were completed this week. */
  function weekProgress(tasks, log, today) {
    var w = weekOf(today);
    var due = (tasks || []).filter(function (t) { return t.due >= w.start && t.due <= w.end; });
    var done = due.filter(function (t) { return t.status === 'done'; }).length;
    var completed = doneTasks(tasks).filter(function (t) {
      var d = log && log[t.id];
      return d && d >= w.start && d <= w.end;
    }).length;
    var percent = due.length ? Math.round(done / due.length * 100) : 0;
    var line;
    if (!due.length) line = completed ? tr('אין השבוע מועדים פתוחים, והשלמת כבר {n} משימות. יפה!', { n: completed }) :
      tr('אין משימות שמועדן השבוע. זמן טוב להתקדם במשהו שמחכה.');
    else if (done === due.length) line = tr('השלמת את כל המשימות של השבוע. כל הכבוד!');
    else if (done === 0) line = tr('השבוע עוד לפניך. כל משימה שמסתיימת נחשבת.');
    else line = tr('כבר {done} מתוך {n}. כל צעד מקרב אותך.', { done: done, n: due.length });
    return { start: w.start, end: w.end, due: due.length, done: done, completed: completed, percent: percent, line: line };
  }

  /* Which badges the data earns now. `kept` (ids earned before) are always included: badges are never taken away.
     `finished` is false when no task was finished now (see finishedNow). */
  function evaluate(state, log, today, kept, finished) {
    var tasks = (state && state.tasks) || [];
    var d = {
      tasks: tasks,
      done: doneTasks(tasks),
      approvedPlan: state && state.approvedPlan,
      planningSessions: (state && state.planningSessions) || [],
      log: log || {},
      week: weekProgress(tasks, log, today)
    };
    return BADGES.map(function (b) {
      var earned = !!(kept && kept[b.id]) || (!(b.finish && finished === false) && b.test(d));
      return { id: b.id, icon: b.icon, name: tr(b.name), hint: tr(b.hint), earned: earned };
    });
  }

  /* Notes completion dates: a task that turned done since the last look gets today's date; one that was reopened loses it.
     Tasks seen for the first time already done (old data, import) get no date, so they never count as "early". */
  function trackCompletions(tasks, seen, log, today) {
    var nextSeen = {}, nextLog = {};
    var ids = {};
    (tasks || []).forEach(function (t) {
      ids[t.id] = true;
      nextSeen[t.id] = t.status;
      if (t.status === 'done') {
        if (log && log[t.id]) nextLog[t.id] = log[t.id];
        else if (seen && seen[t.id] && seen[t.id] !== 'done') nextLog[t.id] = today;
      }
    });
    return { seen: nextSeen, log: nextLog };
  }

  /* Ids of the tasks finished between two completion logs. Empty after a deletion, an edit or a new task. */
  function finishedNow(before, after) {
    return Object.keys(after || {}).filter(function (id) { return !(before && before[id]); });
  }

  /* Badges earned now that were not earned before, and the text of the celebration message. */
  function newlyEarned(list, kept) {
    return list.filter(function (b) { return b.earned && !(kept && kept[b.id]); });
  }
  function celebrateText(fresh) {
    if (!fresh.length) return '';
    if (fresh.length === 1) return tr('הישג חדש: {name}! כל הכבוד!', { name: fresh[0].icon + ' ' + fresh[0].name });
    return tr('פתחת {n} הישגים חדשים: {list}. כל הכבוד!', { n: fresh.length, list: fresh.map(function (b) { return b.name; }).join(', ') });
  }

  S.achievements = {
    BADGES: BADGES,
    weekOf: weekOf,
    weekProgress: weekProgress,
    evaluate: evaluate,
    trackCompletions: trackCompletions,
    finishedNow: finishedNow,
    newlyEarned: newlyEarned,
    celebrateText: celebrateText
  };
})(this);
