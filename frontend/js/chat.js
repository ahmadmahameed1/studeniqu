/* STUDENIQU chat: turns Hebrew, English and Arabic commands into changes to the plan options. Pure, no DOM.
   A command is understood in any of the three languages; the reply is in the app's language. */
(function (root) {
  'use strict';

  var DAY_WORDS = [
    ['ראשון', 'א'], ['שני', 'ב'], ['שלישי', 'ג'], ['רביעי', 'ד'],
    ['חמישי', 'ה'], ['שישי', 'ו'], ['שבת', 'ש']
  ];

  var DAYS_EN = ['sun(?:day)?s?', 'mon(?:day)?s?', 'tue(?:s|sday)?s?', 'wed(?:nesday)?s?', 'thu(?:rs|rsday)?s?', 'fri(?:day)?s?', 'sat(?:urday)?s?'];
  var DAYS_AR = ['الأحد|الاحد|أحد|احد', 'الاثنين|الإثنين|اثنين', 'الثلاثاء|ثلاثاء', 'الأربعاء|الاربعاء|أربعاء|اربعاء', 'الخميس|خميس', 'الجمعة|جمعة', 'السبت|سبت'];

  function tr(key, values) { return root.Studeniqu.i18n.t(key, values); }

  function help() {
    return tr('אפשר לבקש:\n• "בלי יום שישי": לא לתכנן ביום מסוים\n• "בלי שישי ושבת" או "בלי סוף שבוע": כמה ימים בבת אחת\n• "מקסימום 3 שעות ביום": להגביל את שעות הלמידה ביום\n• "הוסף 2 שעות ביום חמישי": להוסיף זמן ליום מסוים (רק בתוכנית הזאת)\n• "תוכנית יומית" או "תוכנית שבועית"\n• "התחל מחדש": לבטל את כל השינויים');
  }

  /* Every weekday mentioned in the text, in week order. Handles "ו"/"ב" prefixes and "סוף שבוע". */
  function findDays(text) {
    var found = [];
    for (var i = 0; i < DAY_WORDS.length; i++) {
      var full = DAY_WORDS[i][0], letter = DAY_WORDS[i][1];
      if (new RegExp('(^|[\\s"\'״׳,])ו?ב?(יום\\s+)?' + full + '($|[\\s.,!?])').test(text) ||
          new RegExp('יום\\s+' + letter + '[׳\']').test(text) ||
          new RegExp('\\b(?:' + DAYS_EN[i] + ')\\b', 'i').test(text) ||
          new RegExp('(^|[\\s,،])(?:و|ب|ل|وب)?(?:' + DAYS_AR[i] + ')(?=$|[\\s,،.!?؟])').test(text)) found.push(i);
    }
    if (/סוף\s*ה?שבוע|סופ["״]?ש(\s|$)|\bweekends?\b|نهاية\s+ال[أا]سبوع/i.test(text)) {
      [5, 6].forEach(function (d) { if (found.indexOf(d) === -1) found.push(d); });
      found.sort();
    }
    return found;
  }

  /* "יום שישי" for one day, "הימים שישי ושבת" / "הימים ראשון, שני ורביעי" for several. */
  function dayList(days) {
    var n = days.map(root.Studeniqu.planner.dayName);
    if (n.length === 1) return tr('יום {d}', { d: n[0] });
    return tr('הימים {list} ו{last}', { list: n.slice(0, -1).join(', '), last: n[n.length - 1] });
  }

  function findNumber(text) {
    var m = text.match(/(\d+(?:\.\d+)?)/);
    return m ? Number(m[1]) : null;
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /*
   * Returns {ok, options, reply}. options is a new object; the input is not changed.
   */
  function applyCommand(text, options) {
    var t = String(text || '').trim();
    var opts = clone(options);

    if (!t) return { ok: false, options: opts, reply: help() };

    if (/התחל מחדש|אפס|\b(start over|reset)\b|من جديد|من البداية/i.test(t)) {
      var mode = opts.mode;
      opts = root.Studeniqu.planner.defaultOptions();
      opts.mode = mode;
      return { ok: true, options: opts, reply: tr('ביטלתי את כל השינויים. הנה הצעה חדשה.') };
    }

    if (/יומית/.test(t) || (/\b(daily|today only|only today)\b|يومية/i.test(t) && !/\d/.test(t))) { // "3 hours daily" is a limit
      opts.mode = 'day';
      return { ok: true, options: opts, reply: tr('עברתי לתוכנית יומית (היום בלבד).') };
    }
    if (/שבועית|\bweekly\b|أسبوعية|اسبوعية/i.test(t)) {
      opts.mode = 'week';
      return { ok: true, options: opts, reply: tr('עברתי לתוכנית שבועית (7 ימים מהיום).') };
    }

    if (/(מקסימום|לכל היותר|עד|\b(max(imum)?|at most|up to|no more than)( of)?|بحد أقصى|حد أقصى|الحد الأقصى|على الأكثر|حتى)\s*\d/i.test(t) && /ביום|ליום|\b(a|per|each|every) day\b|\bdaily\b|في اليوم|باليوم|يوميا|يوميًا|كل يوم/i.test(t) && findDays(t).length === 0) {
      var max = findNumber(t);
      opts.maxPerDay = max;
      return { ok: true, options: opts, reply: tr('הגבלתי ל-{n} שעות למידה ביום לכל היותר.', { n: max }) };
    }

    if (/הוסף|תוסיף|להוסיף|\badd\b|أضف|اضف|أضيفوا|إضافة|زيد/i.test(t)) {
      var hours = findNumber(t), addDays = findDays(t);
      if (hours == null || !addDays.length) {
        return { ok: false, options: opts, reply: tr('לא הבנתי כמה שעות ובאיזה יום. לדוגמה: "הוסף 2 שעות ביום חמישי".') };
      }
      addDays.forEach(function (day) {
        opts.extraHours[day] = (Number(opts.extraHours[day]) || 0) + hours;
        var ex = opts.excludedDays.indexOf(day);
        if (ex !== -1) opts.excludedDays.splice(ex, 1);
      });
      return { ok: true, options: opts, reply: addDays.length === 1 ?
        tr('הוספתי {n} שעות ב{days} לתוכנית הזאת. הזמינות הקבועה שלך לא השתנתה.', { n: hours, days: dayList(addDays) }) :
        tr('הוספתי {n} שעות בכל אחד מ{days} לתוכנית הזאת. הזמינות הקבועה שלך לא השתנתה.', { n: hours, days: dayList(addDays) }) };
    }

    if (/בלי|ללא|לא ללמוד|פנוי|\b(without|no|not on|skip|except|off)\b|بدون|بلا|من غير|ما عدا|باستثناء/i.test(t)) {
      var offDays = findDays(t);
      if (!offDays.length) {
        return { ok: false, options: opts, reply: tr('לא הבנתי איזה יום. לדוגמה: "בלי יום שישי".') };
      }
      offDays.forEach(function (d) { if (opts.excludedDays.indexOf(d) === -1) opts.excludedDays.push(d); });
      return { ok: true, options: opts, reply: tr('הוצאתי את {days} מהתוכנית.', { days: dayList(offDays) }) };
    }

    return { ok: false, options: opts, reply: tr('לא הבנתי את הבקשה.\n{help}', { help: help() }) };
  }

  root.Studeniqu = root.Studeniqu || {};
  root.Studeniqu.chat = { applyCommand: applyCommand, help: help };
})(window);
