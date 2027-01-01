/* STUDENIQU accent color, chosen by the student from the project's palette: the main buttons, the student's chat
   messages, the success message and today's mark in the calendar. Text on them is always --primary-text, so every
   color here must keep 4.5:1 with it (checked in tests/accent.test.js). Loaded in <head>; kept in this browser. */
(function (root) {
  'use strict';
  var S = root.Studeniqu = root.Studeniqu || {};

  var KEY = 'studeniqu.accent';
  /* The two ends of the gradient; the first is also the flat color. "orange" is the design's own and sets nothing. */
  var COLORS = {
    orange: ['#FF8A4C', '#FF6B6B'],
    coral: ['#FF6B6B', '#FFB38A'],
    sun: ['#FFD166', '#FFB38A'],
    teal: ['#5CCDC4', '#9BE3C4'],
    lilac: ['#A78BFA', '#D3A6F7']
  };
  var current = 'orange';

  function clean(value) { return Object.prototype.hasOwnProperty.call(COLORS, value) ? value : 'orange'; }
  function gradient(value) { return 'linear-gradient(135deg, ' + COLORS[value][0] + ' 0%, ' + COLORS[value][1] + ' 100%)'; }

  function apply(value) {
    current = clean(value);
    var style = root.document.documentElement.style;
    if (current === 'orange') {
      style.removeProperty('--primary');
      style.removeProperty('--grad-warm');
    } else {
      style.setProperty('--primary', COLORS[current][0]);
      style.setProperty('--grad-warm', gradient(current));
    }
  }

  function set(value) {
    apply(value);
    try { root.localStorage.setItem(KEY, current); } catch (e) { /* storage blocked: works for this visit */ }
  }

  S.accent = { KEY: KEY, COLORS: COLORS, clean: clean, gradient: gradient, set: set, get: function () { return current; } };

  var stored = null;
  try { stored = root.localStorage.getItem(KEY); } catch (e) { /* storage blocked: the default color */ }
  if (root.document.querySelector('meta[name="studeniqu-app"]')) apply(stored); // not on the test page
})(window);
