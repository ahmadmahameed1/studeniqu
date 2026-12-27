/*
 * STUDENIQU charts (EXPERIMENTAL).
 * chartData() is pure and tested; the render* functions draw inline SVG (no libraries).
 */
(function (root) {
  'use strict';

  var P = root.Studeniqu.planner;
  var SVG = 'http://www.w3.org/2000/svg';
  var STATUS_LABELS = { todo: 'לביצוע', doing: 'בתהליך', done: 'הושלם' };

  function tr(key, values) { return root.Studeniqu.i18n.t(key, values); }
  function rtl() { return root.Studeniqu.i18n.rtl(); }

  function round(n) { return Math.round(n * 100) / 100; }

  /* Pure: numbers behind the three charts. */
  function chartData(state, todayISO) {
    var plan = state.approvedPlan;
    var hoursByDay = plan ? plan.days.map(function (d) {
      var used = d.sessions.reduce(function (s, x) { return s + x.hours; }, 0);
      return { date: d.date, label: P.dayName(P.weekday(d.date)), planned: round(used), capacity: d.capacity };
    }) : [];

    var tasksByStatus = ['todo', 'doing', 'done'].map(function (k) {
      return { key: k, label: tr(STATUS_LABELS[k]), value: state.tasks.filter(function (t) { return t.status === k; }).length };
    });

    var byCourse = {};
    state.tasks.forEach(function (t) {
      var h = P.remainingHours(t);
      if (h <= 0) return;
      var name = t.course || tr('ללא קורס');
      byCourse[name] = round((byCourse[name] || 0) + h);
    });
    var remainingByCourse = Object.keys(byCourse)
      .map(function (k) { return { label: k, value: byCourse[k] }; })
      .sort(function (a, b) { return b.value - a.value; });

    var open = state.tasks.filter(function (t) { return t.status !== 'done'; });
    return {
      hoursByDay: hoursByDay,
      tasksByStatus: tasksByStatus,
      remainingByCourse: remainingByCourse,
      overdue: open.filter(function (t) { return P.isOverdue(t, todayISO); }).length
    };
  }

  /* ---------- rendering ---------- */

  /*
   * Pure: one sentence a screen reader reads for a chart (WCAG 1.1.1). The SVG is role="img",
   * so this text carries all the values; the "table view" checkbox gives the same data as a table.
   */
  function columnText(d, unit) {
    return tr('{day}: {planned} {unit} מתוך {capacity} פנויות', { day: d.label, planned: d.planned, unit: unit, capacity: d.capacity });
  }
  function columnsSummary(items, unit) {
    return items.map(function (d) {
      return columnText(d, unit);
    }).join('; ');
  }
  function barsSummary(items, unit) {
    return items.map(function (d) { return d.label + ': ' + d.value + ' ' + unit; }).join('; ');
  }

  function svgEl(tag, attrs, text) {
    var n = document.createElementNS(SVG, tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text != null) n.textContent = text;
    return n;
  }

  function niceMax(v) {
    if (v <= 0) return 1;
    var steps = [1, 2, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 150, 200];
    for (var i = 0; i < steps.length; i++) if (steps[i] >= v) return steps[i];
    return Math.ceil(v / 50) * 50;
  }

  /* Rounded-top bar path anchored to the baseline (4px data-end radius). */
  function barPath(x, y, w, h, r) {
    r = Math.min(r, w / 2, h);
    return 'M' + x + ',' + (y + h) + 'V' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y +
      'H' + (x + w - r) + 'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + r) + 'V' + (y + h) + 'Z';
  }

  /* Rounded-end horizontal bar growing from the baseline at x0: leftwards (side -1) or rightwards (side 1). */
  function hBarPath(x0, y, w, h, r, side) {
    r = Math.min(r, h / 2, w);
    var x = x0 + side * w, xr = x - side * r;
    return 'M' + x0 + ',' + y + 'H' + xr + 'Q' + x + ',' + y + ' ' + x + ',' + (y + r) +
      'V' + (y + h - r) + 'Q' + x + ',' + (y + h) + ' ' + xr + ',' + (y + h) + 'H' + x0 + 'Z';
  }

  /* English weekdays are too long to stand side by side: Wed instead of Wednesday. */
  function dayTick(label) { return root.Studeniqu.i18n.lang() === 'en' ? label.slice(0, 3) : label; }

  /* Vertical bars; the first item is on the right in Hebrew and Arabic, on the left in English. */
  function renderColumns(container, items, unit) {
    container.textContent = '';
    var W = 360, H = 190, top = 16, bottom = 28, left = rtl() ? 8 : 30, right = rtl() ? 30 : 8;
    var plotW = W - left - right, plotH = H - top - bottom;
    var max = niceMax(Math.max.apply(null, items.map(function (d) { return Math.max(d.planned, d.capacity); })));
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart-svg', role: 'img', 'aria-label': columnsSummary(items, unit) });

    [0, max / 2, max].forEach(function (v) {
      var y = top + plotH - (v / max) * plotH;
      svg.appendChild(svgEl('line', { x1: left, x2: left + plotW, y1: y, y2: y, class: v ? 'grid' : 'baseline' }));
      svg.appendChild(svgEl('text', { x: rtl() ? W - 4 : 4, y: y + 4, class: 'tick', 'text-anchor': rtl() ? 'end' : 'start' }, String(round(v))));
    });

    var slot = plotW / items.length;
    var bw = Math.min(28, slot - 8);
    items.forEach(function (d, i) {
      var cx = rtl() ? left + plotW - slot * (i + 0.5) : left + slot * (i + 0.5);
      // Not focusable: children of role="img" are hidden from screen readers, so a tab stop here
      // would be empty. The values are in the svg's aria-label and in the table view.
      var g = svgEl('g', { class: 'mark' });
      g.appendChild(svgEl('title', null, columnText(d, unit)));
      g.appendChild(svgEl('rect', { x: cx - slot / 2, y: top, width: slot, height: plotH, class: 'hit' }));
      if (d.capacity > 0) {
        var ch = (d.capacity / max) * plotH;
        g.appendChild(svgEl('rect', { x: cx - bw / 2, y: top + plotH - ch, width: bw, height: ch, rx: 4, class: 'capacity' }));
      }
      if (d.planned > 0) {
        var h = (d.planned / max) * plotH;
        g.appendChild(svgEl('path', { d: barPath(cx - bw / 2, top + plotH - h, bw, h, 4), class: 'bar' }));
      }
      g.appendChild(svgEl('text', { x: cx, y: H - 8, class: 'tick', 'text-anchor': 'middle' }, dayTick(d.label)));
      svg.appendChild(g);
    });
    container.appendChild(svg);
  }

  /* Horizontal bars with the label where reading starts and the value at the bar end. */
  function renderBars(container, items, unit) {
    container.textContent = '';
    var rowH = 26, top = 4, labelW = 110, valueW = 44, W = 360;
    var H = top * 2 + rowH * items.length;
    var side = rtl() ? -1 : 1;               // the direction the bars grow in
    var edge = rtl() ? W : 0;                // the side with the labels
    var x0 = edge + side * (labelW + 6);     // the baseline
    var plotW = W - labelW - valueW;
    var anchor = rtl() ? 'end' : 'start';
    var max = Math.max.apply(null, items.map(function (d) { return d.value; })) || 1;
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart-svg', role: 'img', 'aria-label': barsSummary(items, unit) });

    items.forEach(function (d, i) {
      var y = top + i * rowH;
      var g = svgEl('g', { class: 'mark' });
      g.appendChild(svgEl('title', null, d.label + ': ' + d.value + ' ' + unit));
      g.appendChild(svgEl('rect', { x: 0, y: y, width: W, height: rowH, class: 'hit' }));
      g.appendChild(svgEl('text', { x: edge + side * 4, y: y + rowH / 2 + 4, class: 'label', 'text-anchor': anchor }, d.label));
      var w = (d.value / max) * plotW;
      if (w > 0) g.appendChild(svgEl('path', { d: hBarPath(x0, y + 5, w, rowH - 10, 4, side), class: 'bar' }));
      g.appendChild(svgEl('text', { x: x0 + side * (w + 6), y: y + rowH / 2 + 4, class: 'value', 'text-anchor': anchor }, String(d.value)));
      svg.appendChild(g);
    });
    svg.appendChild(svgEl('line', { x1: x0, x2: x0, y1: top, y2: H - top, class: 'baseline' }));
    container.appendChild(svg);
  }

  function renderTable(container, headers, rows) {
    container.textContent = '';
    var table = document.createElement('table');
    table.className = 'chart-table';
    var tr = document.createElement('tr');
    headers.forEach(function (h) { var th = document.createElement('th'); th.textContent = h; tr.appendChild(th); });
    table.appendChild(tr);
    rows.forEach(function (r) {
      var row = document.createElement('tr');
      r.forEach(function (c) { var td = document.createElement('td'); td.textContent = c; row.appendChild(td); });
      table.appendChild(row);
    });
    container.appendChild(table);
  }

  function empty(container, text) {
    container.textContent = '';
    var p = document.createElement('p');
    p.className = 'muted';
    p.textContent = text;
    container.appendChild(p);
  }

  /* Render all charts into the elements with the given ids. */
  function renderAll(state, todayISO, asTable) {
    var data = chartData(state, todayISO);
    var hours = document.getElementById('chart-hours');
    var status = document.getElementById('chart-status');
    var course = document.getElementById('chart-course');

    if (!data.hoursByDay.length) empty(hours, tr('אין עדיין תוכנית מאושרת.'));
    else if (asTable) renderTable(hours, [tr('יום'), tr('שעות מתוכננות'), tr('שעות פנויות')],
      data.hoursByDay.map(function (d) { return [d.label + ' ' + root.Studeniqu.i18n.shortDate(d.date), d.planned, d.capacity]; }));
    else renderColumns(hours, data.hoursByDay, tr('שעות'));

    if (!state.tasks.length) empty(status, tr('אין עדיין משימות.'));
    else if (asTable) renderTable(status, [tr('סטטוס'), tr('משימות')], data.tasksByStatus.map(function (d) { return [d.label, d.value]; }));
    else renderBars(status, data.tasksByStatus, tr('משימות'));

    if (!data.remainingByCourse.length) empty(course, tr('אין שעות למידה שנותרו (או שחסר משך משוער).'));
    else if (asTable) renderTable(course, [tr('קורס'), tr('שעות שנותרו')], data.remainingByCourse.map(function (d) { return [d.label, d.value]; }));
    else renderBars(course, data.remainingByCourse, tr('שעות'));

    return data;
  }

  root.Studeniqu.charts = { chartData: chartData, renderAll: renderAll, columnsSummary: columnsSummary, barsSummary: barsSummary };
})(window);
