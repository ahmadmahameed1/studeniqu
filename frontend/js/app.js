/* STUDENIQU app: state, sign-in, saving to the account and rendering. */
(function () {
  'use strict';

  var P = window.Studeniqu.planner;
  var I = window.Studeniqu.i18n;
  var tr = I.t;
  var Chat = window.Studeniqu.chat;
  var Cloud = window.Studeniqu.cloud;
  var KEY = 'studeniqu.v1';  // where earlier versions kept data in the browser; offered for import after sign-in
  var STATUS = { todo: 'לביצוע', doing: 'בתהליך', done: 'הושלם' };

  var defaultAvailability = { 0: 3, 1: 3, 2: 3, 3: 3, 4: 3, 5: 2, 6: 0 };

  var state = emptyState();
  var user = null;           // signed-in Neon Auth user
  var M = window.Studeniqu.metrics;
  var draft = null;          // {plan, options, startedAt, changes}
  var editingId = null;
  var statusFilter = 'all'; // task list status filter; not saved
  var courseFilter = 'all'; // task list course filter; not saved
  var priorityFilter = 'all'; // task list priority filter; not saved
  var sortReversed = false; // task list order flipped; not saved

  /* ---------- storage: the user's account in the database ---------- */

  function emptyState() {
    return { tasks: [], availability: Object.assign({}, defaultAvailability), approvedPlan: null, planningSessions: [] };
  }

  /* Data an earlier version saved in this browser, or null if there is nothing worth importing. */
  function readLocal() {
    try {
      var data = JSON.parse(localStorage.getItem(KEY));
      if (!data || !Array.isArray(data.tasks) || !data.tasks.length) return null;
      return {
        tasks: data.tasks,
        availability: Object.assign({}, defaultAvailability, data.availability || {}),
        approvedPlan: data.approvedPlan || null,
        planningSessions: Array.isArray(data.planningSessions) ? data.planningSessions : []
      };
    } catch (e) {
      return null;
    }
  }

  var saveTimer = null;
  var saving = false;
  var pending = false;
  var clearLocalAfterSave = false;

  function syncStatus(text) { $('sync-status').textContent = text; }

  /* Changes are sent to the API shortly after they happen (several quick changes become one save). */
  /* Task priorities stay in this browser: the API and the database do not have the field yet. */
  var Pr = window.Studeniqu.priority;
  function priorityKey() { return 'studeniqu.priority.' + ((user && (user.id || user.email)) || 'guest'); }
  function storePriorities() {
    try { localStorage.setItem(priorityKey(), JSON.stringify(Pr.toMap(state.tasks))); } catch (e) { /* storage full or blocked: works for this visit */ }
  }
  function loadPriorities() {
    try { Pr.applyMap(state.tasks, JSON.parse(localStorage.getItem(priorityKey()))); } catch (e) { /* nothing stored */ }
  }

  function save() {
    if (!user) return;
    storePriorities();
    pending = true;
    syncStatus(tr('שומר…'));
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 500);
  }

  function flush() {
    if (saving) { saveTimer = setTimeout(flush, 300); return; }
    if (!pending || !user) return;
    pending = false;
    saving = true;
    Cloud.saveState(JSON.parse(JSON.stringify(state))).then(function () {
      saving = false;
      if (clearLocalAfterSave) {
        try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
        clearLocalAfterSave = false;
      }
      if (!pending) syncStatus(tr('נשמר בחשבון ✓'));
    }, function (err) {
      saving = false;
      if (err && err.status === 400) {
        syncStatus(tr('השינוי האחרון לא נשמר: הנתונים אינם תקינים.'));
        return;
      }
      pending = true;
      syncStatus(tr('השמירה נכשלה. ננסה שוב בעוד כמה שניות…'));
      saveTimer = setTimeout(flush, 5000);
    });
  }

  window.addEventListener('beforeunload', function (e) {
    if (pending || saving) { e.preventDefault(); e.returnValue = ''; }
  });

  function today() { return P.toISO(new Date()); }

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  /* ---------- DOM helpers ---------- */

  function $(id) { return document.getElementById(id); }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'text') node.textContent = attrs[k];
      else if (k === 'class') node.className = attrs[k];
      else if (k.indexOf('on') === 0) node.addEventListener(k.slice(2), attrs[k]);
      else node.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) node.appendChild(c); });
    return node;
  }

  /*
   * Keyboard focus (WCAG 2.4.3). Re-rendering a list replaces its elements, which would drop focus
   * to <body>. Controls that re-render carry data-focus="<key>"; we remember the focused key and
   * focus the matching new element afterwards.
   */
  function focusedKey() {
    var a = document.activeElement;
    return a && a.getAttribute ? a.getAttribute('data-focus') : null;
  }
  function restoreFocus(key, fallbackId) {
    var target = key && document.querySelector('[data-focus="' + key + '"]');
    if (!target && fallbackId) target = $(fallbackId);
    if (target) target.focus();
  }
  function moveFocus(id) {
    var node = $(id);
    if (!node) return;
    node.focus();
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    node.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
  }

  function formatDate(iso) {
    return tr('יום {d} {date}', { d: P.dayName(P.weekday(iso)), date: I.shortDate(iso) });
  }

  /* ---------- undo for the last deleted task (until the page is left) ---------- */

  var Undo = window.Studeniqu.undo;
  var undo = null; // { state, removed, finished, restored }; only for the data it was deleted from

  function deleteTask(task) {
    var r = Undo.remove(state.tasks, task.id);
    if (!r.removed) return;
    undo = { state: state, removed: r.removed, finished: ((achStore() || {}).log || {})[task.id] || null, restored: false };
    state.tasks = r.tasks;
    if (editingId === task.id) resetForm();
    save(); render();
    moveFocus('tasks-title'); // the task is gone; the undo button is next after the list heading
  }

  function undoDelete() {
    if (!undo || undo.state !== state || undo.restored) return;
    var task = undo.removed.task;
    state.tasks = Undo.restore(state.tasks, undo.removed);
    undo.restored = true;
    if (undo.finished) { // a finished task comes back with the date it was finished on
      var ach = achStore() || {};
      ach.log = Object.assign({}, ach.log);
      ach.log[task.id] = undo.finished;
      try { localStorage.setItem(achKey(), JSON.stringify(ach)); } catch (e) { /* storage blocked */ }
    }
    save(); render();
    restoreFocus('edit-' + task.id, 'tasks-title'); // the search or a filter may hide it
  }

  function renderUndo() {
    if (undo && undo.state !== state) undo = null; // other data was loaded: sample, backup, reset or another account
    $('undo-text').textContent = !undo ? '' : undo.restored ?
      tr('המשימה "{title}" חזרה לרשימה.', { title: undo.removed.task.title }) :
      tr('המשימה "{title}" נמחקה.', { title: undo.removed.task.title });
    $('undo-btn').hidden = !undo || undo.restored;
    $('undo-close').hidden = !undo;
  }
  $('undo-btn').addEventListener('click', undoDelete);
  $('undo-close').addEventListener('click', function () { undo = null; renderUndo(); moveFocus('tasks-title'); });

  /* ---------- tasks ---------- */

  function findTask(id) { return state.tasks.filter(function (t) { return t.id === id; })[0]; }

  /* Tasks in the order chosen in "מיון לפי" (not saved). Done tasks always go last. */
  function sortedTasks() {
    return window.Studeniqu.search.sortTasks(state.tasks, $('task-sort').value, today(), P.remainingHours, sortReversed);
  }

  /* Button that shows the current order and flips it; hidden for the "smart" sort. */
  function renderSortDirection() {
    var button = $('task-sort-dir');
    var order = window.Studeniqu.search.sortOrderText($('task-sort').value, sortReversed);
    button.hidden = !order;
    button.textContent = order ? '⇅ ' + order : '';
    button.setAttribute('aria-label', order ? tr('סדר המיון: {order}. לחיצה הופכת את הסדר', { order: order }) : tr('הפיכת סדר המיון'));
  }

  function renderSortOptions() {
    var select = $('task-sort');
    var chosen = select.value;
    select.textContent = '';
    window.Studeniqu.search.SORT_OPTIONS.forEach(function (o) {
      select.appendChild(el('option', { value: o.value, text: tr(o.label) }));
    });
    if (chosen) select.value = chosen;
  }

  function resetForm() {
    editingId = null;
    $('task-form').reset();
    $('task-submit').textContent = tr('הוספת משימה');
    $('task-cancel').hidden = true;
  }

  function onSubmitTask(e) {
    e.preventDefault();
    var title = $('task-title').value.trim();
    var due = $('task-due').value;
    if (!title || !due) return;
    var hoursRaw = $('task-hours').value;
    var data = {
      title: title,
      course: $('task-course').value.trim(),
      due: due,
      estHours: hoursRaw === '' ? null : Math.max(0, Number(hoursRaw))
    };
    var priority = $('task-priority').value;
    if (editingId) {
      Pr.set(Object.assign(findTask(editingId), data), priority);
    } else {
      state.tasks.push(Pr.set(Object.assign({ id: uid(), status: 'todo', subtasks: [] }, data), priority));
    }
    save();
    resetForm();
    render();
  }

  function startEdit(task) {
    editingId = task.id;
    $('task-title').value = task.title;
    $('task-course').value = task.course || '';
    $('task-due').value = task.due;
    $('task-hours').value = task.estHours == null ? '' : task.estHours;
    $('task-priority').value = Pr.of(task);
    $('task-submit').textContent = tr('שמירת שינויים');
    $('task-cancel').hidden = false;
    $('task-title').focus();
  }

  /* ---------- AI suggestion for one task: hours and steps, saved only after the student approves ---------- */

  var Sug = window.Studeniqu.suggest;
  var suggestion = null; // { id, busy, error, draft }; one at a time

  function askSuggestion(task) {
    if (suggestion && suggestion.busy) return;
    var mine = suggestion = { id: task.id, busy: true, error: '', draft: null };
    renderTasks();
    Cloud.suggestTask(task, today()).then(function (answer) {
      mine.draft = Sug.toDraft(task, answer);
      if (Sug.isEmpty(mine.draft)) {
        mine.draft = null;
        mine.error = tr('אין מספיק מידע להצעה. כותרת מפורטת יותר תעזור, למשל "תרגיל 3 בסטטיסטיקה".');
      }
    }, function (err) { mine.error = Sug.errorText(err && err.status); }).then(function () {
      if (suggestion !== mine) return; // closed, or another account
      mine.busy = false;
      renderTasks();
      if (mine.draft && document.activeElement === document.querySelector('[data-focus="suggest-' + task.id + '"]')) moveFocus('sug-title');
    });
  }

  function closeSuggestion(task) {
    suggestion = null;
    render();
    restoreFocus('suggest-' + task.id, 'tasks-title');
  }

  function renderSuggestion(task) {
    if (!suggestion || suggestion.id !== task.id) return null;
    if (!suggestion.draft) {
      return el('p', { class: 'sug muted', role: 'status', text: suggestion.busy ? tr('ה-AI מכין הצעה…') : suggestion.error });
    }
    var d = suggestion.draft;
    var parts = [el('h4', { id: 'sug-title', tabindex: '-1', text: tr('הצעת AI, עוד לא נשמרה') })];
    if (d.reason) parts.push(el('p', { class: 'muted small', text: d.reason }));
    if (d.hours !== '') {
      var useHours = el('input', { type: 'checkbox', id: 'sug-use-hours', onchange: function (e) { d.useHours = e.target.checked; } });
      useHours.checked = d.useHours;
      var hours = el('input', { type: 'number', id: 'sug-hours', min: '0.5', max: '200', step: '0.5', value: d.hours,
        'aria-label': tr('שעות עבודה מוצעות'), oninput: function (e) { d.hours = e.target.value; } });
      parts.push(el('div', { class: 'sug-hours' }, [
        el('label', { class: 'inline' }, [useHours, document.createTextNode(' ' + tr('שעות עבודה:'))]), hours,
        task.estHours > 0 ? el('span', { class: 'muted small', text: tr('עכשיו: {n}', { n: task.estHours }) }) : null
      ]));
    }
    if (d.steps.length) {
      parts.push(el('ul', { class: 'subtasks', 'aria-label': tr('תתי-משימות מוצעות') }, d.steps.map(function (s) {
        var cb = el('input', { type: 'checkbox', onchange: function (e) { s.selected = e.target.checked; } });
        cb.checked = s.selected;
        return el('li', null, [el('label', { class: 'inline' }, [cb, document.createTextNode(' ' + s.title)])]);
      })));
    }
    var error = el('p', { class: 'note warn', role: 'alert', hidden: 'hidden' });
    parts.push(error, el('div', { class: 'task-actions' }, [
      el('button', { type: 'button', class: 'btn small primary', id: 'sug-approve', text: tr('הוספה למשימה'), onclick: function () {
        var res = Sug.apply(task, d);
        if (res.error) { error.textContent = res.error; error.hidden = false; return; }
        task.estHours = res.estHours;
        task.subtasks = res.subtasks;
        save();
        closeSuggestion(task);
      } }),
      el('button', { type: 'button', class: 'btn small', id: 'sug-cancel', text: tr('ביטול'), onclick: function () { closeSuggestion(task); } })
    ]));
    return el('div', { class: 'sug', role: 'group', 'aria-labelledby': 'sug-title' }, parts);
  }

  /* Text nodes with the searched text in <mark>. Built from text only, never HTML. */
  function highlighted(text) {
    return window.Studeniqu.search.matchParts(text, $('task-search').value).map(function (p) {
      return p.hit ? el('mark', { text: p.text }) : document.createTextNode(p.text);
    });
  }

  function renderTask(task) {
    var t0 = today();
    var overdue = P.isOverdue(task, t0);
    var subs = task.subtasks || [];
    var doneSubs = subs.filter(function (s) { return s.done; }).length;
    var countdown = P.dueLabel(task, t0);
    var soon = !overdue && countdown && P.daysUntil(task.due, t0) <= 1;

    var meta = el('div', { class: 'task-meta' }, [
      el('span', null, (task.course ? highlighted(I.iso(task.course)) : []).concat(
        document.createTextNode((task.course ? ' · ' : '') + tr('הגשה: {date}', { date: formatDate(task.due) })))),
      countdown ? el('span', { class: overdue ? 'late' : soon ? 'soon' : '', text: ' · ' + countdown }) : null,
      el('span', { text: ' · ' + (task.estHours > 0 ? tr('{n} שעות', { n: task.estHours }) : tr('חסר משך')) }),
      subs.length ? el('span', { text: ' · ' + tr('{done}/{n} תתי-משימות', { done: doneSubs, n: subs.length }) }) : null
    ]);

    var status = el('select', { 'aria-label': tr('סטטוס המשימה {title}', { title: task.title }), 'data-focus': 'status-' + task.id, onchange: function (e) {
      task.status = e.target.value; save(); render();
    } });
    Object.keys(STATUS).forEach(function (k) {
      var o = el('option', { value: k, text: tr(STATUS[k]) });
      if (task.status === k) o.selected = true;
      status.appendChild(o);
    });

    var priority = el('select', { class: 'priority ' + Pr.of(task), 'aria-label': tr('עדיפות המשימה {title}', { title: task.title }),
      'data-focus': 'priority-' + task.id, onchange: function (e) { Pr.set(task, e.target.value); save(); render(); } });
    Pr.LEVELS.forEach(function (l) { priority.appendChild(el('option', { value: l.value, text: tr(l.label) })); });
    priority.value = Pr.of(task);

    var actions = el('div', { class: 'task-actions' }, [
      status,
      priority,
      aiOn && task.status !== 'done' ? el('button', { type: 'button', class: 'btn small', text: tr('✨ הצעת AI'),
        'aria-label': tr('הצעת AI לשעות ולתתי-משימות של {title}', { title: task.title }), 'data-focus': 'suggest-' + task.id,
        onclick: function () { askSuggestion(task); } }) : null,
      el('button', { type: 'button', class: 'btn small', text: tr('עריכה'), 'aria-label': tr('עריכת המשימה {title}', { title: task.title }),
        'data-focus': 'edit-' + task.id, onclick: function () { startEdit(task); } }),
      el('button', { type: 'button', class: 'btn small danger', text: tr('מחיקה'), 'aria-label': tr('מחיקת המשימה {title}', { title: task.title }),
        onclick: function () {
          if (!confirm(tr('למחוק את "{title}"?', { title: task.title }))) return;
          deleteTask(task);
        } })
    ]);

    var subList = el('ul', { class: 'subtasks', 'aria-label': tr('תתי-משימות של {title}', { title: task.title }) });
    subs.forEach(function (s, i) {
      var cb = el('input', { type: 'checkbox', 'aria-label': s.title, 'data-focus': 'sub-' + task.id + '-' + i, onchange: function (e) {
        s.done = e.target.checked; save(); render();
      } });
      cb.checked = !!s.done;
      subList.appendChild(el('li', { class: s.done ? 'done' : '' }, [
        cb,
        el('span', { 'aria-hidden': 'true' }, highlighted(s.title)), // the checkbox already reads the title
        el('button', { type: 'button', class: 'btn small', text: '✕', 'aria-label': tr('מחיקת תת-המשימה {title}', { title: s.title }), onclick: function () {
          subs.splice(i, 1); save(); render();
          restoreFocus('subinput-' + task.id, 'tasks-title');
        } })
      ]));
    });

    var subInput = el('input', { placeholder: tr('תת-משימה חדשה'), maxlength: '120', 'aria-label': tr('תת-משימה חדשה עבור {title}', { title: task.title }),
      'data-focus': 'subinput-' + task.id });
    var subForm = el('form', { class: 'sub-form', onsubmit: function (e) {
      e.preventDefault();
      var v = subInput.value.trim();
      if (!v) return;
      task.subtasks = subs.concat([{ title: v, done: false }]);
      save(); render();
    } }, [subInput, el('button', { type: 'submit', class: 'btn small', text: tr('הוספה'), 'aria-label': tr('הוספת תת-משימה ל{title}', { title: task.title }),
      'data-focus': 'subadd-' + task.id })]);

    return el('li', { class: 'task tint' + Living.tint(state.tasks, task.course) + (overdue ? ' overdue' : '') + (task.status === 'done' ? ' done' : '') }, [
      el('div', { class: 'task-head' }, [
        el('div', null, [el('h3', { class: 'task-title' }, highlighted(task.title)), meta]),
        actions
      ]),
      subList,
      task.status === 'done' ? null : subForm,
      task.status === 'done' ? null : renderSuggestion(task)
    ]);
  }

  function renderTasks() {
    var list = $('task-list');
    var key = list.contains(document.activeElement) ? focusedKey() : null;
    list.textContent = '';
    var S = window.Studeniqu.search;
    var t0 = today();
    var found = S.filterTasks(sortedTasks(), $('task-search').value);
    renderCourseFilter(S.courseOptions(state.tasks, found));
    renderSortDirection();
    var ofCourse = S.filterByCourse(found, courseFilter);
    renderPriorityFilter(S.priorityOptions(ofCourse));
    var matching = S.filterByPriority(ofCourse, priorityFilter);
    var shown = S.filterByStatus(matching, statusFilter, t0);
    shown.forEach(function (t) { list.appendChild(renderTask(t)); });
    $('task-empty').hidden = state.tasks.length > 0;
    $('task-no-results').hidden = !(state.tasks.length > 0 && shown.length === 0);
    $('task-result-count').textContent = S.resultText(shown.length, state.tasks.length);
    renderStatusFilter(S.statusCounts(matching, t0));
    if (key) restoreFocus(key, 'tasks-title');
  }

  /* Course filter. When the chosen course no longer has tasks, the list goes back to all courses. */
  function renderCourseFilter(options) {
    var select = $('task-course-filter');
    if (!options.some(function (o) { return o.value === courseFilter; })) courseFilter = 'all';
    select.textContent = '';
    options.forEach(function (o) {
      select.appendChild(el('option', { value: o.value, text: I.iso(o.label) + ' (' + o.count + ')' }));
    });
    select.value = courseFilter;
  }

  /* Priority filter. The counts follow the search and the course. */
  function renderPriorityFilter(options) {
    var select = $('task-priority-filter');
    select.textContent = '';
    options.forEach(function (o) { select.appendChild(el('option', { value: o.value, text: o.label + ' (' + o.count + ')' })); });
    select.value = priorityFilter;
  }

  /* Status filter radios with live counts. The counts follow the search and the course; the choice is not saved. */
  function renderStatusFilter(counts) {
    var box = $('status-filter');
    var hadFocus = box.contains(document.activeElement);
    box.textContent = '';
    window.Studeniqu.search.STATUS_FILTERS.forEach(function (f) {
      var input = el('input', { type: 'radio', name: 'status-filter', value: f.value,
        'data-focus': 'filter-' + f.value,
        onchange: function () { statusFilter = f.value; renderTasks(); } });
      input.checked = f.value === statusFilter;
      box.appendChild(el('label', { class: 'inline chip-option' }, [input, document.createTextNode(' ' + tr(f.label) + ' (' + counts[f.value] + ')')]));
    });
    if (hadFocus) restoreFocus('filter-' + statusFilter, 'tasks-title');
  }

  /* ---------- availability ---------- */

  function renderAvailability() {
    var box = $('availability');
    box.textContent = '';
    P.DAY_NAMES.map(function (n, wd) { return P.dayName(wd); }).forEach(function (name, wd) {
      var input = el('input', { type: 'number', min: '0', max: '24', step: '0.5', value: String(state.availability[wd] || 0),
        onchange: function (e) {
          var v = Math.min(24, Math.max(0, Number(e.target.value) || 0));
          state.availability[wd] = v; e.target.value = v; save();
          renderWeeklyTotal();
        } });
      box.appendChild(el('label', null, [document.createTextNode(name), input]));
    });
    renderWeeklyTotal();
  }

  /* Weekly free hours, and the work left on tasks due in the next 7 days compared with them. */
  function renderWeeklyTotal() {
    var free = P.weeklyHours(state.availability);
    var load = P.weekLoad(state.tasks, today());
    $('avail-total').textContent = free;
    var box = $('week-load');
    box.textContent = P.loadText(free, load);
    box.classList.toggle('short', load > free);
  }

  /* ---------- plans ---------- */

  function renderDays(container, plan) {
    container.textContent = '';
    plan.days.forEach(function (day) {
      var used = Math.round((day.capacity - day.free) * 100) / 100;
      var box = el('div', { class: 'day' }, [
        el('div', { class: 'day-head' }, [
          el('span', { text: formatDate(day.date) }),
          el('span', { class: 'muted', text: tr('{used} / {n} שעות', { used: used, n: day.capacity }) })
        ])
      ]);
      if (!day.sessions.length) box.appendChild(el('div', { class: 'muted', text: day.capacity ? tr('אין מקטעי למידה') : tr('לא מתוכנן') }));
      // One line per task per day; blocks longer than 2 hours are split into sessions.
      var rows = [];
      day.sessions.forEach(function (s) {
        var row = rows.filter(function (r) { return r.taskId === s.taskId; })[0];
        if (row) { row.hours = Math.round((row.hours + s.hours) * 100) / 100; row.count++; }
        else rows.push({ taskId: s.taskId, title: s.title, course: s.course, hours: s.hours, count: 1 });
      });
      rows.forEach(function (r) {
        box.appendChild(el('div', { class: 'session' }, [
          el('span', { text: I.iso(r.title + (r.course ? ' (' + r.course + ')' : '')) }),
          el('span', { class: 'muted', text: tr('{n} ש׳', { n: r.hours }) + (r.count > 1 ? ' · ' + tr('{n} מקטעים עם הפסקה', { n: r.count }) : '') })
        ]));
      });
      container.appendChild(box);
    });
  }

  function renderDraftNotes(plan) {
    var box = $('draft-notes');
    box.textContent = '';
    if (plan.shortfall.length) {
      var ul = el('ul');
      plan.shortfall.forEach(function (s) {
        ul.appendChild(el('li', { text: tr('{title}: חסרות {n} שעות (הגשה {date})', { title: s.title, n: s.hours, date: formatDate(s.due) }) }));
      });
      box.appendChild(el('div', { class: 'note warn' }, [
        el('strong', { text: tr('אין מספיק זמן לכל המשימות.') }),
        ul,
        el('div', { text: tr('אפשרות 1: לאשר את התוכנית כפי שהיא (המשימות הדחופות קודמות). אפשרות 2: להוסיף זמן דרך הצ׳אט, למשל "הוסף 2 שעות ביום חמישי". הזמינות הקבועה לא תשתנה בלי שתבקש/י.') })
      ]));
    }
    if (plan.missingEstimate.length) {
      box.appendChild(el('div', { class: 'note info', text: tr('משימות בלי משך משוער לא נכנסו לתוכנית: {list}. הוסיפו משך בעריכה.', {
        list: plan.missingEstimate.map(function (m) { return m.title; }).join(', ') }) }));
    }
    if (plan.skipped.length) {
      box.appendChild(el('div', { class: 'note info', text: tr('משימות שלא נכללו לפי בקשתך: {list}.', {
        list: plan.skipped.map(function (s) { return s.title; }).join(', ') }) }));
    }
    if (!plan.totalPlanned && !plan.shortfall.length && !plan.missingEstimate.length && !plan.skipped.length) {
      box.appendChild(el('div', { class: 'note info', text: tr('אין משימות פתוחות לתכנן, או שאין זמן פנוי בטווח.') }));
    }
  }

  function addMsg(text, who) {
    var log = $('chat-log');
    log.appendChild(el('div', { class: 'msg ' + who, text: text }));
    log.scrollTop = log.scrollHeight;
  }

  function currentMode() {
    var r = document.querySelector('input[name="mode"]:checked');
    return r ? r.value : 'week';
  }

  function propose(options, intro) {
    var opts = options || Object.assign(P.defaultOptions(), { mode: currentMode() });
    var plan = P.buildPlan(state.tasks, state.availability, opts, today());
    // A chat change (options given) keeps measuring the same planning session; a new proposal starts a new one.
    var prev = options && draft ? draft : null;
    draft = {
      plan: plan,
      options: opts,
      startedAt: prev ? prev.startedAt : Date.now(),
      changes: prev ? prev.changes + 1 : 0
    };
    $('draft').hidden = false;
    renderDraftNotes(plan);
    renderDays($('draft-days'), plan);
    document.querySelector('input[name="mode"][value="' + opts.mode + '"]').checked = true;
    if (intro) {
      aiPending = null; // a request about the previous proposal no longer matters
      $('chat-log').textContent = '';
      addMsg(intro, 'bot');
    }
  }

  var aiOn = false;      // the server has an AI model configured
  var aiPending = null;  // the "thinking" message while a request is running

  function onChat(e) {
    e.preventDefault();
    if (!draft || aiPending) return;
    var text = $('chat-input').value.trim();
    if (!text) return;
    var spoken = voiceText !== null;
    hideVoiceConfirm();
    addMsg((spoken ? tr('(בדיבור)') + ' ' : '') + text, 'user');
    $('chat-input').value = '';
    if (aiOn) askAi(text);
    else showChange(Chat.applyCommand(text, draft.options));
  }

  /*
   * Free text goes to the AI model. If it is unavailable or the daily limit is reached, the local command
   * parser answers instead, so planning never depends on the model.
   */
  function askAi(text) {
    var asked = draft;
    var waiting = el('div', { class: 'msg bot', text: tr('חושב על זה…') });
    aiPending = waiting;
    $('chat-log').appendChild(waiting);
    $('chat-log').scrollTop = $('chat-log').scrollHeight;
    var finish = function (show) {
      waiting.remove();
      if (aiPending === waiting) aiPending = null;
      if (draft === asked) show(); // ignore a late answer: the plan was approved, rejected or proposed again
    };
    Cloud.planChat(text, asked.options, state, today()).then(function (res) {
      finish(function () { showChange(res); });
    }, function (err) {
      finish(function () {
        addMsg(err && err.status === 429 ?
          tr('הגעת למספר בקשות ה-AI להיום. אפשר להמשיך עם פקודות קצרות.') :
          tr('סוכן ה-AI לא זמין כרגע. עניתי לפי זיהוי פקודות.'), 'bot');
        showChange(Chat.applyCommand(text, asked.options));
      });
    });
  }

  function showChange(res) {
    addMsg(res.reply, 'bot');
    if (res.ok) {
      propose(res.options); // focus stays in the chat input
      addMsg(tr('השינוי מוצג בהצעה למעלה ועדיין לא נשמר. כדי לשמור אותו לחצו "אישור ושמירה", או בקשו שינוי נוסף.'), 'bot');
      $('approve-btn').classList.add('attention');
    }
  }

  /* ---------- voice input (Web Speech API) ---------- */

  var Voice = window.Studeniqu.voice;
  var recognizer = null;
  var voiceText = null;  // the last recognized text waiting for the student's confirmation, or null

  function voiceStatus(text) {
    $('voice-status').textContent = text;
    $('voice-status').hidden = !text;
  }

  function hideVoiceConfirm() {
    voiceText = null;
    $('voice-confirm').hidden = true;
  }

  function resetVoice() {
    if (recognizer) recognizer.stop();
    hideVoiceConfirm();
    voiceStatus('');
  }

  function setupVoice() {
    if (!Voice.isSupported(window)) {
      voiceStatus(tr('לבקשות בדיבור פתחו את האתר ב-Chrome או ב-Edge. בדפדפן הזה אפשר להקליד.'));
      return;
    }
    $('voice-btn').hidden = false;
    recognizer = Voice.createRecognizer(window, {
      onState: function (s) {
        var on = s === 'listening';
        $('voice-btn').setAttribute('aria-pressed', on ? 'true' : 'false');
        $('voice-label').textContent = on ? tr('עצירה') : tr('דיבור');
        if (on) voiceStatus(tr('מקשיב… אפשר לומר למשל "בלי יום שישי".'));
      },
      onInterim: function (text) { voiceStatus(text ? tr('שומע: {text}', { text: text }) : ''); },
      onFinal: function (text) {
        voiceStatus('');
        voiceText = text;
        $('chat-input').value = text;
        $('voice-heard').textContent = '"' + text + '"';
        $('voice-confirm').hidden = false;
        $('voice-send').focus();
      },
      onError: function (msg) { voiceStatus(msg); }
    });
  }

  $('voice-btn').addEventListener('click', function () {
    if (!recognizer || !draft) return;
    if (recognizer.listening()) { recognizer.stop(); return; }
    hideVoiceConfirm();
    recognizer.start();
  });
  $('voice-send').addEventListener('click', function () {
    if (typeof $('chat-form').requestSubmit === 'function') $('chat-form').requestSubmit();
    else onChat({ preventDefault: function () {} });
  });
  $('voice-retry').addEventListener('click', function () {
    hideVoiceConfirm();
    $('chat-input').value = '';
    if (recognizer) recognizer.start();
  });
  $('voice-cancel').addEventListener('click', function () {
    hideVoiceConfirm();
    $('chat-input').value = '';
    voiceStatus(tr('הבקשה בוטלה. התוכנית לא השתנתה.'));
  });

  function approve() {
    if (!draft) return;
    resetVoice();
    $('approve-btn').classList.remove('attention');
    var now = Date.now();
    state.approvedPlan = Object.assign({}, draft.plan, { approvedAt: new Date(now).toISOString() });
    state.planningSessions = (state.planningSessions || []).concat([{
      approvedAt: new Date(now).toISOString(),
      mode: draft.options.mode,
      seconds: M.durationSeconds(draft.startedAt, now),
      changes: draft.changes
    }]).slice(-200);
    draft = null;
    $('draft').hidden = true;
    save();
    render();
    moveFocus('approved-title');
  }

  function reject() {
    resetVoice();
    $('approve-btn').classList.remove('attention');
    draft = null;
    $('draft').hidden = true;
    moveFocus('propose-btn');
  }

  function renderApproved() {
    var plan = state.approvedPlan;
    $('approved').hidden = !plan;
    if (!plan) return;
    var at = new Date(plan.approvedAt);
    var date = { date: I.shortDate(P.toISO(at)) };
    $('approved-meta').textContent = plan.mode === 'day' ? tr('(יומית, אושרה {date})', date) : tr('(שבועית, אושרה {date})', date);
    var timing = M.summaryText(state.planningSessions);
    $('planning-time').textContent = timing;
    $('planning-time').hidden = !timing;
    renderDays($('approved-days'), plan);
  }

  /* "מה לומדים היום": today's sessions from the approved plan, with each task's current status. */
  /* Upcoming exams, closest first. Display only. */
  function renderExams() {
    var list = window.Studeniqu.notify.upcomingExams(state.tasks, today());
    $('exams-empty').hidden = list.length > 0;
    var ul = $('exams-list');
    ul.hidden = !list.length;
    ul.textContent = '';
    list.forEach(function (x) {
      var t = x.task;
      var hours = !x.hours ? '' : x.hours === 1 ? tr('נשארה שעת למידה אחת') : tr('נשארו {n} שעות למידה', { n: x.hours });
      ul.appendChild(el('li', { class: x.days <= 3 ? 'soon' : '' }, [
        el('span', { class: 'exam-when', text: x.when }),
        el('span', { class: 'exam-main' }, [
          el('span', { class: 'exam-title', text: t.title }),
          el('span', { class: 'exam-meta', text: [t.course ? I.iso(t.course) : '', formatDate(t.due), hours].filter(Boolean).join(' · ') })
        ]),
        el('button', { type: 'button', class: 'btn small', text: tr('עריכה'), 'aria-label': tr('עריכת המשימה {title}', { title: t.title }),
          onclick: function () { startEdit(t); } })
      ]));
    });
  }

  function renderToday() {
    var list = P.todaySessions(state.approvedPlan, state.tasks, today());
    $('today-text').textContent = P.todayText(!!state.approvedPlan, list);
    var ul = $('today-list');
    ul.textContent = '';
    list.forEach(function (s) {
      ul.appendChild(el('li', { class: s.done ? 'done' : '' }, [
        el('span', { class: 'today-title', text: s.title }),
        el('span', { class: 'today-meta', text: (s.course ? I.iso(s.course) + ' · ' : '') + (s.hours === 1 ? tr('שעה אחת') : tr('{n} שעות', { n: s.hours })) + (s.done ? ' · ' + tr('הושלם') : '') })
      ]));
    });
  }

  /* ---------- focus timer (pomodoro.js; kept per user in this browser) ---------- */

  var Pomo = window.Studeniqu.pomodoro;
  var pomoMemory = null; // used when the browser blocks storage
  var pomoTimer = null;
  function pomoKey() { return 'studeniqu.pomodoro.' + ((user && (user.id || user.email)) || 'guest'); }
  function pomoLoad() {
    var data = pomoMemory;
    try { data = JSON.parse(localStorage.getItem(pomoKey())) || pomoMemory; } catch (e) { /* storage blocked or damaged */ }
    return Pomo.clean(data, today());
  }
  function pomoStore(s) {
    try { localStorage.setItem(pomoKey(), JSON.stringify(s)); pomoMemory = null; } catch (e) { pomoMemory = s; } // works for this visit
  }
  function pomoSave(s) { pomoStore(s); renderPomodoro(); }
  window.addEventListener('storage', function (e) { // changed in another tab
    if (e.key === pomoKey() && !$('app-view').hidden) renderPomodoroLists();
  });

  /* Every step reads the stored record, so two open tabs show one timer and a round is counted once. */
  function renderPomodoro() {
    clearTimeout(pomoTimer);
    var now = Date.now();
    var r = Pomo.tick(pomoLoad(), now, today());
    var s = r.state;
    if (r.finished) {
      pomoStore(s);
      showToast(r.finished === 'focus' ? tr('סיימת סבב ריכוז. זמן להפסקה קצרה!') : tr('ההפסקה נגמרה. אפשר להתחיל סבב חדש.'));
    }
    $('pomo-phase').textContent = s.phase === 'break' ? tr('הפסקה') : tr('ריכוז');
    $('pomo-clock').textContent = Pomo.clock(Pomo.left(s, now));
    $('pomo-toggle').textContent = s.status === 'running' ? tr('השהיה') : s.status === 'paused' ? tr('המשך') :
      s.phase === 'break' ? tr('התחלת הפסקה') : tr('התחלת ריכוז');
    $('pomo-count').textContent = s.rounds ? tr('סבבי ריכוז היום: {n} ({min} דקות)', { n: s.rounds, min: s.focused }) :
      tr('עוד לא הושלמו היום סבבי ריכוז.');
    if (s.status === 'running') pomoTimer = setTimeout(renderPomodoro, 500);
    return s;
  }

  /* The two lists change only with the tasks or the language, not with every second. */
  function renderPomodoroLists() {
    var s = renderPomodoro();
    var minutes = $('pomo-minutes'), task = $('pomo-task');
    minutes.textContent = '';
    Pomo.LENGTHS.forEach(function (m) {
      minutes.appendChild(el('option', { value: String(m), text: tr('{min} דקות, והפסקה של {rest}', { min: m, rest: Pomo.BREAKS[m] }) }));
    });
    minutes.value = String(s.minutes);
    task.textContent = '';
    task.appendChild(el('option', { value: '', text: tr('בלי משימה מסוימת') }));
    state.tasks.forEach(function (t) {
      if (t.status !== 'done') task.appendChild(el('option', { value: t.id, text: t.title + (t.course ? ' · ' + t.course : '') }));
    });
    task.value = s.taskId;
    if (task.selectedIndex < 0) task.value = ''; // the task was finished or deleted
  }

  /* ---------- monthly calendar (shows only; the month and the open day are not saved) ---------- */

  var Cal = window.Studeniqu.calendar;
  var calMonth = null; // 'YYYY-MM'; null = the current month
  var calDay = null;   // the open day, or null

  function renderCalendar() {
    var t0 = today();
    var month = calMonth || Cal.monthOf(t0);
    var body = $('cal-body');
    var key = body.contains(document.activeElement) ? focusedKey() : null;
    if ($('cal-month').textContent !== Cal.monthTitle(month)) $('cal-month').textContent = Cal.monthTitle(month);
    $('cal-now').disabled = month === Cal.monthOf(t0);

    $('cal-days').textContent = '';
    Cal.DAY_LETTERS.forEach(function (letter, wd) {
      $('cal-days').appendChild(el('th', { scope: 'col' }, [
        el('span', { class: 'cal-long', text: P.dayName(wd) }),
        el('span', { class: 'cal-short', 'aria-hidden': 'true', text: tr(letter) })
      ]));
    });

    body.textContent = '';
    var open = null;
    Cal.monthGrid(month, state.tasks, state.approvedPlan, t0).forEach(function (week) {
      body.appendChild(el('tr', null, week.map(function (info) {
        if (!info) return el('td', { class: 'cal-out' });
        var items = Cal.hasItems(info);
        if (items && info.date === calDay) open = info;
        return el('td', info.isToday ? { class: 'cal-today', 'aria-current': 'date' } : null, [
          items ? calendarButton(info, t0) : el('span', { class: 'cal-num', text: String(info.day) })
        ]);
      })));
    });
    renderCalendarDay(open);
    if (key) restoreFocus(key, 'cal-title');
  }

  function taskTone(task, t0) { return task.status === 'done' ? ' done' : P.isOverdue(task, t0) ? ' late' : ''; }

  function calendarButton(info, t0) {
    var parts = [el('span', { class: 'cal-num', text: String(info.day) })];
    info.tasks.slice(0, 2).forEach(function (t) { parts.push(el('span', { class: 'cal-task' + taskTone(t, t0), text: t.title })); });
    if (info.tasks.length > 2) parts.push(el('span', { class: 'cal-more', text: '+' + (info.tasks.length - 2) }));
    if (info.tasks.length) {
      var late = info.tasks.some(function (t) { return P.isOverdue(t, t0); });
      var allDone = info.tasks.every(function (t) { return t.status === 'done'; });
      parts.push(el('span', { class: 'cal-count' + (late ? ' late' : allDone ? ' done' : ''), text: String(info.tasks.length) }));
    }
    if (info.hours) parts.push(el('span', { class: 'cal-hours', text: tr('{n} ש׳', { n: info.hours }) }));
    return el('button', { type: 'button', class: 'cal-day', 'data-focus': 'cal-' + info.date,
      'aria-pressed': String(info.date === calDay), 'aria-label': Cal.dayLabel(info, formatDate(info.date)),
      onclick: function () { calDay = calDay === info.date ? null : info.date; renderCalendar(); } }, parts);
  }

  /* The open day under the calendar: full titles, and a way to edit each task. */
  function renderCalendarDay(info) {
    var box = $('cal-detail');
    box.textContent = '';
    if (!info) {
      box.appendChild(el('p', { class: 'muted', text: tr('לחיצה על יום מסומן מציגה את המשימות להגשה ואת הלמידה שתוכננה לו.') }));
      return;
    }
    var t0 = today();
    box.appendChild(el('h3', { text: formatDate(info.date) }));
    if (info.tasks.length) box.appendChild(el('ul', { class: 'cal-list', 'aria-label': tr('משימות להגשה') }, info.tasks.map(function (t) {
      return el('li', { class: 'cal-row' + taskTone(t, t0) }, [
        el('span', null, [
          el('span', { class: 'cal-row-title', text: t.title }),
          el('span', { class: 'muted', text: (t.course ? ' · ' + I.iso(t.course) : '') + ' · ' + (P.isOverdue(t, t0) ? tr('באיחור') : tr(STATUS[t.status])) })
        ]),
        el('button', { type: 'button', class: 'btn small', text: tr('עריכה'), 'aria-label': tr('עריכת המשימה {title}', { title: t.title }),
          onclick: function () { startEdit(t); } })
      ]);
    })));
    if (info.study.length) box.appendChild(el('ul', { class: 'cal-list', 'aria-label': tr('למידה לפי התוכנית המאושרת') }, info.study.map(function (s) {
      return el('li', { class: 'cal-row study' }, [el('span', { text: tr('למידה: {title} · {n} ש׳', { title: s.title, n: s.hours }) })]);
    })));
  }

  /* The title shows or hides the calendar; the choice stays in this browser. */
  var CAL_KEY = 'studeniqu.calendarHidden';
  function showCalendar(show) {
    $('cal-panel').hidden = !show;
    $('cal-toggle').setAttribute('aria-expanded', String(show));
  }
  function calendarHidden() { try { return localStorage.getItem(CAL_KEY) === '1'; } catch (e) { return false; } }

  function moveCalendar(month) { calMonth = month; calDay = null; renderCalendar(); }

  /* ---------- study history (reported by the student; kept per user in this browser) ---------- */

  var Log = window.Studeniqu.studylog;
  var logMemory = null; // used when the browser blocks storage
  function logKey() { return 'studeniqu.studylog.' + ((user && (user.id || user.email)) || 'guest'); }
  function logLoad() {
    var data = logMemory;
    try { data = JSON.parse(localStorage.getItem(logKey())) || logMemory; } catch (e) { /* storage blocked or damaged */ }
    return Log.clean(data, today());
  }
  function logSave(list) {
    try { localStorage.setItem(logKey(), JSON.stringify(list)); logMemory = null; } catch (e) { logMemory = list; } // works for this visit
    renderStudyLog();
  }
  function minutesText(n) { return M.formatDuration(n * 60); }

  function renderStudyLog() {
    var t0 = today(), list = logLoad();
    var select = $('log-task'), chosen = select.value;
    select.textContent = '';
    select.appendChild(el('option', { value: '', text: tr('למידה כללית') }));
    state.tasks.forEach(function (t) {
      select.appendChild(el('option', { value: t.id, text: t.title + (t.course ? ' · ' + t.course : '') }));
    });
    select.value = chosen;
    if (select.selectedIndex < 0) select.value = '';
    $('log-date').max = t0;
    if (!$('log-date').value) $('log-date').value = t0;

    var week = Log.between(list, window.Studeniqu.achievements.weekOf(t0).start, t0);
    $('log-week').textContent = week.length ? tr('השבוע למדת {time}.', { time: minutesText(Log.total(week)) }) :
      tr('עוד לא דיווחת על למידה השבוע. גם 15 דקות נחשבות.');
    $('log-courses').textContent = Log.byCourse(week).map(function (c) {
      return (c.course ? I.iso(c.course) : tr('ללא קורס')) + ': ' + minutesText(c.minutes);
    }).join(' · ');

    var days = Log.byDay(Log.between(list, P.addDays(t0, -13), t0));
    $('log-details').hidden = !days.length;
    var box = $('log-days');
    box.textContent = '';
    days.forEach(function (d) {
      box.appendChild(el('h3', { text: formatDate(d.date) + ' · ' + minutesText(d.minutes) }));
      box.appendChild(el('ul', { class: 'log-list' }, d.entries.map(function (e) {
        var name = e.title || tr('למידה כללית');
        return el('li', null, [
          el('span', { class: 'log-name', text: name + (e.course ? ' · ' + e.course : '') }),
          el('span', { class: 'muted', text: minutesText(e.minutes) }),
          el('button', { type: 'button', class: 'btn small danger', text: tr('מחיקה'),
            'aria-label': tr('מחיקה מההיסטוריה: {title}, {time}', { title: name, time: minutesText(e.minutes) }),
            onclick: function () {
              logSave(Log.remove(logLoad(), e.id));
              $('log-status').textContent = tr('הדיווח נמחק.');
              moveFocus('log-title');
            } })
        ]);
      })));
    });
  }

  function onSubmitLog(ev) {
    ev.preventDefault();
    var task = findTask($('log-task').value);
    var entry = { id: uid(), date: $('log-date').value, minutes: Number($('log-minutes').value),
      title: task ? task.title : '', course: task ? task.course || '' : '' };
    var wrong = Log.problem(entry, today());
    ['date', 'minutes'].forEach(function (f) { $('log-' + f).setAttribute('aria-invalid', String(f === wrong)); });
    if (wrong) {
      $('log-status').textContent = wrong === 'date' ? tr('בחרו תאריך של היום או מוקדם יותר.') : tr('כתבו מספר דקות שלם בין 1 ל-720.');
      $('log-' + wrong).focus();
      return;
    }
    logSave(Log.add(logLoad(), entry));
    $('log-minutes').value = '';
    $('log-status').textContent = tr('נוסף להיסטוריה: {time}.', { time: minutesText(entry.minutes) });
    $('log-minutes').focus();
  }

  function renderReplan() {
    var missed = P.missedSessions(state.approvedPlan, state.tasks, today());
    var banner = $('replan-banner');
    banner.hidden = !missed.length;
    if (!missed.length) return;
    var titles = missed.map(function (m) { return m.title; }).filter(function (t, i, a) { return a.indexOf(t) === i; });
    $('replan-text').textContent = tr('יש מקטעי למידה שעברו והמשימות עדיין לא הושלמו: {list}.', { list: titles.join(', ') });
  }

  function renderSummary() {
    var t0 = today();
    var open = state.tasks.filter(function (t) { return t.status !== 'done'; });
    $('stat-today').textContent = open.filter(function (t) { return t.due === t0; }).length;
    $('stat-overdue').textContent = open.filter(function (t) { return P.isOverdue(t, t0); }).length;
    $('stat-hours').textContent = state.approvedPlan ? state.approvedPlan.totalPlanned : 0;
    renderMotivation(t0);
  }

  /* Motivation card: today's quote and how many tasks are done. */
  function renderMotivation(t0) {
    var M = window.Studeniqu.motivation;
    var p = M.progress(state.tasks);
    $('motivation-quote').textContent = tr(M.quoteFor(t0));
    $('motivation-line').textContent = p.line;
    $('motivation-percent').textContent = p.percent + '%';
    $('motivation-count').textContent = tr('{done} מתוך {n} משימות הושלמו', { done: p.done, n: p.total });
    $('motivation-ring').style.setProperty('--pct', p.percent);
    $('motivation-ring').classList.toggle('complete', p.total > 0 && p.done === p.total);
  }

  /* ---------- living dashboard: greeting, plant and a small celebration (living.js). Kept per user in this browser. ---------- */

  var Living = window.Studeniqu.living;
  var plantMemory = null; // used only when the browser blocks storage
  function plantKey() { return 'studeniqu.plant.' + ((user && (user.id || user.email)) || 'guest'); }
  function plantLoad() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(plantKey())); } catch (e) { /* not readable: start again */ }
    s = s || plantMemory;
    return s && typeof s === 'object' && Array.isArray(s.ids) ? s : null;
  }
  function plantSave(s) {
    try { localStorage.setItem(plantKey(), JSON.stringify(s)); plantMemory = null; } catch (e) { plantMemory = s; } // works for this visit
  }
  function renderGreeting() {
    var t0 = today(), hour = new Date().getHours(), log = (achStore() || {}).log || {};
    var doneToday = state.tasks.filter(function (t) { return t.status === 'done' && log[t.id] === t0; }).length;
    var name = Living.firstName(user && user.name), text = Living.hello(hour, name), at = name ? text.lastIndexOf(name) : -1;
    $('hello').textContent = at < 0 ? text : text.slice(0, at);
    if (at >= 0) { // the name keeps its own language and direction
      $('hello').appendChild(el('bdi', { 'data-own-language': '', text: name }));
      $('hello').appendChild(document.createTextNode(text.slice(at + name.length)));
    }
    $('hello-line').textContent = Living.dayLine({ tasks: state.tasks, today: t0, hour: hour, doneToday: doneToday });
    document.querySelector('.motivation').setAttribute('data-time', Living.timeOf(hour));
  }
  document.addEventListener('visibilitychange', function () { // back to a page that stayed open
    if (!document.hidden && !$('app-view').hidden) renderGreeting();
  });
  var tipAt = 0;
  $('plant-btn').addEventListener('click', function () {
    $('hello-line').textContent = Living.tip(tipAt++);
    $('plant-pic').classList.remove('hi');
    void $('plant-pic').offsetWidth; // restart the wiggle
    $('plant-pic').classList.add('hi');
  });

  function svg(tag, attrs, children) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    (children || []).forEach(function (c) { node.appendChild(c); });
    return node;
  }
  function drawPlant(n, isNew) {
    var s = Living.shape(n), soil = Living.SOIL, grown = [];
    if (s.height) grown.push(svg('path', { class: 'p-stem', d: 'M0 ' + soil + ' Q4 ' + (soil - s.height / 2) + ' 0 ' + s.top }));
    s.leaves.forEach(function (l, i) {
      grown.push(svg('g', { transform: 'translate(0 ' + l.y + ') scale(' + l.side * l.size + ' ' + l.size + ')' }, [
        svg('path', { class: 'p-leaf' + (i % 3 === 1 ? ' light' : '') + (isNew && i === s.leaves.length - 1 ? ' new' : ''), d: 'M0 0 C4 -11 17 -15 27 -9 C21 2 9 5 0 0Z' })
      ]));
    });
    if (s.bud) grown.push(svg('path', { class: 'p-petal', d: 'M0 ' + (s.top + 3) + ' c-8 -5 -7 -14 0 -19 c7 5 8 14 0 19Z' }));
    s.flowers.forEach(function (f, i) {
      if (i) grown.unshift(svg('path', { class: 'p-stem thin', d: 'M0 ' + (f.y + 22) + ' Q' + f.x * 0.8 + ' ' + (f.y + 18) + ' ' + f.x + ' ' + f.y }));
      var parts = [0, 60, 120, 180, 240, 300].map(function (a) { return svg('ellipse', { class: 'p-petal f' + i, cx: 0, cy: -8, rx: 5.5, ry: 8, transform: 'rotate(' + a + ')' }); });
      parts.push(svg('circle', { class: 'p-heart', r: 5 }));
      grown.push(svg('g', { transform: 'translate(' + f.x + ' ' + f.y + ') scale(' + f.size + ')' }, parts));
    });
    return svg('svg', { viewBox: '-50 0 100 140', 'aria-hidden': 'true', focusable: 'false' }, [
      svg('ellipse', { class: 'p-shade', cx: 0, cy: 136, rx: 30, ry: 3.5 }),
      svg('g', { class: 'p-grown' }, grown),
      svg('path', { class: 'p-pot', d: 'M-22 104 L22 104 L17 133 Q16 136 13 136 L-13 136 Q-16 136 -17 133Z' }),
      svg('rect', { class: 'p-rim', x: -26, y: 98, width: 52, height: 9, rx: 4 }),
      svg('ellipse', { class: 'p-soil', cx: 0, cy: 99, rx: 21, ry: 2.6 }),
      svg('g', { class: 'p-eyes' }, [svg('circle', { cx: -7, cy: 117, r: 2.4 }), svg('circle', { cx: 7, cy: 117, r: 2.4 })]),
      svg('path', { class: 'p-asleep', d: 'M-10 117 q3 3 6 0 M4 117 q3 3 6 0' }),
      svg('path', { class: 'p-smile', d: 'M-4.500 122 Q0 127 4.500 122' }),
      svg('circle', { class: 'p-cheek', cx: -12, cy: 122, r: 2.6 }), svg('circle', { class: 'p-cheek', cx: 12, cy: 122, r: 2.6 })
    ].concat(s.flowers.length ? [svg('g', { class: 'p-fly' }, [
      svg('path', { class: 'p-wing', d: 'M0 0 C-9 -10 -14 -2 0 1 C-10 4 -7 10 0 2Z' }),
      svg('path', { class: 'p-wing', d: 'M0 0 C9 -10 14 -2 0 1 C10 4 7 10 0 2Z' })
    ])] : [], n ? [] : [svg('ellipse', { class: 'p-seed', cx: 0, cy: 96, rx: 5, ry: 3.6 })]));
  }

  /* Returns true when a task was finished now and gave the plant its next leaf. */
  function renderPlant() {
    var stored = plantLoad(), g = Living.grow(stored && stored.ids, state.tasks), n = g.ids.length;
    var grew = !!stored && g.added > 0; // the first visit counts old tasks quietly
    if (!stored || g.added) plantSave({ ids: g.ids, celebrate: !stored || stored.celebrate !== false });
    var name = Living.stageName(Living.stage(n));
    $('celebrate').checked = !stored || stored.celebrate !== false;
    $('plant-name').textContent = name;
    $('plant-next').textContent = Living.nextText(n);
    $('plant-btn').setAttribute('aria-label', tr('הצמח שלך: {stage}', { stage: name }));
    $('plant-pic').textContent = '';
    $('plant-pic').appendChild(drawPlant(n, grew));
    return grew;
  }

  /* Confetti from the control that was used; decoration only. None when the device asks for less motion. */
  function confetti(big) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var at = document.activeElement, r = at && at !== document.body ? at.getBoundingClientRect() : null;
    var x = r ? r.left + r.width / 2 : window.innerWidth / 2, y = r ? r.top : window.innerHeight / 2;
    var bits = [], count = big ? 44 : 18, spread = big ? 260 : 120;
    for (var i = 0; i < count; i++) {
      var bit = el('span', { class: 'bit c' + i % 6 });
      bit.style.setProperty('--dx', Math.round((Math.random() - 0.5) * 2 * spread) + 'px');
      bit.style.setProperty('--up', Math.round(-40 - Math.random() * spread * 0.8) + 'px');
      bit.style.setProperty('--turn', Math.round(Math.random() * 720 - 360) + 'deg');
      bits.push(bit);
    }
    var box = el('div', { class: 'confetti', 'aria-hidden': 'true' }, bits);
    box.style.left = Math.max(0, Math.min(window.innerWidth, x)) + 'px';
    box.style.top = Math.max(0, Math.min(window.innerHeight, y)) + 'px';
    document.body.appendChild(box);
    setTimeout(function () { box.remove(); }, 1700);
  }

  /* `special`: a badge, the whole week or the personal goal was just announced. */
  function renderLiving(finished, special) {
    renderGreeting();
    if (!renderPlant() || !finished || !$('celebrate').checked) return;
    confetti(special);
    if (!special) showToast(Living.praise(plantLoad().ids.length));
  }

  $('celebrate').addEventListener('change', function (e) {
    plantSave({ ids: (plantLoad() || { ids: [] }).ids, celebrate: e.target.checked });
  });

  /* ---------- smart notifications (computed from the tasks; preferences and "read" kept per user in this browser) ---------- */

  var N = window.Studeniqu.notify;
  var notifList = [];
  function notifKey() { return 'studeniqu.notify.' + ((user && (user.id || user.email)) || 'guest'); }
  function notifStore() {
    try {
      var s = JSON.parse(localStorage.getItem(notifKey())) || {};
      return { prefs: N.normalizePrefs(s.prefs), read: s.read && typeof s.read === 'object' ? s.read : {}, snoozed: N.cleanSnoozed(s.snoozed) };
    } catch (e) { return { prefs: N.normalizePrefs(null), read: {}, snoozed: {} }; }
  }
  function notifSave(store) {
    try { localStorage.setItem(notifKey(), JSON.stringify(store)); } catch (e) { /* storage full or blocked: works for this visit */ }
  }

  var NOTIF_KIND = { exam: 'מבחן', deadline: 'הגשה', today: 'היום', overdue: 'עבר המועד' };

  function renderNotifications() {
    var store = notifStore();
    var all = N.build(state.tasks, store.prefs, today());
    notifList = N.awake(all, store.snoozed, today());
    var asleep = all.length - notifList.length;
    $('notif-snoozed').hidden = asleep === 0;
    $('notif-snoozed-text').textContent = asleep === 1 ? tr('התראה אחת נדחתה למחר.') : tr('{n} התראות נדחו למחר.', { n: asleep });
    var unread = N.unreadCount(notifList, store.read);
    $('notif-count').textContent = unread > 9 ? '9+' : String(unread);
    $('notif-count').hidden = unread === 0;
    $('notif-btn').setAttribute('aria-label', N.bellLabel(unread));
    $('notif-btn').classList.toggle('has-unread', unread > 0);
    $('notif-read-all').disabled = unread === 0;
    $('notif-empty').hidden = all.length > 0;

    var ul = $('notif-list');
    var key = focusedKey();
    ul.textContent = '';
    notifList.forEach(function (n) {
      var isRead = !!store.read[n.id];
      ul.appendChild(el('li', { class: 'notif ' + n.kind + (isRead ? ' read' : '') }, [
        el('span', { class: 'notif-kind', text: tr(NOTIF_KIND[n.kind]) }),
        el('p', { class: 'notif-text', text: n.text }),
        el('span', { class: 'notif-date muted', text: formatDate(n.due) }),
        isRead ? el('span', { class: 'notif-read muted', text: tr('נקרא ✓') }) :
          el('button', { type: 'button', class: 'btn small', text: tr('סימון כנקרא'), 'aria-label': tr('סימון כנקרא: {text}', { text: n.text }),
            'data-focus': 'notif-' + n.id, onclick: function () { markNotifRead([n.id]); } }),
        isRead || !N.canSnooze(n) ? null :
          el('button', { type: 'button', class: 'btn small notif-snooze', text: tr('להזכיר מחר'), 'aria-label': tr('להזכיר מחר: {text}', { text: n.text }),
            onclick: function () { snoozeNotif(n.id); } })
      ]));
    });
    if (key && key.indexOf('notif-') === 0) restoreFocus(key, 'notif-title');
    renderNotifPrefs(store.prefs);
  }

  function markNotifRead(ids) {
    var store = notifStore();
    store.read = N.markRead(store.read, ids, notifList);
    notifSave(store);
    renderNotifications();
  }

  function snoozeNotif(id) {
    var store = notifStore();
    store.snoozed = N.snooze(store.snoozed, id, today());
    notifSave(store);
    renderNotifications();
    moveFocus('notif-title'); // the notification is gone from the list
  }
  function wakeNotifs() {
    var store = notifStore();
    store.snoozed = {};
    notifSave(store);
    renderNotifications();
    moveFocus('notif-title');
  }

  function dayLabel(d) { return d === 1 ? tr('יום לפני') : d === 2 ? tr('יומיים לפני') : tr('{n} ימים לפני', { n: d }); }

  function renderNotifPrefs(prefs) {
    $('np-exams').checked = prefs.exams;
    $('np-deadlines').checked = prefs.deadlines;
    $('np-today').checked = prefs.dueToday;
    $('np-overdue').checked = prefs.overdue;
    [['np-exam-days', 'examDays', prefs.exams], ['np-deadline-days', 'deadlineDays', prefs.deadlines]].forEach(function (g) {
      var box = $(g[0]);
      if (box.childNodes.length === 0) {
        N.DAY_CHOICES.forEach(function (d) {
          var cb = el('input', { type: 'checkbox', value: String(d), onchange: function () { setDays(g[1], box); } });
          box.appendChild(el('label', { class: 'inline chip-check' }, [cb, document.createTextNode(' ' + dayLabel(d))]));
        });
      }
      Array.prototype.forEach.call(box.querySelectorAll('input'), function (cb) {
        cb.checked = prefs[g[1]].indexOf(+cb.value) >= 0;
        cb.disabled = !g[2];
      });
    });
  }

  function setNotifPref(name, value) {
    var store = notifStore();
    store.prefs[name] = value;
    store.prefs = N.normalizePrefs(store.prefs);
    notifSave(store);
    renderNotifications();
  }
  function setDays(name, box) {
    setNotifPref(name, Array.prototype.filter.call(box.querySelectorAll('input'), function (cb) { return cb.checked; })
      .map(function (cb) { return +cb.value; }));
  }

  function toggleNotifPanel(open) {
    $('notif-panel').hidden = !open;
    $('notif-btn').setAttribute('aria-expanded', String(open));
    if (open) moveFocus('notif-title'); else $('notif-btn').focus();
  }

  /* Experimental charts: shown/hidden and table view are per-browser preferences. */
  var PREF_KEY = 'studeniqu.chartsPrefs';
  function chartPrefs() {
    try { return Object.assign({ show: true, table: false }, JSON.parse(localStorage.getItem(PREF_KEY)) || {}); }
    catch (e) { return { show: true, table: false }; }
  }
  function renderCharts() {
    if (!window.Studeniqu.charts) return;
    var prefs = chartPrefs();
    $('charts-toggle').setAttribute('aria-expanded', String(prefs.show));
    $('charts-table').checked = prefs.table;
    $('charts-body').hidden = !prefs.show;
    $('charts-controls').hidden = !prefs.show;
    if (prefs.show) window.Studeniqu.charts.renderAll(state, today(), prefs.table);
  }
  function setChartPref(key, value) {
    var prefs = chartPrefs();
    prefs[key] = value;
    try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) { /* ignore */ }
    renderCharts();
  }

  /* ---------- achievements (computed from the account's data; completion dates and earned badges kept per user in this browser) ---------- */

  var ACH = window.Studeniqu.achievements;
  function achKey() { return 'studeniqu.achievements.' + ((user && (user.id || user.email)) || 'guest'); }
  function achStore() {
    try {
      var s = JSON.parse(localStorage.getItem(achKey()));
      return s && typeof s === 'object' ? s : null;
    } catch (e) { return null; }
  }

  /* The student's own weekly goal, inside the achievements card. Kept per user in this browser. */
  var Goal = window.Studeniqu.goal;
  var goalMemory = null; // used when the browser blocks storage
  function goalKey() { return 'studeniqu.goal.' + ((user && (user.id || user.email)) || 'guest'); }
  function goalLoad() {
    var data = goalMemory;
    try { data = JSON.parse(localStorage.getItem(goalKey())) || goalMemory; } catch (e) { /* storage blocked or damaged */ }
    return Goal.clean(data);
  }
  function goalSave(goal) {
    try { localStorage.setItem(goalKey(), JSON.stringify(goal)); goalMemory = null; } catch (e) { goalMemory = goal; } // works for this visit
  }

  /* Shows the goal. Returns the success message when it was reached now, or ''. */
  function renderGoal(week) {
    var r = Goal.check(goalLoad(), week.completed, week.start);
    if (r.celebrate) goalSave(r.goal);
    var p = Goal.progress(r.goal.target, week.completed);
    var input = $('goal-target');
    if (document.activeElement !== input) input.value = r.goal.target || '';
    $('goal-bar').hidden = !r.goal.target;
    $('goal-bar').setAttribute('aria-valuenow', String(p.percent));
    $('goal-bar').classList.toggle('complete', p.met);
    $('goal-fill').style.width = p.percent + '%';
    $('goal-line').textContent = p.line;
    return r.celebrate ? tr('הגעת ליעד השבועי שלך!') : '';
  }

  function onGoalChange(e) {
    var log = (achStore() || {}).log || {};
    var week = ACH.weekProgress(state.tasks, log, today());
    var goal = Goal.setTarget(e.target.value, week.completed, week.start);
    goalSave(goal);
    e.target.value = goal.target || '';
    renderGoal(week);
  }

  function renderAchievements() {
    var t0 = today();
    var stored = achStore();
    var first = !stored;               // first visit in this browser: earn quietly, no celebration for old data
    stored = stored || {};
    var tracked = ACH.trackCompletions(state.tasks, stored.seen || {}, stored.log || {}, t0);
    var kept = stored.earned || {};
    var finished = ACH.finishedNow(stored.log, tracked.log); // empty after a deletion or a changed date
    var list = ACH.evaluate(state, tracked.log, t0, kept, first || finished.length > 0);
    var fresh = ACH.newlyEarned(list, kept);
    var week = ACH.weekProgress(state.tasks, tracked.log, t0);
    var earned = {};
    Object.keys(kept).forEach(function (id) { earned[id] = kept[id]; });
    fresh.forEach(function (b) { earned[b.id] = t0; });
    var weekDone = week.due > 0 && week.done === week.due;
    var celebrateWeek = !first && weekDone && stored.weekCelebrated !== week.start && finished.some(function (id) {
      var due = findTask(id).due;
      return due >= week.start && due <= week.end;
    });
    try {
      localStorage.setItem(achKey(), JSON.stringify({ seen: tracked.seen, log: tracked.log, earned: earned,
        weekCelebrated: celebrateWeek || (first && weekDone) ? week.start : stored.weekCelebrated || null }));
    } catch (e) { /* storage blocked: the card still shows, nothing is remembered */ }

    var count = list.filter(function (b) { return b.earned; }).length;
    $('ach-count').textContent = tr('{n} מתוך {total} תגים', { n: count, total: list.length });
    $('ach-week-range').textContent = '(' + formatShort(week.start) + '–' + formatShort(week.end) + ')';
    $('ach-week-num').textContent = week.due ? week.done + '/' + week.due : '—';
    $('ach-bar-fill').style.width = week.percent + '%';
    $('ach-bar').setAttribute('aria-valuenow', String(week.percent));
    $('ach-bar').setAttribute('aria-valuetext', week.due ? tr('{done} מתוך {n} משימות השבוע', { done: week.done, n: week.due }) : tr('אין משימות שמועדן השבוע'));
    $('ach-bar').classList.toggle('complete', weekDone);
    $('ach-week-label').textContent = week.line + (week.completed ? ' ' + tr('(השבוע הושלמו {n})', { n: week.completed }) : '');
    var goalMsg = renderGoal(week);

    var ul = $('ach-list');
    ul.textContent = '';
    list.forEach(function (b) {
      var isNew = fresh.some(function (f) { return f.id === b.id; });
      ul.appendChild(el('li', { class: 'ach' + (b.earned ? ' earned' : '') + (isNew && !first ? ' new' : '') }, [
        el('span', { class: 'ach-icon', 'aria-hidden': 'true', text: b.icon }),
        el('span', { class: 'ach-name', text: b.name }),
        el('span', { class: 'ach-hint', text: b.earned ? tr('הושג ✓') : b.hint })
      ]));
    });

    var msg = first ? '' : I.join([ACH.celebrateText(fresh), celebrateWeek ? tr('השלמת את כל המשימות של השבוע!') : '', goalMsg]);
    if (msg) showToast(msg);
    renderLiving(!first && finished.length > 0, !!msg);
  }

  function formatShort(iso) { return I.shortDate(iso); }

  var toastTimer = null;
  function showToast(text) {
    $('toast-text').textContent = text;
    $('toast').classList.add('show');
    $('toast-close').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 7000);
  }
  function hideToast() {
    var hadFocus = $('toast').contains(document.activeElement);
    $('toast').classList.remove('show');
    $('toast-close').hidden = true;
    $('toast-text').textContent = '';
    if (hadFocus) moveFocus('ach-title');
  }

  /* ---------- weekly report (computed when it is opened; nothing is saved) ---------- */

  function reportContent() {
    var r = window.Studeniqu.report.build(state, (achStore() || {}).log || {}, today(), Number($('report-week').value));
    function named(t) { return I.iso(t.title) + (t.course ? ' (' + I.iso(t.course) + ')' : ''); }
    function dated(t) { return named(t) + ', ' + formatDate(t.due); }
    var sections = [
      { title: tr('מה הושלם ({n})', { n: r.finished.length }), lines: r.finished.length ? r.finished.map(named) : [tr('עוד לא סומנו משימות שהושלמו בשבוע הזה.')] },
      { title: tr('עוד פתוח מהשבוע הזה ({n})', { n: r.open.length }), lines: r.open.length ? r.open.map(dated) : [tr('לא נשארו משימות פתוחות. יפה!')] }
    ];
    if (r.planned) sections.push({ title: tr('למידה בתוכנית המאושרת'), lines: [r.planned === 1 ? tr('שעה אחת') : tr('{n} שעות', { n: r.planned })] });
    if (r.next.length) sections.push({ title: tr('מה מחכה בשבוע הבא ({n})', { n: r.next.length }), lines: r.next.map(dated) });
    return { title: tr('שבוע {from} עד {to}', { from: I.shortDate(r.start), to: I.shortDate(r.end) }), sections: sections };
  }

  function renderReport() {
    var c = reportContent(), box = $('report-body');
    $('report-status').textContent = '';
    box.textContent = '';
    box.appendChild(el('p', { class: 'report-range', text: c.title }));
    c.sections.forEach(function (s) {
      box.appendChild(el('h3', { text: s.title }));
      box.appendChild(el('ul', null, s.lines.map(function (l) { return el('li', { text: l }); })));
    });
  }

  function copyReport() {
    var c = reportContent();
    var failed = function () { $('report-status').textContent = tr('ההעתקה נחסמה בדפדפן. אפשר לסמן את הטקסט ולהעתיק.'); };
    if (!navigator.clipboard) return failed();
    navigator.clipboard.writeText(window.Studeniqu.report.toText(c.title, c.sections)).then(function () {
      $('report-status').textContent = tr('הדוח הועתק.');
    }, failed);
  }

  function render() {
    renderSummary();
    renderAchievements();
    renderTasks();
    renderUndo();
    renderWeeklyTotal();
    renderApproved();
    renderExams();
    renderToday();
    renderPomodoroLists();
    renderCalendar();
    renderReplan();
    renderStudyLog();
    renderCharts();
    renderNotifications();
  }

  /* ---------- wiring ---------- */

  showCalendar(!calendarHidden());
  $('cal-toggle').addEventListener('click', function () {
    var show = $('cal-panel').hidden;
    showCalendar(show);
    try { localStorage.setItem(CAL_KEY, show ? '0' : '1'); } catch (e) { /* storage blocked: works for this visit */ }
  });
  $('cal-prev').addEventListener('click', function () { moveCalendar(Cal.shiftMonth(calMonth || Cal.monthOf(today()), -1)); });
  $('cal-next').addEventListener('click', function () { moveCalendar(Cal.shiftMonth(calMonth || Cal.monthOf(today()), 1)); });
  $('cal-now').addEventListener('click', function () { moveCalendar(null); moveFocus('cal-next'); }); // this button is now disabled
  $('task-form').addEventListener('submit', onSubmitTask);
  $('task-cancel').addEventListener('click', resetForm);
  $('pomo-toggle').addEventListener('click', function () {
    var s = pomoLoad(), now = Date.now();
    pomoSave(s.status === 'running' ? Pomo.pause(s, now) : Pomo.start(s, now));
  });
  $('pomo-reset').addEventListener('click', function () { pomoSave(Pomo.reset(pomoLoad())); });
  $('pomo-minutes').addEventListener('change', function (e) { pomoSave(Pomo.setMinutes(pomoLoad(), Number(e.target.value))); });
  $('pomo-task').addEventListener('change', function (e) { pomoSave(Object.assign(pomoLoad(), { taskId: e.target.value })); });
  renderSortOptions();
  $('task-sort').addEventListener('change', function () { sortReversed = false; renderTasks(); });
  $('task-sort-dir').addEventListener('click', function () { sortReversed = !sortReversed; renderTasks(); });
  $('task-search').addEventListener('input', renderTasks);
  $('goal-target').addEventListener('change', onGoalChange);
  $('task-course-filter').addEventListener('change', function (e) { courseFilter = e.target.value; renderTasks(); });
  $('task-priority-filter').addEventListener('change', function (e) { priorityFilter = e.target.value; renderTasks(); });
  $('propose-btn').addEventListener('click', function () {
    propose(null, I.join([tr('זו ההצעה שלי לפי המועדים והזמינות שלך.'), aiOn
      ? tr('אפשר לכתוב לי בחופשיות מה לשנות, למשל: "יש לי מבחן ביום רביעי, תתחיל ממנו".')
      : tr('אפשר לבקש שינוי כאן.\n{help}', { help: Chat.help() })]));
    moveFocus('draft-title');
  });
  $('replan-btn').addEventListener('click', function () {
    propose(null, tr('הכנתי הצעה לתכנון מחדש מהיום, לפי מה שנשאר. היא תחליף את התוכנית הקודמת רק אם תאשר/י.'));
    moveFocus('draft-title');
  });
  $('chat-form').addEventListener('submit', onChat);
  $('log-form').addEventListener('submit', onSubmitLog);
  $('approve-btn').addEventListener('click', approve);
  $('toast-close').addEventListener('click', hideToast);
  $('reject-btn').addEventListener('click', reject);
  $('theme-select').value = window.Studeniqu.theme.get();
  $('theme-select').addEventListener('change', function (e) { window.Studeniqu.theme.set(e.target.value); });
  $('charts-toggle').addEventListener('click', function () { setChartPref('show', $('charts-body').hidden); });
  $('charts-table').addEventListener('change', function (e) { setChartPref('table', e.target.checked); });
  $('report-btn').addEventListener('click', function () {
    $('report-week').value = '0';
    renderReport();
    $('report-dialog').showModal();
    $('report-title').focus();
  });
  $('report-week').addEventListener('change', renderReport);
  $('report-copy').addEventListener('click', copyReport);
  $('report-close').addEventListener('click', function () { $('report-dialog').close(); });
  $('report-dialog').addEventListener('close', function () { $('report-body').textContent = $('report-status').textContent = ''; });
  $('notif-btn').addEventListener('click', function () { toggleNotifPanel($('notif-panel').hidden); });
  $('notif-close').addEventListener('click', function () { toggleNotifPanel(false); });
  $('notif-read-all').addEventListener('click', function () {
    markNotifRead(notifList.map(function (n) { return n.id; }));
    moveFocus('notif-title');
  });
  $('notif-wake').addEventListener('click', wakeNotifs);
  $('notif-panel').addEventListener('keydown', function (e) { if (e.key === 'Escape') toggleNotifPanel(false); });
  $('np-exams').addEventListener('change', function (e) { setNotifPref('exams', e.target.checked); });
  $('np-deadlines').addEventListener('change', function (e) { setNotifPref('deadlines', e.target.checked); });
  $('np-today').addEventListener('change', function (e) { setNotifPref('dueToday', e.target.checked); });
  $('np-overdue').addEventListener('change', function (e) { setNotifPref('overdue', e.target.checked); });

  document.querySelectorAll('#accent input').forEach(function (input) {
    var A = window.Studeniqu.accent;
    input.checked = input.value === A.get();
    input.nextElementSibling.style.background = A.gradient(input.value);
    input.addEventListener('change', function () { A.set(input.value); });
  });

  /* ---------- data: sample, export, import ---------- */

  var Data = window.Studeniqu.data;

  function dataMsg(text) { $('data-msg').textContent = text; }

  function replaceState(next) {
    state = next;
    draft = null;
    $('draft').hidden = true;
    resetForm();
    save();
    renderAvailability();
    render();
  }

  $('sample-btn').addEventListener('click', function () {
    if (state.tasks.length && !confirm(tr('נתוני הדוגמה יחליפו את הנתונים הקיימים בחשבון. להמשיך?'))) return;
    replaceState(Data.fromSample(window.Studeniqu.sampleData, today()));
    dataMsg(tr('נטענו נתוני דוגמה.'));
  });

  function download(content, type, name) {
    var a = el('a', { href: URL.createObjectURL(new Blob([content], { type: type })), download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  $('excel-btn').addEventListener('click', function () {
    var Excel = window.Studeniqu.excel;
    if (!state.tasks.length) { dataMsg(tr('אין עדיין משימות לייצוא.')); return; }
    download(Excel.workbook(state), Excel.TYPE, 'studeniqu-' + today() + '.xlsx');
    dataMsg(tr('קובץ האקסל ירד למחשב.'));
  });

  $('csv-btn').addEventListener('click', function () {
    if (!state.tasks.length) { dataMsg(tr('אין עדיין משימות לייצוא.')); return; }
    download(window.Studeniqu.excel.csv(state), 'text/csv;charset=utf-8', 'studeniqu-tasks-' + today() + '.csv');
    dataMsg(tr('קובץ ה-CSV עם המשימות ירד למחשב.'));
  });

  /* The open due dates as a calendar file. It stays on the device; the student imports it into a calendar. */
  $('ics-btn').addEventListener('click', function () {
    var Ics = window.Studeniqu.ics;
    var n = Ics.events(state.tasks).length;
    if (!n) { dataMsg(tr('אין משימות פתוחות עם מועד הגשה לייצוא.')); return; }
    var text = Ics.build(state.tasks, new Date(), 'STUDENIQU', function (t) {
      return (t.estHours ? [tr('משך משוער (שעות)') + ': ' + t.estHours] : []).concat((t.subtasks || []).map(function (s) {
        return (s.done ? '✓ ' : '○ ') + s.title;
      })).join('\n');
    });
    download(text, Ics.TYPE, 'studeniqu-' + today() + '.ics');
    dataMsg(tr('קובץ היומן ירד למחשב. מספר המועדים בו: {n}. אפשר לייבא אותו ל-Google Calendar, ל-Outlook או ליומן של Apple.', { n: n }));
  });

  function backup() {
    download(JSON.stringify(Data.toExport(state), null, 2), 'application/json', 'studeniqu-backup-' + today() + '.json');
    return tr('קובץ הגיבוי ירד למחשב. אפשר לטעון אותו ב"שחזור מגיבוי".');
  }

  $('export-btn').addEventListener('click', function () { dataMsg(backup()); });

  /* Reset: an empty account, as after sign-up. The account itself and the reminder preferences stay. */
  function resetAll() {
    var notes = noteRows.slice(), loaded = notesLoaded;
    logMemory = null;
    try { localStorage.removeItem(logKey()); } catch (e) { /* storage blocked */ }
    $('log-status').textContent = '';
    try { localStorage.removeItem(achKey()); } catch (e) { /* storage blocked */ }
    plantSave({ ids: [], celebrate: $('celebrate').checked });
    notifSave({ prefs: notifStore().prefs, read: {} });
    pomoMemory = null;
    try { localStorage.removeItem(pomoKey()); } catch (e) { /* storage blocked */ }
    aiPending = null;
    suggestion = null;
    resetSyllabus();
    goalMemory = null;
    try { localStorage.removeItem(goalKey()); } catch (e) { /* storage blocked */ }
    $('task-search').value = '';
    statusFilter = 'all';
    courseFilter = 'all';
    priorityFilter = 'all';
    dataMsg('');
    replaceState(emptyState());
    showToast(tr('הנתונים אופסו. אפשר להתחיל מחדש.'));
    Promise.all(notes.map(function (n) { return Cloud.deleteNote(n.id); })).then(function () { return loaded; }, function () { return false; })
      .then(function (ok) { if (!ok) notesStatus(tr('ייתכן שחלק מהפתקים לא נמחקו. אפשר למחוק אותם כאן.')); });
  }

  $('reset-btn').addEventListener('click', function () {
    $('reset-status').textContent = '';
    $('reset-dialog').showModal();
  });
  $('reset-cancel').addEventListener('click', function () { $('reset-dialog').close(); });
  $('reset-backup').addEventListener('click', function () { $('reset-status').textContent = backup(); });
  $('reset-confirm').addEventListener('click', function () {
    $('reset-dialog').close();
    resetAll();
    moveFocus('tasks-title');
  });

  $('import-btn').addEventListener('click', function () { $('import-file').click(); });

  $('import-file').addEventListener('change', function (e) {
    var file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var next = Data.parseImport(JSON.parse(reader.result));
        if (state.tasks.length && !confirm(tr('השחזור יחליף את הנתונים הקיימים ({n} משימות בקובץ). להמשיך?', { n: next.tasks.length }))) return;
        replaceState(next);
        dataMsg(tr('שוחזרו {n} משימות.', { n: next.tasks.length }));
      } catch (err) {
        dataMsg(tr('השחזור נכשל: {why}', { why: err instanceof SyntaxError ? tr('הקובץ אינו JSON תקין.') : err.message }));
      }
    };
    reader.readAsText(file);
  });

  /* ---------- tasks from a syllabus (AI) ---------- */

  var Syl = window.Studeniqu.syllabus;
  var sylRows = [];   // found items being reviewed; nothing is saved until the student adds them
  var sylRun = 0;     // a late answer to an older request is ignored

  function sylStatus(text) { $('syl-status').textContent = text; }
  function sylError(text) { $('syl-error').textContent = text; $('syl-error').hidden = !text; }

  function sylBusy(busy) {
    $('syl-read').disabled = busy;
    $('syl-form').setAttribute('aria-busy', String(busy));
  }

  function resetSyllabus() {
    sylRun++;
    sylRows = [];
    $('syl-form').reset();
    $('syl-list').textContent = '';
    $('syl-review').hidden = true;
    $('syl-form').hidden = false;
    sylBusy(false);
    sylError('');
    sylStatus('');
  }

  function sylCount() {
    var n = sylRows.filter(function (r) { return r.selected; }).length;
    $('syl-add').textContent = n ? tr('הוספת {what}', { what: Syl.countText(n) }) : tr('הוספה');
    $('syl-add').disabled = !n;
  }

  function renderSylRow(r, i) {
    var field = function (label, key, attrs) {
      var input = el('input', Object.assign({ id: 'syl-' + key + '-' + i, oninput: function (e) {
        r[key] = e.target.value;
        if (key === 'title' || key === 'course') title.textContent = r.title + (r.course ? ' (' + r.course + ')' : '');
        // Filling in the missing date means the student wants the task.
        if (key === 'due' && r.note === 'nodate' && r.due && !r.selected) { r.selected = box.checked = true; sylCount(); }
      } }, attrs));
      input.value = r[key];
      return el('label', null, [
        el('span', null, [document.createTextNode(label), el('span', { class: 'visually-hidden', text: ' ' + tr('של {name}', { name: name }) })]),
        input
      ]);
    };
    var name = r.title;
    var title = el('span', { text: name + (r.course ? ' (' + r.course + ')' : '') });
    var box = el('input', { type: 'checkbox', onchange: function (e) { r.selected = e.target.checked; sylCount(); } });
    box.checked = r.selected;
    return el('li', { class: 'syl-item' }, [
      el('label', { class: 'inline syl-pick' }, [box, title]),
      el('div', { class: 'syl-fields' }, [
        field(tr('מועד הגשה'), 'due', { type: 'date' }),
        field(tr('שעות עבודה'), 'hours', { type: 'number', min: '0', max: '200', step: '0.5', placeholder: tr('לא חובה') })
      ]),
      r.note ? el('p', { class: 'syl-note', text: Syl.noteText(r.note) }) : null,
      el('details', null, [
        el('summary', null, [document.createTextNode(tr('מקור ועריכה')), el('span', { class: 'visually-hidden', text: ' ' + tr('של {name}', { name: name }) })]),
        r.source ? el('p', { class: 'muted small', text: tr('במסמך: "{source}"', { source: r.source }) }) : null,
        el('div', { class: 'syl-fields' }, [
          field(tr('כותרת'), 'title', { maxlength: '120' }),
          field(tr('קורס'), 'course', { maxlength: '80' })
        ])
      ])
    ]);
  }

  function renderSylRows() {
    var list = $('syl-list');
    list.textContent = '';
    sylRows.forEach(function (r, i) { list.appendChild(renderSylRow(r, i)); });
    sylCount();
  }

  function fileError() { return Object.assign(new Error('file'), { status: 415 }); }

  /* A photo is redrawn as a smaller JPEG: cheaper to read, and the location saved by the camera is left out. */
  function shrinkImage(file) {
    return createImageBitmap(file).then(function (img) {
      var scale = Math.min(1, 2000 / Math.max(img.width, img.height));
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; // transparent pictures would turn black in a JPEG
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return new Promise(function (resolve, reject) {
        canvas.toBlob(function (blob) { if (blob) resolve(blob); else reject(fileError()); }, 'image/jpeg', 0.85);
      });
    }, function () { throw fileError(); });
  }

  /* Only the text part of a Word file is sent. */
  function slimWord(file) {
    return file.arrayBuffer().then(function (buffer) {
      var slim = Syl.slimWord(new Uint8Array(buffer));
      if (!slim) throw fileError();
      if (slim.length > Syl.MAX_FILE_BYTES) throw Object.assign(new Error('file'), { status: 413 });
      return new Blob([slim]);
    }, function () { throw fileError(); });
  }

  function toBase64(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result).split(',')[1] || ''); };
      reader.onerror = function () { reject(fileError()); };
      reader.readAsDataURL(file);
    });
  }

  $('syl-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var file = $('syl-file').files[0];
    var text = $('syl-text').value.trim();
    if (!file && !text) { sylStatus(tr('בחרו קובץ או הדביקו טקסט.')); return; }
    if (file && text) { sylStatus(tr('בחרו אחד מהשניים: קובץ או טקסט.')); return; }
    var problem = file ? Syl.fileProblem(file) : '';
    if (problem) { sylStatus(problem); return; }
    var run = ++sylRun;
    $('syl-review').hidden = true;
    sylBusy(true);
    sylStatus(tr('קורא את המסמך…'));
    var ready = !file ? Promise.resolve({ text: text }) :
      (Syl.isImage(file) ? shrinkImage(file) : Syl.isWord(file) ? slimWord(file) : Promise.resolve(file)).then(toBase64).then(function (data) { return { file: data }; });
    ready.then(function (doc) {
      return Cloud.readSyllabus(doc, today());
    }).then(function (res) {
      if (run !== sylRun) return;
      sylBusy(false);
      sylRows = Syl.reviewRows(res.items, state.tasks, today());
      sylStatus(Syl.foundText(sylRows.length));
      if (!sylRows.length) return;
      sylError('');
      renderSylRows();
      $('syl-review').hidden = false;
      $('syl-form').hidden = true; // one step at a time keeps the screen short; cancel brings it back
      moveFocus('syl-review-title');
    }).catch(function (err) {
      if (run !== sylRun) return;
      sylBusy(false);
      sylStatus(Syl.errorText(err && err.status));
    });
  });

  $('syl-review').addEventListener('submit', function (e) {
    e.preventDefault();
    var res = Syl.toTasks(sylRows, state.tasks.length, uid);
    if (res.error) {
      sylError(res.error);
      if (res.row >= 0) {
        var details = $('syl-' + res.field + '-' + res.row).closest('details.syllabus details');
        if (details) details.open = true;
        moveFocus('syl-' + res.field + '-' + res.row);
      }
      return;
    }
    state.tasks = state.tasks.concat(res.tasks);
    save();
    render();
    resetSyllabus();
    sylStatus(Syl.addedText(res.tasks));
    moveFocus('tasks-title');
  });

  $('syl-cancel').addEventListener('click', function () {
    resetSyllabus();
    sylStatus(tr('לא נוספו משימות.'));
    $('syl-file').focus();
  });

  /* ---------- live notes (Neon Realtime, beta) ---------- */

  var RENEW_EARLY_MS = 10000;   // renew the sealed query 10 s before it expires (it lives about 60 s)
  var rtClient = null;          // one Realtime client per page; subscriptions share its WebSocket
  var notesSub = null;
  var renewTimer = null;

  function notesStatus(text) { $('notes-status').textContent = text; }

  function formatTime(d) {
    if (!(d instanceof Date)) d = new Date(d);
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return I.shortDate(P.toISO(d)) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  var noteRows = [];
  var notesLoaded = false; // the live query has answered, so noteRows is the full list
  function renderNotes(rows) {
    var list = $('note-list');
    noteRows = rows || [];
    list.textContent = '';
    noteRows.forEach(function (n) {
      list.appendChild(el('li', null, [
        el('span', { class: 'note-body', text: n.body }),
        el('span', { class: 'muted small', text: formatTime(n.created_at) }),
        el('button', { type: 'button', class: 'btn small', text: '✕', 'aria-label': tr('מחיקת פתק'), onclick: function () {
          Cloud.deleteNote(n.id).catch(function () { notesStatus(tr('המחיקה נכשלה.')); });
        } })
      ]));
    });
  }

  /* Sealed queries are short-lived: fetch the same query again and renew() before expiry. */
  function scheduleRenew(expiresAt) {
    clearTimeout(renewTimer);
    renewTimer = setTimeout(function renew() {
      if (!user || !notesSub) return;
      Cloud.sealNotes().then(function (next) {
        scheduleRenew(next.expiresAt);
        notesSub.renew(next).catch(function () { clearTimeout(renewTimer); });
      }, function (err) {
        if (err && err.status === 401) return;          // signed out: stop renewing
        renewTimer = setTimeout(renew, 1000);
      });
    }, Math.max(0, expiresAt - Date.now() - RENEW_EARLY_MS));
  }

  function startNotes() {
    if (!window.NeonRealtime || notesSub) return;
    notesStatus(tr('מתחבר…'));
    Cloud.sealNotes().then(function (sealed) {
      rtClient = rtClient || window.NeonRealtime.createRealtimeClient({ url: window.Studeniqu.config.realtimeUrl });
      notesSub = rtClient.subscribe(sealed);
      notesSub.onChange(function (snap) {
        var s = snap.status;
        notesStatus(s === 'live' ? tr('מחובר · מתעדכן בזמן אמת') : s === 'stale' ? tr('מתעדכן…') :
          s === 'error' ? tr('העדכונים החיים נעצרו. רעננו את הדף.') : s === 'closed' ? '' : tr('מתחבר…'));
        if (snap.data) { notesLoaded = true; renderNotes(snap.data); }
      });
      scheduleRenew(sealed.expiresAt);
    }, function (err) {
      notesStatus(err && err.status === 503 ? tr('Realtime עדיין לא מוגדר בשרת.') : tr('לא הצלחנו להתחבר לעדכונים החיים.'));
    });
  }

  $('note-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var body = $('note-input').value.trim();
    if (!body || !user) return;
    $('note-input').value = '';
    // No local copy: the note appears through the live query once the write commits.
    Cloud.addNote(crypto.randomUUID(), body).catch(function () {
      notesStatus(tr('הפתק לא נשמר. נסו שוב.'));
      $('note-input').value = body;
    });
  });

  /* ---------- sign in / sign up (Neon Auth) ---------- */

  var authMode = 'signin';

  function show(view) {
    $('loading').hidden = view !== 'loading';
    $('auth-view').hidden = view !== 'auth';
    $('app-view').hidden = view !== 'app';
    $('app-toolbar').hidden = view !== 'app';
    $('user-bar').hidden = $('signout-btn').hidden = view !== 'app';
    if (view !== 'app') $('notif-panel').hidden = true;
  }

  function authError(text) {
    $('auth-error').textContent = text;
    $('auth-error').hidden = !text;
  }

  function authInfo(text) {
    $('auth-info').textContent = text;
    $('auth-info').hidden = !text;
  }

  /* signin, signup, forgot (ask for a code by email), reset (enter the code and a new password). */
  var AUTH_MODES = {
    signin: { title: 'התחברות', submit: 'התחברות' },
    signup: { title: 'הרשמה', submit: 'יצירת חשבון' },
    forgot: { title: 'שחזור סיסמה', submit: 'שליחת קוד למייל' },
    reset: { title: 'בחירת סיסמה חדשה', submit: 'שמירת הסיסמה והתחברות' }
  };

  /* The texts of the sign-in form for the current mode (also after a language change, which keeps what was typed). */
  function labelAuth() {
    $('auth-title').textContent = tr(AUTH_MODES[authMode].title);
    $('auth-submit').textContent = tr(AUTH_MODES[authMode].submit);
    $('password-label').textContent = authMode === 'reset' ? tr('סיסמה חדשה (לפחות 8 תווים)') : tr('סיסמה');
  }

  function setAuthMode(mode) {
    authMode = mode;
    labelAuth();
    var signup = mode === 'signup', reset = mode === 'reset';
    var recovery = reset || mode === 'forgot';
    $('auth-tabs').hidden = recovery;
    $('name-field').hidden = !signup;
    // A hidden required field would silently block the form, so "required" follows the mode.
    $('code-field').hidden = !reset;
    $('auth-code').required = reset;
    $('password-field').hidden = mode === 'forgot';
    $('auth-password').required = mode !== 'forgot';
    $('auth-password').value = '';
    $('auth-code').value = '';
    $('auth-password').setAttribute('autocomplete', mode === 'signin' ? 'current-password' : 'new-password');
    $('auth-email').readOnly = reset; // the code belongs to this address
    $('forgot-btn').hidden = mode !== 'signin';
    $('resend-btn').hidden = !reset;
    $('back-btn').hidden = !recovery;
    $('tab-signin').className = 'btn small' + (signup ? '' : ' primary');
    $('tab-signup').className = 'btn small' + (signup ? ' primary' : '');
    $('tab-signin').setAttribute('aria-selected', String(!signup));
    $('tab-signup').setAttribute('aria-selected', String(signup));
    authError('');
    authInfo('');
  }

  function enterApp(u) {
    user = u;
    $('user-name').textContent = u.name || u.email;
    show('loading');
    return Cloud.loadState().then(function (remote) {
      var local = remote.saved ? null : readLocal();
      var migrate = !!local && confirm(tr('נמצאו {n} משימות שנשמרו בדפדפן הזה לפני ההתחברות. להעביר אותן לחשבון שלך?', { n: local.tasks.length }));
      state = migrate ? local : remote.saved ? {
        tasks: remote.tasks,
        availability: Object.assign({}, defaultAvailability, remote.availability || {}),
        approvedPlan: remote.approvedPlan || null,
        planningSessions: remote.planningSessions || []
      } : emptyState();
      loadPriorities();
      Data.relabelSample(state, window.Studeniqu.sampleData); // shown in the chosen language; saved with the next change
      aiOn = remote.aiPlanning === true;
      aiPending = null;
      $('ai-note').hidden = !aiOn;
      $('task-ai-note').hidden = !aiOn;
      suggestion = null;
      resetSyllabus();
      $('syllabus').hidden = !aiOn;
      $('syllabus').open = false;
      draft = null;
      $('draft').hidden = true;
      resetForm();
      dataMsg('');
      show('app');
      renderAvailability();
      render();
      syncStatus(remote.saved ? tr('נטען מהחשבון ✓') : '');
      startNotes();
      if (migrate) {
        clearLocalAfterSave = true;
        save();
      }
    }, function (err) {
      user = null;
      show('auth');
      authError(Cloud.loadMessage(err));
      if (window.console) console.warn('STUDENIQU load failed:', err && (err.code || err.status || err.message));
    });
  }

  $('tab-signin').addEventListener('click', function () { setAuthMode('signin'); });
  $('tab-signup').addEventListener('click', function () { setAuthMode('signup'); });

  $('forgot-btn').addEventListener('click', function () { setAuthMode('forgot'); $('auth-email').focus(); });
  $('back-btn').addEventListener('click', function () { setAuthMode('signin'); $('auth-email').focus(); });

  function authBusy(busy) {
    ['auth-submit', 'resend-btn', 'back-btn'].forEach(function (id) { $(id).disabled = busy; });
  }

  function sendResetCode(email) {
    return Cloud.requestPasswordReset(email).then(function () {
      setAuthMode('reset');
      authInfo(tr('אם יש חשבון עם האימייל הזה, שלחנו אליו קוד. בדקו גם בתיקיית הספאם. לא הגיע קוד? ייתכן שעוד לא נרשמתם באתר הזה: חזרו ובחרו "הרשמה".'));
      $('auth-code').focus();
    });
  }

  function signedIn(u) {
    if (!u) {
      authError(tr('ההתחברות הצליחה, אבל הדפדפן לא שומר את עוגיית ההתחברות. אפשרו עוגיות לאתר או נסו דפדפן אחר.'));
      return;
    }
    $('auth-form').reset();
    setAuthMode('signin');
    return enterApp(u);
  }

  function runAuth(action) {
    authError('');
    authBusy(true);
    action().catch(function (err) {
      authError(Cloud.authMessage(err));
    }).then(function () {
      authBusy(false);
    });
  }

  $('resend-btn').addEventListener('click', function () {
    runAuth(function () { return sendResetCode($('auth-email').value.trim()); });
  });

  $('auth-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var email = $('auth-email').value.trim();
    var password = $('auth-password').value;
    var name = $('auth-name').value.trim() || email.split('@')[0];
    var code = $('auth-code').value.replace(/\s/g, '');
    runAuth(function () {
      if (authMode === 'forgot') return sendResetCode(email);
      if (authMode === 'signup') return Cloud.signUp(name, email, password).then(signedIn);
      if (authMode === 'signin') return Cloud.signIn(email, password).then(signedIn);
      return Cloud.resetPassword(email, code, password).then(function () {
        // From here the new password is saved, so a failed sign-in must not look like a failed reset.
        return Cloud.signIn(email, password).then(signedIn, function (err) {
          setAuthMode('signin');
          authInfo(tr('הסיסמה הוחלפה. התחברו עם הסיסמה החדשה.'));
          authError(Cloud.authMessage(err));
        });
      });
    });
  });

  $('signout-btn').addEventListener('click', function () {
    if ((pending || saving) && !confirm(tr('יש שינויים שעדיין לא נשמרו. לצאת בכל זאת?'))) return;
    clearTimeout(saveTimer);
    pending = false;
    clearTimeout(renewTimer);
    // A full page load drops the Realtime client and the previous user's rows.
    Cloud.signOut().catch(function () { /* the session is cleared locally anyway */ }).then(function () {
      window.location.reload();
    });
  });

  function start() {
    if (!Cloud.available()) {
      show('auth');
      $('auth-form').hidden = true;
      $('tab-signin').parentNode.hidden = true;
      $('auth-unavailable').hidden = false;
      return;
    }
    Cloud.currentUser().then(function (u) {
      if (u) return enterApp(u);
      show('auth');
    }, function () {
      show('auth');
    });
  }

  /* ---------- language: Hebrew, English or Arabic, for the whole page ---------- */

  function showLanguage() {
    document.querySelectorAll('#lang-switch button').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.value === I.lang()));
    });
    $('lang-switch').setAttribute('data-lang', I.lang());
  }

  /* Messages already on the page. What the student or the AI model wrote stays as it was written. */
  var MESSAGES = ['sync-status', 'data-msg', 'auth-error', 'auth-info', 'syl-status', 'syl-error', 'notes-status', 'voice-status', 'toast-text', 'log-status'];

  function refreshLanguage() {
    I.translatePage();
    showLanguage();
    labelAuth();
    MESSAGES.forEach(function (id) { $(id).textContent = I.again($(id).textContent); });
    document.querySelectorAll('#chat-log .msg.bot').forEach(function (m) { m.textContent = I.again(m.textContent); });
    if (suggestion) suggestion.error = I.again(suggestion.error);
    $('task-submit').textContent = editingId ? tr('שמירת שינויים') : tr('הוספת משימה');
    $('voice-label').textContent = recognizer && recognizer.listening() ? tr('עצירה') : tr('דיבור');
    renderSortOptions();
    $('np-exam-days').textContent = '';
    $('np-deadline-days').textContent = '';
    if ($('app-view').hidden) return;
    Data.relabelSample(state, window.Studeniqu.sampleData);
    renderAvailability();
    renderSylRows();
    renderNotes(noteRows);
    if (draft) {
      draft.plan = P.buildPlan(state.tasks, state.availability, draft.options, today());
      renderDraftNotes(draft.plan);
      renderDays($('draft-days'), draft.plan);
    }
    render();
  }

  $('lang-switch').addEventListener('click', function (e) {
    var button = e.target.closest('button');
    if (!button || button.value === I.lang()) return;
    if (recognizer) recognizer.stop(); // it was listening in the previous language
    I.set(button.value);
    refreshLanguage();
    $('lang-status').textContent = tr('השפה הוחלפה לעברית.');
    document.body.classList.remove('lang-changed');
    void document.body.offsetWidth; // restarts the fade
    document.body.classList.add('lang-changed');
  });

  I.start(document.body);
  I.translatePage();
  showLanguage();
  setupVoice();
  start();
})();
