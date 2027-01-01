/* STUDENIQU appearance: like the device (default), light or dark.
   The dark colors are written once, in style.css, under "@media (prefers-color-scheme: dark)". A choice here switches
   those rules on or off, so new dark rules follow it too. Loaded in <head> after style.css, so there is no flash.
   The choice is kept in this browser. */
(function (root) {
  'use strict';
  var S = root.Studeniqu = root.Studeniqu || {};

  var KEY = 'studeniqu.theme';
  var DARK = '(prefers-color-scheme: dark)';
  var MEDIA = { auto: DARK, light: 'not all', dark: 'all' };
  var current = 'auto';
  var rules = null; // the dark rules, found once before any of them is changed

  function clean(value) { return Object.prototype.hasOwnProperty.call(MEDIA, value) ? value : 'auto'; }

  function darkRules(doc) {
    var found = [];
    Array.prototype.forEach.call(doc.styleSheets, function (sheet) {
      var list;
      try { list = sheet.cssRules; } catch (e) { return; } // a stylesheet from another site (Google Fonts)
      Array.prototype.forEach.call(list || [], function (r) {
        if (r.media && r.media.mediaText === DARK) found.push(r);
      });
    });
    return found;
  }

  function apply(value) {
    current = clean(value);
    rules = rules || darkRules(root.document);
    rules.forEach(function (r) { r.media.mediaText = MEDIA[current]; });
  }

  function set(value) {
    apply(value);
    try { root.localStorage.setItem(KEY, current); } catch (e) { /* storage blocked: works for this visit */ }
  }

  S.theme = { KEY: KEY, clean: clean, set: set, get: function () { return current; } };

  var stored = null;
  try { stored = root.localStorage.getItem(KEY); } catch (e) { /* storage blocked: like the device */ }
  if (root.document.querySelector('meta[name="studeniqu-app"]')) apply(stored); // not on the test page
})(window);
