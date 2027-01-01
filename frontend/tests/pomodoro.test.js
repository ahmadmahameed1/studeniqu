/* Tests for js/pomodoro.js. Registers into window.STUDENIQU_EXTRA_TESTS, which planner.test.js runs. */
(function () {
  'use strict';
  var P = window.Studeniqu.pomodoro;
  var list = window.STUDENIQU_EXTRA_TESTS = window.STUDENIQU_EXTRA_TESTS || [];
  function test(name, fn) { list.push({ name: name, fn: fn }); }
  function eq(a, b, msg) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa);
  }
  var D = '2027-01-10', T = new Date(2027, 0, 10, 12, 0).getTime(), MIN = 60000;

  test('pomodoro: start, pause and resume keep the time that is left', function () {
    var s = P.start(P.clean(null, D), T);
    eq(P.clock(P.left(s, T)), '25:00');
    eq(P.clock(P.left(s, T + 90000)), '23:30');
    s = P.pause(s, T + 90000);
    eq(P.clock(P.left(s, T + 50 * MIN)), '23:30', 'paused');
    s = P.start(s, T + 60 * MIN);
    eq(P.clock(P.left(s, T + 61 * MIN)), '22:30');
    eq(P.clock(P.left(P.reset(s), T)), '25:00');
  });

  test('pomodoro: a finished round is counted once, and the break waits for the student', function () {
    var s = P.start(P.clean(null, D), T);
    eq(P.tick(s, T + 25 * MIN - 1, D).finished, null);
    var r = P.tick(s, T + 25 * MIN, D);
    eq([r.finished, r.state.phase, r.state.status, r.state.rounds, r.state.focused], ['focus', 'break', 'idle', 1, 25]);
    eq(P.tick(r.state, T + 99 * MIN, D).finished, null, 'not counted again');
    eq(P.clock(P.left(r.state, T)), '05:00');
    var b = P.tick(P.start(r.state, T), T + 5 * MIN, D);
    eq([b.finished, b.state.phase, b.state.rounds], ['break', 'focus', 1], 'a break is not a round');
  });

  test('pomodoro: the count is for one day', function () {
    var s = P.start(P.clean({ day: D, rounds: 3, focused: 75 }, D), T);
    eq(P.clean(s, D).rounds, 3);
    var next = P.clean(s, '2027-01-11');
    eq([next.rounds, next.focused], [0, 0]);
    eq(P.tick(next, T + 24 * 60 * MIN, '2027-01-11').state.rounds, 0, 'it ended yesterday');
  });

  test('pomodoro: lengths, and damaged data', function () {
    var s = P.setMinutes(P.clean(null, D), 50);
    eq(P.clock(P.left(s, T)), '50:00');
    eq(P.setMinutes(s, 7).minutes, 50);
    var bad = P.clean({ minutes: 'x', status: 'running', phase: 1, rounds: -4, taskId: 3, day: D }, D);
    eq([bad.minutes, bad.status, bad.phase, bad.rounds, bad.taskId], [25, 'idle', 'focus', 0, '']);
    eq(P.clean({ status: 'paused', left: 1e9 }, D).status, 'idle');
    eq(P.left(P.clean({ status: 'running', endsAt: T + 1e9 }, D), T), 25 * MIN, 'never more than a full round');
  });
})();
