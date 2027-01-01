/* Tests for js/accent.js. Registers into window.STUDENIQU_EXTRA_TESTS, which planner.test.js runs.
   a11y.test.js checks the choice in the real page. */
(function () {
  'use strict';
  var list = window.STUDENIQU_EXTRA_TESTS = window.STUDENIQU_EXTRA_TESTS || [];
  list.push({ name: 'accent: an unknown or damaged choice is the default color', fn: function () {
    var A = window.Studeniqu.accent;
    ['', null, 'red', 'toString', '<b>'].forEach(function (v) {
      if (A.clean(v) !== 'orange') throw new Error(String(v));
    });
    if (A.clean('teal') !== 'teal') throw new Error('teal');
  } });
})();
