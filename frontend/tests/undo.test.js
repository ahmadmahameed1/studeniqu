/* Tests for js/undo.js. Registers into window.STUDENIQU_EXTRA_TESTS, which planner.test.js runs. */
(function () {
  'use strict';
  var U = window.Studeniqu.undo;
  var list = window.STUDENIQU_EXTRA_TESTS = window.STUDENIQU_EXTRA_TESTS || [];
  function test(name, fn) { list.push({ name: name, fn: fn }); }
  function eq(a, b, msg) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa);
  }
  function tasks() { return ['a', 'b', 'c'].map(function (id) { return { id: id, subtasks: [{ title: id + '1', done: true }] }; }); }
  function ids(l) { return l.map(function (t) { return t.id; }); }

  test('undo: a deleted task comes back whole, in its place', function () {
    ['a', 'b', 'c'].forEach(function (id) {
      var before = tasks(), r = U.remove(before, id);
      eq(r.tasks.length, 2);
      eq(ids(before), ['a', 'b', 'c'], 'the original list is not changed');
      eq(U.restore(r.tasks, r.removed), before);
    });
  });

  test('undo: tasks added or deleted in the meantime are kept', function () {
    var r = U.remove(tasks(), 'c');
    eq(ids(U.restore(r.tasks.concat([{ id: 'new' }]), r.removed)), ['a', 'b', 'c', 'new']);
    eq(ids(U.restore([{ id: 'a' }], r.removed)), ['a', 'c'], 'a shorter list');
  });

  test('undo: nothing happens for an unknown task or a second undo', function () {
    eq(U.remove(tasks(), 'x').removed, null);
    eq(ids(U.restore(tasks(), null)), ['a', 'b', 'c']);
    var r = U.remove(tasks(), 'b'), once = U.restore(r.tasks, r.removed);
    eq(ids(U.restore(once, r.removed)), ['a', 'b', 'c']);
  });
})();
