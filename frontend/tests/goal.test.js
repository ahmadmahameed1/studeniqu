/* Tests for js/goal.js. Registers into window.STUDENIQU_EXTRA_TESTS, which planner.test.js runs. */
(function () {
  'use strict';
  var G = window.Studeniqu.goal;
  var list = window.STUDENIQU_EXTRA_TESTS = window.STUDENIQU_EXTRA_TESTS || [];
  function test(name, fn) { list.push({ name: name, fn: fn }); }
  function eq(a, b, msg) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa);
  }
  var W = '2027-01-03', NEXT = '2027-01-10';

  test('goal: only whole numbers from 1 to 50 are a goal', function () {
    eq([3, '4', 2.9, 999, 0, -2, '', 'x', null].map(function (v) { return G.clean({ target: v }).target; }), [3, 4, 2, 50, 0, 0, 0, 0, 0]);
    eq(G.clean('damaged'), { target: 0, metWeek: '' });
  });

  test('goal: progress, and more than the goal stays 100%', function () {
    eq([0, 1, 2, 3, 5].map(function (n) { var p = G.progress(3, n); return [p.percent, p.met]; }),
      [[0, false], [33, false], [67, false], [100, true], [100, true]]);
    eq(G.progress(0, 4).met, false, 'no goal');
  });

  test('goal: celebrated once a week', function () {
    var goal = G.setTarget(2, 0, W);
    eq(G.check(goal, 1, W).celebrate, false);
    var r = G.check(goal, 2, W);
    eq(r.celebrate, true);
    eq(G.check(r.goal, 3, W).celebrate, false, 'again in the same week');
    eq(G.check(r.goal, 2, NEXT).celebrate, true, 'a new week');
    eq(G.check(G.setTarget(2, 2, W), 2, W).celebrate, false, 'set when already reached');
  });
})();
