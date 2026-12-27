/* STUDENIQU motivation card: a Hebrew quote that changes once a day, and progress figures. Pure, no DOM. */
(function (root) {
  'use strict';

  var QUOTES = [
    'כל צעד קטן מקרב אותך למטרה.',
    'ההתקדמות שלך חשובה יותר מהשלמות.',
    'ההשקעה של היום היא ההצלחה של מחר.',
    'גם התקדמות קטנה היא התקדמות.',
    'לא צריך לסיים הכול היום. מספיק להתחיל.',
    'שעה אחת של ריכוז שווה יותר מיום שלם של דחיינות.',
    'מותר לנוח. אסור לוותר.',
    'כל משימה שסגרת היא הוכחה שאת/ה מסוגל/ת.',
    'תוכנית טובה הופכת לחץ לצעדים ברורים.',
    'ההצלחה בנויה מהרגלים קטנים שחוזרים כל יום.'
  ];

  function tr(key, values) { return root.Studeniqu.i18n.t(key, values); }

  /* Whole days since 1970-01-01 for a YYYY-MM-DD date (calendar days, no time zone drift). */
  function dayNumber(iso) {
    var p = String(iso).split('-');
    return Math.floor(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])) / 86400000);
  }

  /* The same quote all day, a different one the next day. */
  function quoteFor(iso, list) {
    var q = list || QUOTES;
    var n = dayNumber(iso);
    if (!isFinite(n)) n = 0;
    return q[((n % q.length) + q.length) % q.length];
  }

  /* Progress for the card: completed tasks out of all tasks, and a short encouraging line. */
  function progress(tasks) {
    var all = (tasks || []).length;
    var done = (tasks || []).filter(function (t) { return t.status === 'done'; }).length;
    var pct = all ? Math.round((done / all) * 100) : 0;
    var line;
    if (!all) line = tr('הוסיפו משימה ראשונה, ונתחיל לבנות את התוכנית.');
    else if (done === all) line = tr('סגרת את כל המשימות. כל הכבוד!');
    else if (pct >= 50) line = tr('עברת את חצי הדרך. ממשיכים!');
    else if (done > 0) line = tr('יש התחלה טובה. עוד משימה אחת בכל פעם.');
    else line = tr('בוחרים משימה אחת ומתחילים ממנה.');
    return { done: done, total: all, percent: pct, line: line };
  }

  root.Studeniqu = root.Studeniqu || {};
  root.Studeniqu.motivation = { QUOTES: QUOTES, quoteFor: quoteFor, progress: progress };
})(window);
