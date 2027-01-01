/* STUDENIQU languages: Hebrew (the source), English and Arabic.
   The Hebrew text itself is the key: t('בעוד {n} ימים', { n: 3 }). js/i18n/en.js and ar.js hold the translations,
   where a value is a string with {placeholders} or a function of the values (for plurals).
   Loaded in <head>, so the page direction is right from the first paint. The choice is kept in this browser. */
(function (root) {
  'use strict';
  var S = root.Studeniqu = root.Studeniqu || {};

  var KEY = 'studeniqu.lang';
  var LANGS = {
    he: { dir: 'rtl', speech: 'he-IL' },
    en: { dir: 'ltr', speech: 'en-US' },
    ar: { dir: 'rtl', speech: 'ar-IL' }
  };
  var MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var HEBREW = /[\u05D0-\u05EA]/;
  var ATTRS = ['placeholder', 'aria-label', 'title'];
  var MAX_MADE = 3000; // well above the number of texts in the dictionaries, or a message on screen could be forgotten

  var dicts = { he: {}, en: {}, ar: {} };
  var lang = 'he';
  var made = new Map();   // text shown -> how it was made, so a message already on screen can be shown in another language
  var fixed = [];         // the page's own texts, collected once before any student data is on the page

  function add(code, entries) { Object.assign(dicts[code], entries); }

  /* Text in the other direction (a Hebrew task title in an English sentence) is isolated, so punctuation stays in place. */
  function iso(text) {
    var other = LANGS[lang].dir === 'ltr' ? /[\u0590-\u06FF]/ : /[A-Za-z]/;
    return lang !== 'he' && other.test(text) ? '\u2068' + text + '\u2069' : text;
  }

  function remember(text, how) {
    if (made.size >= MAX_MADE) made.delete(made.keys().next().value);
    made.set(text, how);
    return text;
  }

  function has(code, key) { return code === 'he' || Object.prototype.hasOwnProperty.call(dicts[code], key); }

  /* The text in the current language. A missing translation falls back to Hebrew. */
  function t(key, values) {
    var entry = lang !== 'he' && has(lang, key) ? dicts[lang][key] : key;
    var v = {};
    Object.keys(values || {}).forEach(function (k) { v[k] = typeof values[k] === 'string' ? iso(values[k]) : values[k]; });
    var text = typeof entry === 'function' ? entry(v) :
      entry.replace(/\{(\w+)\}/g, function (all, k) { return k in v ? String(v[k]) : all; });
    // A text that is only one of its values ('{d}') is already remembered as that value.
    var same = Object.keys(values || {}).some(function (k) { return values[k] === text; });
    return same ? text : remember(text, { key: key, values: values || {} });
  }

  /* Several translated sentences shown as one message. */
  function join(parts, separator) {
    var list = parts.filter(Boolean);
    if (list.length < 2) return list[0] || '';
    return remember(list.join(separator || ' '), { parts: list, separator: separator || ' ' });
  }

  /* A message made earlier, in the current language. Text we did not make (a title, an AI answer) is returned as it is. */
  function again(text) {
    var how = made.get(text);
    if (!how) return text;
    if (how.parts) return join(how.parts.map(again), how.separator);
    var values = {};
    Object.keys(how.values).forEach(function (k) {
      var v = how.values[k];
      values[k] = typeof v === 'string' ? again(v) : v;
    });
    return t(how.key, values);
  }

  /* 27.12, or 27 Dec in English, where 5.1 could be read as May 1. */
  function shortDate(isoDate) {
    var day = Number(isoDate.slice(8, 10)), month = Number(isoDate.slice(5, 7));
    return lang === 'en' ? day + ' ' + MONTHS_EN[month - 1] : day + '.' + month;
  }

  function setPage() {
    root.document.documentElement.lang = lang;
    root.document.documentElement.dir = LANGS[lang].dir;
  }

  /* Changes the language without touching the page or the saved choice (used by the tests). Returns false for an unknown one. */
  function use(code) {
    if (!Object.prototype.hasOwnProperty.call(LANGS, code)) return false;
    lang = code;
    return true;
  }

  function set(code) {
    if (!use(code)) return false;
    try { root.localStorage.setItem(KEY, code); } catch (e) { /* storage blocked: works for this visit */ }
    setPage();
    return true;
  }

  function clean(text) { return text.replace(/\s+/g, ' ').trim(); }

  /* Every Hebrew text and attribute written in the page's HTML, as { key, put(text) }. */
  function collect(node) {
    var found = [];
    (function walk(n) {
      if (n.nodeType === 3) {
        if (!HEBREW.test(n.nodeValue)) return;
        var raw = n.nodeValue;
        var before = /^\s/.test(raw) ? ' ' : '', after = /\s$/.test(raw) ? ' ' : '';
        found.push({ key: clean(raw), put: function (text) { n.nodeValue = before + text + after; } });
        return;
      }
      if (n.nodeType !== 1 || n.nodeName === 'SCRIPT' || n.hasAttribute('data-own-language')) return;
      ATTRS.forEach(function (a) {
        var value = n.getAttribute(a);
        if (value && HEBREW.test(value)) found.push({ key: clean(value), put: function (text) { n.setAttribute(a, text); } });
      });
      Array.prototype.slice.call(n.childNodes).forEach(walk);
    })(node);
    return found;
  }

  /* Call once, before student data is on the page; afterwards translatePage() switches these texts. */
  function start(node) { fixed = collect(node); }
  function translatePage() { fixed.forEach(function (f) { f.put(t(f.key)); }); }

  S.i18n = {
    LANGS: LANGS, add: add, has: has, t: t, iso: iso, join: join, again: again, shortDate: shortDate,
    use: use, set: set, collect: collect, start: start, translatePage: translatePage,
    lang: function () { return lang; },
    rtl: function () { return LANGS[lang].dir === 'rtl'; },
    speech: function () { return LANGS[lang].speech; }
  };

  try { use(root.localStorage.getItem(KEY)); } catch (e) { /* storage blocked: Hebrew */ }
  if (root.document.querySelector('meta[name="studeniqu-app"]')) setPage(); else lang = 'he'; // the test page stays in Hebrew
})(window);
