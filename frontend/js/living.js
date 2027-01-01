/* STUDENIQU living dashboard: a greeting that knows the day, a plant that grows with finished tasks, and praise.
   Pure, no DOM. Encouragement only: the plant never shrinks or wilts. */
(function (root) {
  'use strict';

  function tr(key, values) { return root.Studeniqu.i18n.t(key, values); }

  /* ids: tasks that already gave the plant a leaf. A task counts once, and keeps counting after it is deleted or reopened. */
  function grow(ids, tasks) {
    var seen = {}, all = [], added = 0;
    (Array.isArray(ids) ? ids : []).forEach(function (id) {
      if (typeof id === 'string' && !seen['$' + id]) { seen['$' + id] = true; all.push(id); }
    });
    (tasks || []).forEach(function (t) {
      if (t.status !== 'done' || seen['$' + t.id]) return;
      seen['$' + t.id] = true;
      all.push(t.id);
      added++;
    });
    return { ids: all, added: added };
  }

  var STAGES = [
    { id: 'seed', from: 0 }, { id: 'sprout', from: 1 }, { id: 'young', from: 3 },
    { id: 'bud', from: 6 }, { id: 'bloom', from: 10 }, { id: 'full', from: 15 }
  ];
  function stageIndex(n) {
    var at = 0;
    STAGES.forEach(function (s, i) { if (n >= s.from) at = i; });
    return at;
  }
  function stage(n) { return STAGES[stageIndex(n)].id; }

  function stageName(id) {
    return {
      seed: tr('זרע שמחכה להתחיל'), sprout: tr('נבט צעיר'), young: tr('צמח צעיר'),
      bud: tr('צמח עם ניצן'), bloom: tr('צמח פורח'), full: tr('צמח בפריחה מלאה')
    }[id];
  }

  /* The line under the plant: how far the next stage is. */
  function nextText(n) {
    var next = STAGES[stageIndex(n) + 1];
    if (!next) return tr('{n} משימות גידלו אותו עד היום.', { n: n });
    var left = next.from - n;
    return left === 1 ? tr('עוד משימה אחת לשלב הבא.') : tr('עוד {n} משימות לשלב הבא.', { n: left });
  }

  /* Where to draw: y grows downwards, the soil is at `SOIL`. Leaves alternate sides; flowers open from the top. */
  var SOIL = 100, MAX_LEAVES = 12;
  function shape(n) {
    var count = Math.min(n, MAX_LEAVES);
    var height = n ? 16 + count * 5 : 0;
    var leaves = [];
    for (var i = 0; i < count; i++) {
      leaves.push({
        y: Math.round(SOIL - height * (i + 1) / (count + 0.4)),
        side: i % 2 ? -1 : 1,
        size: Math.round((1 - i * 0.045) * (count < 3 ? 80 : 100)) / 100
      });
    }
    var id = stage(n), top = SOIL - height;
    var flowers = id === 'bloom' || id === 'full' ? [{ x: 0, y: top, size: 1 }] : [];
    if (id === 'full') flowers.push({ x: -21, y: top + 20, size: 0.72 }, { x: 21, y: top + 27, size: 0.72 });
    return { height: height, top: top, leaves: leaves, bud: id === 'bud', flowers: flowers };
  }

  function firstName(name) { return String(name || '').trim().split(/\s+/)[0]; }
  function hello(hour, name) {
    var first = firstName(name);
    var text = hour >= 5 && hour < 12 ? tr('בוקר טוב') : hour >= 12 && hour < 17 ? tr('צהריים טובים')
      : hour >= 17 && hour < 22 ? tr('ערב טוב') : tr('שלום');
    return first ? tr('{hello}, {name}!', { hello: text, name: first }) : text + '!';
  }

  /* The part of the day, for the sky above the plant. At night the plant sleeps. */
  function timeOf(hour) { return hour >= 5 && hour < 11 ? 'morning' : hour >= 11 && hour < 17 ? 'day' : hour >= 17 && hour < 22 ? 'evening' : 'night'; }

  /* What the plant says when it is pressed, one after the other. */
  function tip(i) {
    var lines = [
      tr('חמש דקות הן התחלה מצוינת. מתחילים?'), tr('כל משימה שמסתיימת היא עלה חדש אצלי.'),
      tr('שתית מים היום? גם אני צריך.'), tr('לא חייבים מושלם. מספיק להתקדם קצת.'),
      tr('משהו קשה? מתחילים מהחלק הקל.'), tr('הפסקה קצרה עושה פלאים, גם לעלים שלי.'),
      tr('בוחרים משימה אחת, ורק בה מתמקדים עכשיו.'), tr('גם אני גדלתי לאט. לאט זה בסדר גמור.')
    ];
    return lines[i % lines.length];
  }

  /* A color (0-4) for a course, by the order in which courses first appear in the tasks, so the first five differ.
     Color is only a help: the course name is always written too. */
  function tint(tasks, course) {
    var names = [];
    function clean(c) { return String(c || '').trim(); }
    (tasks || []).forEach(function (t) { if (names.indexOf(clean(t.course)) === -1) names.push(clean(t.course)); });
    return Math.max(0, names.indexOf(clean(course))) % 5;
  }

  /* One short sentence about today. The most useful thing first. o: {tasks, today, hour, doneToday} */
  function dayLine(o) {
    var P = root.Studeniqu.planner, N = root.Studeniqu.notify;
    var tasks = o.tasks || [];
    var open = tasks.filter(function (t) { return t.status !== 'done'; });
    if (!tasks.length) return tr('מוסיפים משימה ראשונה, ואני מתחיל לגדול!');
    if (!open.length) return tr('סיימת הכול! עכשיו נחים ונהנים, מגיע לך.');
    var exams = open.filter(function (t) { return t.due && t.due >= o.today && N.isExam(t); })
      .sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; });
    var exam = exams[0];
    if (exam && exam.due === o.today) return tr('היום: "{title}". נושמים עמוק, ובהצלחה!', { title: exam.title });
    if (o.doneToday === 1) return tr('משימה אחת כבר הושלמה היום. יופי של קצב!');
    if (o.doneToday > 1) return tr('{n} משימות כבר הושלמו היום. מגיע לך לנוח קצת.', { n: o.doneToday });
    if (exam && exam.due === P.addDays(o.today, 1)) return tr('מחר: "{title}". חזרה קצרה, ולישון טוב.', { title: exam.title });
    var dueToday = open.filter(function (t) { return t.due === o.today; }).length;
    if (dueToday === 1) return tr('יש להיום משימה אחת. קטן עליך!');
    if (dueToday > 1) return tr('יש להיום {n} משימות. מתחילים מהקטנה ביותר.', { n: dueToday });
    if (o.hour >= 22 || o.hour < 5) return tr('כבר מאוחר, וגם אני עוצם עיניים. מחר ממשיכים יחד.');
    for (var d = 2; d <= 7 && exam; d++) {
      if (exam.due === P.addDays(o.today, d)) return tr('בעוד {n} ימים: "{title}". גם חצי שעה היום תעזור.', { n: d, title: exam.title });
    }
    if (open.some(function (t) { return t.due && t.due < o.today; })) return tr('יש משימה שמחכה לך. אפשר להתחיל מעשר דקות בלבד.');
    return tr('אין הגשות היום. בא לך להקדים משהו קטן?');
  }

  /* After a finished task. Changes with every leaf, so it does not repeat itself. */
  function praise(n) {
    var lines = [
      tr('כל הכבוד! צמחתי בזכותך.'), tr('יש! עוד משימה מאחוריך.'),
      tr('איזה יופי. עוד צעד קדימה.'), tr('סימנת וי. אפשר לנשום רגע וליהנות.')
    ];
    return lines[n % lines.length];
  }

  root.Studeniqu = root.Studeniqu || {};
  root.Studeniqu.living = {
    SOIL: SOIL, MAX_LEAVES: MAX_LEAVES, grow: grow, stage: stage, stageName: stageName, nextText: nextText,
    shape: shape, timeOf: timeOf, tip: tip, tint: tint, firstName: firstName, hello: hello, dayLine: dayLine, praise: praise
  };
})(window);
