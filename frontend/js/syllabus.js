/* Syllabus import: checks the file, prepares the found assignments for review and turns approved ones into tasks. Pure, no DOM. */
(function (root) {
  'use strict';

  var MAX_FILE_BYTES = 3 * 1024 * 1024; // same limits as backend/src/ai-import.ts
  var MAX_PHOTO_BYTES = 20 * 1024 * 1024; // a photo is made smaller in the browser before it is sent
  var MAX_WORD_BYTES = 30 * 1024 * 1024; // only the text part of a Word file is sent, see slimWord
  var MAX_TASKS = 500;                  // same as backend/src/app.ts
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  function tr(key, values) { return root.Studeniqu.i18n.t(key, values); }

  function isImage(file) { return /^image\//.test(file.type || '') || /\.(jpe?g|png|webp|heic)$/i.test(file.name || ''); }

  function isWord(file) { return /\.docx$/i.test(file.name || ''); }

  /* Message for a file we can't send, or '' when it is fine. */
  function fileProblem(file) {
    var name = file.name || '';
    if (isImage(file)) return file.size > MAX_PHOTO_BYTES ? tr('התמונה גדולה מדי (עד 20MB).') : '';
    if (/\.doc$/i.test(name)) return tr('קובץ Word ישן (doc). שמרו אותו כ-docx או כ-PDF.');
    if (!/\.(pdf|docx)$/i.test(name) && file.type !== 'application/pdf') return tr('אפשר להעלות PDF, Word (docx) או תמונה.');
    if (isWord(file)) return file.size > MAX_WORD_BYTES ? tr('הקובץ גדול מדי (עד 30MB). אפשר להדביק את הטקסט במקום.') : '';
    return file.size > MAX_FILE_BYTES ? tr('הקובץ גדול מדי (עד 3MB). אפשר להדביק את הטקסט במקום.') : '';
  }

  /*
   * A .docx is a zip. Returns a small zip with only the document's text, copied as it is (still compressed), so
   * pictures inside the file are not sent and don't count toward the size. null when it is not a readable Word file.
   */
  function slimWord(bytes) {
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var target = 'word/document.xml';
    function name(at, length) { return String.fromCharCode.apply(null, bytes.subarray(at, at + length)); }
    try {
      var end = bytes.length - 22;
      while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
      var count = view.getUint16(end + 10, true), at = view.getUint32(end + 16, true);
      for (var i = 0; i < count; i++) {
        if (view.getUint32(at, true) !== 0x02014b50) return null;
        var nameLength = view.getUint16(at + 28, true);
        if (/^word\/document\d*\.xml$/.test(name(at + 46, nameLength))) {
          var size = view.getUint32(at + 20, true), local = view.getUint32(at + 42, true);
          if (view.getUint16(at + 8, true) & 1) return null; // encrypted
          var start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
          if (start + size > bytes.length) return null;
          var head = 30 + target.length, dir = head + size, dirSize = 46 + target.length;
          var out = new Uint8Array(dir + dirSize + 22), o = new DataView(out.buffer);
          o.setUint32(0, 0x04034b50, true); o.setUint16(4, 20, true);
          o.setUint32(dir, 0x02014b50, true); o.setUint16(dir + 4, 20, true); o.setUint16(dir + 6, 20, true);
          [8, dir + 10].forEach(function (p) { // method, then checksum and both sizes
            o.setUint16(p, view.getUint16(at + 10, true), true);
            [0, 4, 8].forEach(function (d) { o.setUint32(p + 6 + d, view.getUint32(at + 16 + d, true), true); });
            o.setUint16(p + 18, target.length, true);
          });
          for (var c = 0; c < target.length; c++) out[30 + c] = out[dir + 46 + c] = target.charCodeAt(c);
          out.set(bytes.subarray(start, start + size), head);
          var tail = dir + dirSize;
          o.setUint32(tail, 0x06054b50, true); o.setUint16(tail + 8, 1, true); o.setUint16(tail + 10, 1, true);
          o.setUint32(tail + 12, dirSize, true); o.setUint32(tail + 16, dir, true);
          return out;
        }
        at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
      }
    } catch (err) { /* cut or damaged file */ }
    return null;
  }

  function errorText(status) {
    return {
      413: tr('המסמך גדול מדי. נסו קובץ קטן יותר, או העתיקו רק את החלק של המטלות.'),
      415: tr('לא הצלחנו לפתוח את הקובץ. ייתכן שהוא פגום, ריק או נעול בסיסמה. אפשר להדביק את הטקסט במקום.'),
      422: tr('המסמך ארוך מדי (עד 20 עמודים). הדביקו רק את החלק של המטלות.'),
      429: tr('הגעת למספר המסמכים שאפשר לקרוא היום. אפשר להוסיף משימות ידנית, או לנסות שוב מחר.')
    }[status] || tr('לא הצלחנו לקרוא את המסמך כרגע. נסו שוב בעוד כמה דקות, או הוסיפו את המשימות ידנית.');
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
  function noteText(note) { return NOTES[note] ? tr(NOTES[note]) : ''; }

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
      if (!title) return { error: tr('חסרה כותרת לאחת המשימות שסומנו.'), row: i, field: 'title' };
      if (!DATE_RE.test(r.due)) return { error: tr('חסר מועד הגשה למשימה "{title}".', { title: title }), row: i, field: 'due' };
      var hours = r.hours === '' ? null : Number(r.hours);
      if (hours !== null && !(hours >= 0 && hours <= 200)) return { error: tr('המשך של "{title}" צריך להיות בין 0 ל-200 שעות.', { title: title }), row: i, field: 'hours' };
      tasks.push({ id: newId(), title: title, course: r.course.trim().slice(0, 80), due: r.due, estHours: hours, status: 'todo', subtasks: [] });
    }
    if (!tasks.length) return { error: tr('לא סומנו משימות להוספה.'), row: -1 };
    if (existing + tasks.length > MAX_TASKS) return { error: tr('אפשר לשמור עד {n} משימות. סמנו פחות משימות.', { n: MAX_TASKS }), row: -1 };
    return { tasks: tasks };
  }

  function countText(n) { return n === 1 ? tr('משימה אחת') : tr('{n} משימות', { n: n }); }

  function foundText(n) {
    return n === 0 ? tr('לא נמצאו מטלות או מבחנים במסמך.') :
      root.Studeniqu.i18n.join([n === 1 ? tr('נמצאה משימה אחת.') : tr('נמצאו {n} משימות.', { n: n }), tr('סמנו מה להוסיף. עוד לא נשמר.')]);
  }

  function addedText(tasks) {
    var missing = tasks.filter(function (t) { return !t.estHours; }).length;
    return root.Studeniqu.i18n.join([tasks.length === 1 ? tr('נוספה משימה אחת.') : tr('נוספו {n} משימות.', { n: tasks.length }),
      missing === 1 ? tr('למשימה אחת חסר משך, והיא תיכנס לתוכנית רק אחרי שיתווסף בעריכה.') :
        missing ? tr('ל-{n} משימות חסר משך, והן ייכנסו לתוכנית רק אחרי שיתווסף בעריכה.', { n: missing }) : '']);
  }

  root.Studeniqu.syllabus = {
    MAX_FILE_BYTES: MAX_FILE_BYTES, isImage: isImage, isWord: isWord, slimWord: slimWord, fileProblem: fileProblem, errorText: errorText, reviewRows: reviewRows, noteText: noteText,
    toTasks: toTasks, countText: countText, foundText: foundText, addedText: addedText
  };
})(window);
