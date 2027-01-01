/* STUDENIQU focus timer (Pomodoro): pure functions on a small record, no DOM and no clock of its own.
   A running timer keeps the time it ends, not a countdown, so it stays right in a background tab and after a reload. */
(function (root) {
  'use strict';
  var S = root.Studeniqu = root.Studeniqu || {};

  var LENGTHS = [15, 25, 50];                 // minutes of focus
  var BREAKS = { 15: 3, 25: 5, 50: 10 };      // minutes of break after each length
  var MIN = 60000;

  function full(s) { return (s.phase === 'break' ? BREAKS[s.minutes] : s.minutes) * MIN; }

  /* A valid record from stored data. Rounds belong to one day, and start again on the next. */
  function clean(data, today) {
    var d = data && typeof data === 'object' ? data : {};
    var s = {
      minutes: LENGTHS.indexOf(d.minutes) >= 0 ? d.minutes : 25,
      phase: d.phase === 'break' ? 'break' : 'focus',
      status: d.status === 'running' || d.status === 'paused' ? d.status : 'idle',
      endsAt: 0, left: 0,
      taskId: typeof d.taskId === 'string' ? d.taskId : '',
      day: today,
      rounds: d.day === today && d.rounds > 0 ? Math.floor(d.rounds) : 0,
      focused: d.day === today && d.focused > 0 ? Math.floor(d.focused) : 0
    };
    if (s.status === 'running') { if (d.endsAt > 0) s.endsAt = d.endsAt; else s.status = 'idle'; }
    if (s.status === 'paused') { if (d.left > 0 && d.left <= full(s)) s.left = d.left; else s.status = 'idle'; }
    return s;
  }

  function change(s, values) { return Object.assign({}, s, values); }

  function left(s, now) {
    if (s.status === 'running') return Math.min(full(s), Math.max(0, s.endsAt - now));
    return s.status === 'paused' ? s.left : full(s);
  }

  function start(s, now) { return s.status === 'running' ? s : change(s, { status: 'running', endsAt: now + left(s, now), left: 0 }); }
  function pause(s, now) { return s.status === 'running' ? change(s, { status: 'paused', left: Math.max(1, left(s, now)), endsAt: 0 }) : s; }
  function reset(s) { return change(s, { phase: 'focus', status: 'idle', endsAt: 0, left: 0 }); }
  function setMinutes(s, minutes) { return LENGTHS.indexOf(minutes) >= 0 ? reset(change(s, { minutes: minutes })) : s; }

  /* Ends a phase whose time is up: { state, finished: 'focus' | 'break' | null }. The next phase waits for the student.
     A round that ended on another day (the page was closed) is not added to today. */
  function tick(s, now, today) {
    if (s.status !== 'running' || s.endsAt > now) return { state: s, finished: null };
    var focus = s.phase === 'focus';
    var counts = focus && S.planner.toISO(new Date(s.endsAt)) === today;
    return {
      state: change(s, { phase: focus ? 'break' : 'focus', status: 'idle', endsAt: 0, left: 0,
        rounds: s.rounds + (counts ? 1 : 0), focused: s.focused + (counts ? s.minutes : 0) }),
      finished: s.phase
    };
  }

  /* 90000 -> "01:30". Rounded up, so a full timer shows its full length. */
  function clock(ms) {
    var sec = Math.ceil(ms / 1000), m = Math.floor(sec / 60), r = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }

  S.pomodoro = { LENGTHS: LENGTHS, BREAKS: BREAKS, clean: clean, left: left, start: start, pause: pause, reset: reset,
    setMinutes: setMinutes, tick: tick, clock: clock };
})(window);
