/*
 * STUDENIQU metrics: planning-time measurement for the success metric (docs/SPEC.md, section 6).
 * A session runs from "propose plan" until "approve and save"; chat changes do not restart it.
 * Pure, no DOM.
 */
(function (root) {
  'use strict';

  function tr(key, values) { return root.Studeniqu.i18n.t(key, values); }

  /* Whole seconds between two timestamps in milliseconds (never negative). */
  function durationSeconds(startMs, endMs) {
    var s = Math.round((Number(endMs) - Number(startMs)) / 1000);
    return s > 0 ? s : 0;
  }

  /* 85 -> "1 דק׳ 25 שנ׳", 40 -> "40 שנ׳", 3720 -> "1 שע׳ 2 דק׳". */
  function formatDuration(seconds) {
    var s = Math.max(0, Math.round(Number(seconds) || 0));
    if (s < 60) return tr('{n} שנ׳', { n: s });
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    if (h) return tr('{n} שע׳', { n: h }) + (m ? ' ' + tr('{n} דק׳', { n: m }) : '');
    return tr('{n} דק׳', { n: m }) + (sec ? ' ' + tr('{n} שנ׳', { n: sec }) : '');
  }

  /* {count, last, average} for a list of {seconds, ...}, or null when there are none. */
  function planningStats(sessions) {
    var list = (sessions || []).filter(function (x) { return x && x.seconds >= 0; });
    if (!list.length) return null;
    var total = list.reduce(function (sum, x) { return sum + x.seconds; }, 0);
    return { count: list.length, last: list[list.length - 1], average: Math.round(total / list.length) };
  }

  function changesLabel(n) {
    if (!n) return tr('בלי שינויים בצ׳אט');
    return n === 1 ? tr('שינוי אחד בצ׳אט') : tr('{n} שינויים בצ׳אט', { n: n });
  }

  /* One summary line for the approved plan, or '' when nothing was measured. */
  function summaryText(sessions) {
    var st = planningStats(sessions);
    if (!st) return '';
    var text = tr('זמן התכנון: {time} ({changes})', { time: formatDuration(st.last.seconds), changes: changesLabel(st.last.changes) });
    if (st.count > 1) text += ' · ' + tr('ממוצע: {time} ב-{n} תוכניות', { time: formatDuration(st.average), n: st.count });
    return text;
  }

  /*
   * Time saved vs. manual planning, in percent, rounded to one decimal:
   * (manual - with STUDENIQU) / manual * 100. Returns null when manual time is not positive.
   */
  function savingsPercent(manualSeconds, appSeconds) {
    var manual = Number(manualSeconds), app = Number(appSeconds);
    if (!(manual > 0) || !(app >= 0)) return null;
    return Math.round((manual - app) / manual * 1000) / 10;
  }

  root.Studeniqu = root.Studeniqu || {};
  root.Studeniqu.metrics = {
    durationSeconds: durationSeconds,
    formatDuration: formatDuration,
    planningStats: planningStats,
    summaryText: summaryText,
    savingsPercent: savingsPercent
  };
})(window);
