/* Syllabus import: checks the file, prepares the found assignments for review and turns approved ones into tasks. Pure, no DOM. */
(function (root) {
  'use strict';

  var MAX_FILE_BYTES = 3 * 1024 * 1024; // same limits as backend/src/ai-import.ts
  var MAX_PHOTO_BYTES = 20 * 1024 * 1024; // a photo is made smaller in the browser before it is sent
  var MAX_TASKS = 500;                  // same as backend/src/app.ts
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  function isImage(file) { return /^image\//.test(file.type || '') || /\.(jpe?g|png|webp|heic)$/i.test(file.name || ''); }

  /* Hebrew message for a file we can't send, or '' when it is fine. */
  function fileProblem(file) {
    var name = file.name || '';
    if (isImage(file)) return file.size > MAX_PHOTO_BYTES ? 'התמונה גדולה מדי (עד 20MB).' : '';
    if (/\.doc$/i.test(name)) return 'קובץ Word ישן (doc). שמרו אותו כ-docx או כ-PDF.';
    if (!/\.(pdf|docx)$/i.test(name) && file.type !== 'application/pdf') return 'אפשר להעלות PDF, Word (docx) או תמונה.';
    return file.size > MAX_FILE_BYTES ? 'הקובץ גדול מדי (עד 3MB). אפשר להדביק את הטקסט במקום.' : '';
  }

  function errorText(status) {
    return {
      413: 'המסמך גדול מדי. נסו קובץ קטן יותר, או העתיקו רק את החלק של המטלות.',
      415: 'לא הצלחנו לפתוח את הקובץ. ייתכן שהוא פגום, ריק או נעול בסיסמה. אפשר להדביק את הטקסט במקום.',
      422: 'המסמך ארוך מדי (עד 20 עמודים). הדביקו רק את החלק של המטלות.',
      429: 'הגעת למספר המסמכים שאפשר לקרוא היום. אפשר להוסיף משימות ידנית, או לנסות שוב מחר.'
    }[status] || 'לא הצלחנו לקרוא את המסמך כרגע. נסו שוב בעוד כמה דקות, או הוסיפו את המשימות ידנית.';
  }

  function same(a, b) { return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(); }

  /*
   * One row per found item, for the student to check. note: 'exists' (already in the list), 'nodate', 'past',
   * 'guessed' (the year was not written) or ''. Items that exist, have no date or are over start unselected.
   */
  function reviewRows(items, tasks, todayISO) {
    return (items || []).map(function (it) {
      var exists = tasks.some(function (t) { return same(t.title, it.title) && same(t.course, it.course) && (!it.due || t.due === it.due); });
      var note = exists ? 'exists' : !it.due ? 'nodate' : it.due < todayISO ? 'past' : it.dateGuessed ? 'guessed' : '';
      return {
        title: it.title, course: it.course || '', due: it.due || '', hours: it.estHours == null ? '' : String(it.estHours),
        source: it.source || '', note: note, selected: note === '' || note === 'guessed'
      };
    });
  }

  var NOTES = {
    exists: 'כבר קיימת ברשימה.',
    nodate: 'אין תאריך במסמך. בחרו תאריך כדי להוסיף.',
    past: 'התאריך כבר עבר.',
    guessed: 'השנה לא כתובה במסמך. כדאי לבדוק.'
  };
  function noteText(note) { return NOTES[note] || ''; }

  /*
   * The approved rows as new tasks. Returns { tasks } or { error, row, field } for the first row to correct.
   * existing: how many tasks the student already has.
   */
  function toTasks(rows, existing, newId) {
    var tasks = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!r.selected) continue;
      var title = r.title.trim().slice(0, 120);
      if (!title) return { error: 'חסרה כותרת לאחת המשימות שסומנו.', row: i, field: 'title' };
      if (!DATE_RE.test(r.due)) return { error: 'חסר מועד הגשה למשימה "' + title + '".', row: i, field: 'due' };
      var hours = r.hours === '' ? null : Number(r.hours);
      if (hours !== null && !(hours >= 0 && hours <= 200)) return { error: 'המשך של "' + title + '" צריך להיות בין 0 ל-200 שעות.', row: i, field: 'hours' };
      tasks.push({ id: newId(), title: title, course: r.course.trim().slice(0, 80), due: r.due, estHours: hours, status: 'todo', subtasks: [] });
    }
    if (!tasks.length) return { error: 'לא סומנו משימות להוספה.', row: -1 };
    if (existing + tasks.length > MAX_TASKS) return { error: 'אפשר לשמור עד ' + MAX_TASKS + ' משימות. סמנו פחות משימות.', row: -1 };
    return { tasks: tasks };
  }

  function countText(n) { return n === 1 ? 'משימה אחת' : n + ' משימות'; }

  function foundText(n) {
    return n === 0 ? 'לא נמצאו מטלות או מבחנים במסמך.' :
      (n === 1 ? 'נמצאה משימה אחת.' : 'נמצאו ' + n + ' משימות.') + ' סמנו מה להוסיף. עוד לא נשמר.';
  }

  function addedText(tasks) {
    var missing = tasks.filter(function (t) { return !t.estHours; }).length;
    return (tasks.length === 1 ? 'נוספה משימה אחת.' : 'נוספו ' + tasks.length + ' משימות.') +
      (missing === 1 ? ' למשימה אחת חסר משך, והיא תיכנס לתוכנית רק אחרי שיתווסף בעריכה.' :
        missing ? ' ל-' + missing + ' משימות חסר משך, והן ייכנסו לתוכנית רק אחרי שיתווסף בעריכה.' : '');
  }

  root.Studeniqu.syllabus = {
    isImage: isImage, fileProblem: fileProblem, errorText: errorText, reviewRows: reviewRows, noteText: noteText,
    toTasks: toTasks, countText: countText, foundText: foundText, addedText: addedText
  };
})(window);
