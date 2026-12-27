/*
 * STUDENIQU accessibility test helpers (tests only, not loaded by the app).
 * A small automatic check for WCAG 2.2 AA issues that code can detect. It does not replace
 * a manual check with a screen reader (see README, "נגישות").
 */
(function (root) {
  'use strict';

  /* WCAG relative luminance and contrast ratio for #rrggbb colors. */
  function luminance(hex) {
    var h = String(hex).trim().replace('#', '');
    if (h.length === 3) h = h.replace(/(.)/g, '$1$1');
    var c = [0, 2, 4].map(function (i) {
      var v = parseInt(h.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrastRatio(a, b) {
    var x = luminance(a), y = luminance(b);
    return Math.round((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) * 100) / 100;
  }

  function text(node) { return (node && node.textContent || '').replace(/\s+/g, ' ').trim(); }

  /* Simplified accessible name: aria-labelledby, aria-label, <label>, button text, title. */
  function accessibleName(el) {
    var doc = el.ownerDocument;
    var ids = el.getAttribute('aria-labelledby');
    if (ids) {
      return ids.split(/\s+/).map(function (id) { return text(doc.getElementById(id)); }).join(' ').trim();
    }
    if (el.getAttribute('aria-label')) return el.getAttribute('aria-label').trim();
    if (el.id) {
      var forLabel = doc.querySelector('label[for="' + el.id + '"]');
      if (forLabel) return text(forLabel);
    }
    var wrap = el.closest('label');
    if (wrap) return text(wrap);
    if (el.tagName === 'BUTTON' || el.tagName === 'A') return text(el);
    return (el.getAttribute('title') || '').trim();
  }

  function describe(el) {
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') +
      (el.getAttribute('data-focus') ? '[data-focus=' + el.getAttribute('data-focus') + ']' : '');
  }

  /* Returns a list of problems found in the document (empty list = passed). */
  function audit(doc) {
    var problems = [];
    var html = doc.documentElement;
    var dir = { he: 'rtl', en: 'ltr', ar: 'rtl' }[doc.documentElement.lang];
    if (!dir) problems.push('html lang is not he, en or ar');
    if (doc.documentElement.dir !== dir) problems.push('html dir does not fit the language');
    if (doc.querySelectorAll('main').length !== 1) problems.push('page needs exactly one <main>');
    if (!doc.querySelector('h1')) problems.push('page has no <h1>');

    var skip = doc.querySelector('a.skip-link');
    if (!skip) problems.push('no skip link');
    else if (!doc.getElementById(skip.getAttribute('href').slice(1))) problems.push('skip link target is missing');
    else if (doc.body.firstElementChild !== skip) problems.push('skip link is not the first element');

    var controls = doc.querySelectorAll('input:not([type="hidden"]), select, textarea, button, a[href]');
    Array.prototype.forEach.call(controls, function (el) {
      if (!accessibleName(el)) problems.push('no accessible name: ' + describe(el));
    });

    Array.prototype.forEach.call(doc.querySelectorAll('[tabindex]'), function (el) {
      if (Number(el.getAttribute('tabindex')) > 0) problems.push('positive tabindex: ' + describe(el));
    });

    Array.prototype.forEach.call(doc.querySelectorAll('[role="img"]'), function (el) {
      if (!el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')) problems.push('role=img without a label: ' + describe(el));
      if (el.querySelector('[tabindex], a[href], button, input')) problems.push('focusable element inside role=img: ' + describe(el));
    });

    Array.prototype.forEach.call(doc.querySelectorAll('[aria-labelledby]'), function (el) {
      el.getAttribute('aria-labelledby').split(/\s+/).forEach(function (id) {
        if (!doc.getElementById(id)) problems.push('aria-labelledby points to missing id "' + id + '"');
      });
    });

    var seen = {};
    Array.prototype.forEach.call(doc.querySelectorAll('[id]'), function (el) {
      if (seen[el.id]) problems.push('duplicate id "' + el.id + '"');
      seen[el.id] = true;
    });

    Array.prototype.forEach.call(doc.querySelectorAll('input[type="radio"]'), function (el) {
      if (!el.closest('fieldset') || !el.closest('fieldset').querySelector('legend')) problems.push('radio without fieldset/legend: ' + describe(el));
    });

    return problems;
  }

  root.StudeniquA11y = { contrastRatio: contrastRatio, accessibleName: accessibleName, audit: audit };
})(window);
