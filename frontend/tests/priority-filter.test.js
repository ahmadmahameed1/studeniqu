/* Tests for the priority filter of the task list (js/search.js). Registers into window.STUDENIQU_EXTRA_TESTS, which planner.test.js runs. */
(function () {
  'use strict';
  var S = window.Studeniqu.search;
  var list = window.STUDENIQU_EXTRA_TESTS = window.STUDENIQU_EXTRA_TESTS || [];
  function eq(a, b) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error('expected ' + sb + ' got ' + sa);
  }
  var tasks = [{ id: 'a', priority: 'high' }, { id: 'b' }, { id: 'c', priority: 'low' }, { id: 'd', priority: 'high' }, { id: 'e', priority: 'bad' }];
  function ids(value) { return S.filterByPriority(tasks, value).map(function (t) { return t.id; }); }

  list.push({ name: 'priority filter: each level, and a task without a level is normal', fn: function () {
    eq(ids('all'), ['a', 'b', 'c', 'd', 'e']);
    eq(ids('high'), ['a', 'd']);
    eq(ids('normal'), ['b', 'e']);
    eq(ids('low'), ['c']);
  } });
  list.push({ name: 'priority filter: options have counts, and stay when a level is empty', fn: function () {
    eq(S.priorityOptions(tasks).map(function (o) { return [o.value, o.count]; }), [['all', 5], ['high', 2], ['normal', 2], ['low', 1]]);
    eq(S.priorityOptions([]).map(function (o) { return o.count; }), [0, 0, 0, 0]);
  } });
})();
