/* Export to Excel: the tasks and the approved plan as a real .xlsx file, and the tasks alone as .csv, in the app's language.
   Pure functions, no DOM access and no library: an .xlsx is a ZIP of small XML files. */
(function (root) {
  'use strict';
  root.Studeniqu = root.Studeniqu || {};

  var STATUS = { todo: 'לביצוע', doing: 'בתהליך', done: 'הושלם' };
  var MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  var REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  var XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  // Cell styles: the index is the position in cellXfs in stylesXml.
  var TEXT = 1, HEAD = 2, DATE = 3, NUMBER = 4, TOTAL = 5;

  function tr(key, values) { return root.Studeniqu.i18n.t(key, values); }

  function escape(text) {
    return String(text).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* Excel counts days from 1899-12-30. */
  function dateNumber(iso) {
    var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return p ? Date.UTC(+p[1], p[2] - 1, +p[3]) / 86400000 + 25569 : null;
  }

  function byDue(tasks) {
    return tasks.slice().sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; });
  }

  /* One CSV cell. A text that a spreadsheet would run as a formula gets a leading apostrophe; quotes are doubled. */
  function csvCell(value) {
    var text = value == null ? '' : String(value);
    if (typeof value === 'string' && /^\s*[=+\-@]/.test(text)) text = "'" + text;
    return /[",;\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }

  /* The task table as CSV, by due date. Dates are YYYY-MM-DD; the BOM makes Excel read Hebrew and Arabic correctly. */
  function csv(state) {
    var Pr = root.Studeniqu.priority;
    var rows = [[tr('שם המשימה'), tr('קורס'), tr('מועד הגשה'), tr('משך משוער (שעות)'), tr('סטטוס'), tr('עדיפות'), tr('תתי-משימות')]];
    byDue(state.tasks).forEach(function (t) {
      var level = Pr.LEVELS.filter(function (l) { return l.value === Pr.of(t); })[0];
      rows.push([t.title, t.course || '', t.due || '', t.estHours, tr(STATUS[t.status] || STATUS.todo), tr(level.label),
        (t.subtasks || []).map(function (s) { return (s.done ? '✓ ' : '○ ') + s.title; }).join('; ')]);
    });
    return '\uFEFF' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  }

  /* The two sheets as rows of cells: a string, { date }, { number } or { sum }. */
  function sheets(state) {
    var tasks = byDue(state.tasks);
    var list = {
      name: tr('משימות ומועדים'), widths: [34, 22, 14, 18, 14, 44],
      head: [tr('שם המשימה'), tr('קורס'), tr('מועד הגשה'), tr('משך משוער (שעות)'), tr('סטטוס'), tr('תתי-משימות')],
      rows: tasks.map(function (t) {
        return [t.title, t.course || '', { date: t.due }, { number: t.estHours }, tr(STATUS[t.status] || STATUS.todo),
          (t.subtasks || []).map(function (s) { return (s.done ? '✓ ' : '○ ') + s.title; }).join('\n')];
      })
    };
    var plan = {
      name: tr('תוכנית מאושרת'), widths: [14, 14, 34, 22, 12],
      head: [tr('תאריך'), tr('יום'), tr('שם המשימה'), tr('קורס'), tr('שעות למידה')], rows: []
    };
    var total = 0;
    ((state.approvedPlan && state.approvedPlan.days) || []).forEach(function (d) {
      (d.sessions || []).forEach(function (s) {
        var task = state.tasks.filter(function (t) { return t.id === s.taskId; })[0];
        total += s.hours;
        plan.rows.push([{ date: d.date }, root.Studeniqu.planner.dayName(root.Studeniqu.planner.weekday(d.date)),
          s.title, s.course || (task && task.course) || '', { number: s.hours }]);
      });
    });
    if (plan.rows.length) plan.total = [tr('סה״כ'), '', '', '', { sum: Math.round(total * 100) / 100 }];
    else plan.rows.push([tr('עדיין אין תוכנית מאושרת.')]);
    return [list, plan];
  }

  function cellXml(value, ref, style, rows) {
    var open = '<c r="' + ref + '" s="';
    if (value && typeof value === 'object') {
      if ('sum' in value) return open + style + '"><f>SUM(' + ref[0] + '2:' + ref[0] + (rows + 1) + ')</f><v>' + value.sum + '</v></c>';
      var n = 'date' in value ? dateNumber(value.date) : value.number;
      var s = 'date' in value ? DATE : NUMBER;
      return typeof n === 'number' && isFinite(n) ? open + s + '"><v>' + n + '</v></c>' : open + s + '"/>';
    }
    // Always text, so a title such as "=1+1" is never run as a formula.
    return value === '' ? open + style + '"/>' : open + style + '" t="inlineStr"><is><t xml:space="preserve">' + escape(value) + '</t></is></c>';
  }

  function sheetXml(sheet, rtl, first) {
    var last = 'ABCDEFGH'[sheet.head.length - 1];
    function row(cells, number, style) {
      return '<row r="' + number + '"' + (style === HEAD ? ' ht="22" customHeight="1"' : '') + '>' +
        cells.map(function (c, i) { return cellXml(c, 'ABCDEFGH'[i] + number, style, sheet.rows.length); }).join('') + '</row>';
    }
    var rows = [row(sheet.head, 1, HEAD)].concat(sheet.rows.map(function (r, i) { return row(r, i + 2, TEXT); }));
    if (sheet.total) rows.push(row(sheet.total, sheet.rows.length + 2, TOTAL));
    return XML + '<worksheet xmlns="' + MAIN + '"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
      '<sheetViews><sheetView workbookViewId="0"' + (rtl ? ' rightToLeft="1"' : '') + (first ? ' tabSelected="1"' : '') +
      '><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<cols>' + sheet.widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols>' +
      '<sheetData>' + rows.join('') + '</sheetData>' +
      '<autoFilter ref="A1:' + last + (sheet.rows.length + 1) + '"/>' +
      '<pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>';
  }

  function stylesXml() {
    function xf(num, font, fill, align) {
      return '<xf numFmtId="' + num + '" fontId="' + font + '" fillId="' + fill + '" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">' +
        '<alignment vertical="center"' + align + '/></xf>';
    }
    var side = ['left', 'right', 'top', 'bottom'].map(function (s) { return '<' + s + ' style="thin"><color rgb="FFE8D5C8"/></' + s + '>'; }).join('');
    return XML + '<styleSheet xmlns="' + MAIN + '"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>' +
      '<fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FF2B1D14"/><name val="Arial"/></font></fonts>' +
      '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFFFB48A"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF1E8"/></patternFill></fill></fills>' +
      '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>' + side + '<diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      xf(0, 0, 0, ' wrapText="1"') + xf(0, 1, 2, ' horizontal="center"') + xf(164, 0, 0, ' horizontal="center"') + xf(0, 0, 0, ' horizontal="center"') + xf(0, 1, 3, ' horizontal="center"') +
      '</cellXfs></styleSheet>';
  }

  function files(state) {
    var list = sheets(state), rtl = root.Studeniqu.i18n.rtl(), type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    var out = {
      '[Content_Types].xml': XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="' + type + 'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="' + type + 'styles+xml"/>' +
        list.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + type + 'worksheet+xml"/>'; }).join('') + '</Types>',
      '_rels/.rels': XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + REL + '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml': XML + '<workbook xmlns="' + MAIN + '" xmlns:r="' + REL + '"><sheets>' +
        list.map(function (s, i) { return '<sheet name="' + escape(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>',
      'xl/_rels/workbook.xml.rels': XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        list.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + REL + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
        '<Relationship Id="rId' + (list.length + 1) + '" Type="' + REL + '/styles" Target="styles.xml"/></Relationships>',
      'xl/styles.xml': stylesXml()
    };
    list.forEach(function (s, i) { out['xl/worksheets/sheet' + (i + 1) + '.xml'] = sheetXml(s, rtl, i === 0); });
    return out;
  }

  function crc32(bytes) {
    var crc = -1;
    for (var i = 0; i < bytes.length; i++) {
      crc ^= bytes[i];
      for (var k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xEDB88320 : crc >>> 1;
    }
    return (crc ^ -1) >>> 0;
  }

  /* A ZIP without compression: { name: text } to bytes. */
  function zip(entries) {
    var utf8 = new TextEncoder();
    var items = Object.keys(entries).map(function (name) {
      var data = utf8.encode(entries[name]);
      return { name: utf8.encode(name), data: data, crc: crc32(data) };
    });
    var size = items.reduce(function (n, f) { return n + 76 + 2 * f.name.length + f.data.length; }, 22);
    var out = new Uint8Array(size), view = new DataView(out.buffer), at = 0;
    function put(numbers) { numbers.forEach(function (n) { view['setUint' + n[0]](at, n[1], true); at += n[0] / 8; }); }
    function bytes(b) { out.set(b, at); at += b.length; }
    function common(f) { // version, flags (UTF-8 names), method, time, date (1980-01-01), checksum, sizes, name length
      put([[16, 20], [16, 0x0800], [16, 0], [16, 0], [16, 0x21], [32, f.crc], [32, f.data.length], [32, f.data.length], [16, f.name.length], [16, 0]]);
    }
    items.forEach(function (f) { f.at = at; put([[32, 0x04034b50]]); common(f); bytes(f.name); bytes(f.data); });
    var dir = at;
    items.forEach(function (f) {
      put([[32, 0x02014b50], [16, 20]]); common(f);
      put([[16, 0], [16, 0], [16, 0], [32, 0], [32, f.at]]); bytes(f.name);
    });
    put([[32, 0x06054b50], [16, 0], [16, 0], [16, items.length], [16, items.length], [32, at - dir], [32, dir], [16, 0]]);
    return out;
  }

  /* The bytes of the .xlsx file. */
  function workbook(state) { return zip(files(state)); }

  root.Studeniqu.excel = { TYPE: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', sheets: sheets, files: files, workbook: workbook, csv: csv };
})(window);
