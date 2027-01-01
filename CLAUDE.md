# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project

STUDENIQU is an academic project (team: Ahmad Mahameed, Adyan Nujidat, Gizal Gudi): an app that helps university and college students manage academic tasks and deadlines and get an AI-proposed daily or weekly study plan that the student approves.

Current stage: first working version of the two core capabilities (tasks and study planning), with sign-up/sign-in and data saved per user in a database. Code is split into `frontend/` (static site, no build step, served by a small Node server) and `backend/` (Hono API on Node.js). Both run on Railway; data is on Neon (project "students q", `shiny-dew-66514721`, region aws-eu-central-1): Lakebase Postgres, Neon Auth (email and password), Realtime and Object Storage.

## Environments (Railway project `studeniqu`)

| Railway environment | Git branch | Neon branch | Services |
|---|---|---|---|
| `production` | `main` | `production` | `frontend`, `backend` |
| `dev` | `dev` | `dev` | `frontend`, `backend` |

- Pushing a branch deploys its environment. Root directories are `frontend` and `backend`. The backend health check is `/health`; it is called about every 30 s, so it must never query the database (that keeps Neon awake and uses up the free 100 CU-hours a month). To check the database by hand: `/health/db`. Automatic deploys need the Railway GitHub App to have access to this repository. To deploy by hand: `railway service redeploy --service <name> --environment <env> --from-source --yes`.
- Set a branch per environment by piping JSON to `railway environment edit --environment <env>`. Do not use `railway service source connect`: it changes the branch in both environments. Automatic deploys also need a deployment trigger per service and environment; list them with `railway api` (`environment { deploymentTriggers }`) and create missing ones with the `deploymentTriggerCreate` mutation.
- Backend variables: `DATABASE_URL`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`, `NEON_REALTIME_SECRET`, `ALLOWED_ORIGINS`, `PORT`, and optionally `NEON_AI_GATEWAY_BASE_URL`, `NEON_AI_GATEWAY_TOKEN` (secret). Frontend variables (public URLs): `AUTH_URL`, `API_URL`, `REALTIME_URL`, `PORT`.
- A new frontend domain must be added in three places: backend `ALLOWED_ORIGINS`, Neon Auth trusted domains (`neon neon-auth domain add`), and Realtime `allowedOrigins` in `backend/neon.ts`.
- Schema changes: run `npm run db:migrate` on the Neon `dev` branch first, and on `production` before merging into `main`.
- GitHub Pages still serves `main`; the root `index.html` only redirects to `frontend/`.

## Repository layout

- `README.md`: project overview and how to run (Hebrew, RTL).
- `docs/SPEC.md`: product spec (1 Nov 2026, updated 28 Dec 2026, Hebrew, RTL), the source of truth for scope and decisions. Section 10 lists what is built; update it when a feature ships.
- `docs/PLAN.md`: implementation plan for the current version.
- `frontend/index.html`, `css/style.css`: UI (written in Hebrew, RTL; English is LTR; light and dark). Warm palette tokens in `:root` (orange `#FF8A4C`, peach, coral, sun, teal, lilac); text on light surfaces uses the darker `--*-ink` tokens to keep 4.5:1 contrast, and buttons on bright fills use dark text (`--primary-text`). Fonts: Rubik (headings) and Assistant (body) from Google Fonts. The main title (`.brand`, centered, Fredoka 700 via `--font-title`) uses a gradient of `--title-1..3` (deep ink tones, each >= 4.5:1 on `--bg`, listed in `PALETTE`), an entry animation inside `prefers-reduced-motion: no-preference`, a hover shimmer, and a `forced-colors` fallback to `CanvasText`. The page background is a fixed `body::before` layer: peach, lilac and sun glows (`--bg-glow-1..3`, in `PALETTE`; text, muted, warn and title colors keep >= 4.5:1 on each) and a faint dot grid (`--bg-dot`); hidden in `forced-colors` mode.
- `frontend/js/i18n.js`, `js/i18n/en.js`, `js/i18n/ar.js`: the app in Hebrew, English and Arabic. **The Hebrew text is the key**: `tr('בעוד {n} ימים', { n: 3 })`; the dictionaries hold strings with the same `{placeholders}`, or a function for plurals. Texts in `index.html` are collected once at start (`I.start`) and need no markup; new Hebrew text anywhere needs an entry in both dictionaries (a test in `ai.test.js` fails otherwise). `I.again(text)` re-shows a message already on the page in the new language; `iso` isolates text in the other direction. The choice is in `localStorage` key `studeniqu.lang` (default Hebrew). `app.js` `refreshLanguage` re-renders without a reload and saves nothing. What the student wrote is not translated; untouched sample tasks follow the language (`data.js` `relabelSample`). `chat.js` and `voice.js` understand all three languages, and the API gets `lang` so the AI replies in it. `i18n.js` loads in `<head>`, before every other module.
- `frontend/js/theme.js` ([הצעה]): appearance choice (`auto`, `light`, `dark`), in `localStorage` key `studeniqu.theme`. It changes the media text of the `@media (prefers-color-scheme: dark)` rules in `style.css`, so write dark colors only in top-level blocks with exactly that condition. Loaded in `<head>` after the stylesheet.
- `frontend/js/planner.js`: pure planning functions (`buildPlan`, `missedSessions`, `weeklyHours`, `weekLoad` and `loadText` (work left on open tasks due in the next 7 days, overdue included, vs. weekly free hours), date helpers and the "מה לומדים היום" card helpers `todaySessions(plan, tasks, todayISO)` (one entry per task with its current title and status; deleted tasks skipped) and `todayText`). No DOM access.
- `frontend/js/chat.js`: pure Hebrew command parser (`applyCommand`) that returns new plan options. No DOM access.
- `frontend/js/voice.js` (experimental Voice Agent): Web Speech API wrapper (`createRecognizer`, `he-IL`) and pure `normalizeSpeech`, which turns spoken Hebrew number words into digits before "שעה/שעות" so `chat.js` understands them. No DOM access. `app.js` shows the recognized text and sends it to the chat only after the student confirms; the plan is still saved only on "אישור ושמירה". Works in Chrome and Edge (audio is processed by the browser vendor's speech service); other browsers fall back to typing.
- `frontend/js/motivation.js`: pure `quoteFor(date)` (one Hebrew quote per calendar day, cycling through `QUOTES`) and `progress(tasks)` for the dashboard motivation card; `app.js` renders it in `renderMotivation`. Tested in `tests/motivation.test.js`.
- `frontend/js/pomodoro.js` ([הצעה]; the spec lists a timer as outside the MVP): pure focus timer on one record (`clean`, `start`, `pause`, `reset`, `setMinutes`, `left`, `tick`, `clock`). It stores the end time, not a countdown. `app.js` `renderPomodoro` re-reads the record from `localStorage` key `studeniqu.pomodoro.<user id>` every half second while running, so two tabs agree. Display only: it does not change a task's hours. Tested in `tests/pomodoro.test.js`.
- `frontend/js/notify.js` (experimental, approved by the team): smart in-site notifications. Pure `build(tasks, prefs, todayISO)` (exams, recognized by title, and deadlines getting close; due today; overdue; done tasks skipped), `upcomingExams(tasks, todayISO)` (open exams from today on, closest first; `app.js` `renderExams` shows them in the "מבחנים קרובים" card, [הצעה]), `normalizePrefs`, `unreadCount`, `markRead`, `bellLabel`. Each id is task + due date + reminder step, so the next step is a new notification. `app.js` renders the bell and the panel (`renderNotifications`); preferences and read ids are in `localStorage` key `studeniqu.notify.<user id>` (no database change). Tested in `tests/notify.test.js`.
- Snooze ([הצעה]): `snooze(map, id, todayISO)` hides one notification until tomorrow, `awake(list, map, todayISO)` filters the list (the bell counts only these), `canSnooze` is false on the due day. Kept as `snoozed` in the same `studeniqu.notify.<user id>` record. Tested in `tests/snooze.test.js`.
- `frontend/js/data.js`: pure data functions (`fromSample`, `toExport`, `parseImport`). Imports are validated against the shape in `data/schema.json`.
- `frontend/js/accent.js` ([הצעה]): accent color from the palette (`COLORS`; default `orange` changes nothing), in `localStorage` key `studeniqu.accent`. Sets `--primary` and `--grad-warm` on `<html>`; every color keeps 4.5:1 with `--primary-text`. Tested in `tests/accent.test.js` and `a11y.test.js`.
- Reset (`#reset-btn`, `#reset-dialog`, `resetAll` in `app.js`): after a confirmation that offers a backup, saves an empty state, deletes the loaded notes and this browser's achievements; the account and the reminder preferences stay.
- `frontend/css/logo.svg`: the logo, used by `.brand::before` and as the tab icon. Heading and summary icons are inline line SVGs in `.icon` chips, `aria-hidden`.
- CSV export ([הצעה]): `csv(state)` in `frontend/js/excel.js` is the task table alone as CSV (UTF-8 with BOM, ISO dates, priority column; a text starting with `=`, `+`, `-` or `@` gets a leading apostrophe).
- `frontend/js/excel.js`: pure export of the tasks and the approved plan to a real `.xlsx` (hand-written ZIP and XML, no library), in the app's language and direction; titles are always text, never formulas. `app.js` `download` saves it. The JSON backup and restore (`toExport`, `parseImport`) are separate. Tested in `tests/excel.test.js`.
- `frontend/js/calendar.js` (experimental, [הצעה]): monthly calendar. Pure `monthGrid(month, tasks, plan, todayISO)` (weeks of 7 from Sunday, `null` outside the month), `dayInfo`, `dayLabel`, `hasItems`, `shiftMonth`, `monthTitle`; months are `'YYYY-MM'`. `app.js` `renderCalendar` draws a table; only days with tasks due or study hours from the approved plan are buttons, and the open day is listed under the table. Display only; the month and the open day are not saved. At 700px and below a cell shows the number of tasks instead of titles. Tested in `tests/calendar.test.js`.
- `frontend/js/priority.js` (experimental, [הצעה]): task priority chosen by the student. Pure `LEVELS`, `of`, `set` (a normal task has no `priority` field), `rank`, `toMap`, `applyMap`. The API drops the field and the database has no column, so `app.js` keeps the levels in `localStorage` key `studeniqu.priority.<user id>` (written in `save()`, put back after `loadState`); they are part of backup and restore. They affect only the list and its "priority" sort, not the plan or the "smart" sort: the weights of prioritization are an open team decision (spec). Loads before `data.js` and `search.js`.
- `frontend/js/search.js`: pure `filterTasks(tasks, query)` (case-insensitive substring match on task title, course or subtask title), `matchParts(text, query)` (parts for highlighting; `app.js` `highlighted` renders hits as `<mark>`) and the status filter: `STATUS_FILTERS` (all, todo, doing, done, overdue), `filterByStatus(tasks, status, todayISO)`, `statusCounts` and `resultText`; and sorting: `SORT_OPTIONS` (smart, due, course, priority, title, hours) and `sortTasks(tasks, by, todayISO, hoursFn, reversed)` and `sortOrderText(by, reversed)` (text of the order button, empty for "smart"; done tasks last, and tasks without a date or course after the others, also when reversed; ties by due date, then title; "smart" is the original overdue-first order). The course filter: `courseOptions(tasks, matching)` (all, each course once ignoring case and spaces, and "without a course" when needed, with counts) and `filterByCourse(tasks, value)`. `app.js` sorts, then applies search, then the course filter, then the status filter; course counts follow the search, status counts follow the search and the course. They only change the task list view; they are not saved and do not affect the summary or the plan.
- Priority filter ([הצעה]): `filterByPriority(tasks, value)` and `priorityOptions(tasks)` in `search.js`, applied in `renderTasks` after the course filter and before the status filter; the choice is not saved. Tested in `tests/priority-filter.test.js`.
- `frontend/js/metrics.js`: pure planning-time helpers for the success metric (`durationSeconds`, `formatDuration`, `planningStats`, `summaryText`, `savingsPercent`). A session runs from "propose plan" to "approve"; chat changes do not restart it, rejected drafts are not recorded. Records live in `state.planningSessions` (the last 200), are saved in `student_settings.planning_sessions`, and are part of export/import.
- `frontend/js/achievements.js` (experimental, approved by the team): pure `BADGES` (8, each with a test on the data), `weekOf` (Sunday to Saturday), `weekProgress`, `evaluate(state, log, todayISO, kept)` (earned badges are never taken away), `trackCompletions` (dates a task the moment it turns done; old done tasks get no date), `newlyEarned`, `celebrateText`. `app.js` renders the "ההישגים שלי" card and the `#toast` status message (`renderAchievements`); completion dates and earned badges are in `localStorage` key `studeniqu.achievements.<user id>` (no database change). Tested in `tests/achievements.test.js`.
- `frontend/data/`: `sample-data.js` (sample student data, dates relative to today), `schema.json` (export/import format), `README.md` (data model in Hebrew). Keep all three in sync when the data model changes.
- `frontend/js/charts.js` (experimental): pure `chartData` plus inline-SVG rendering with a table view. Single-series bars in `--series-1`; text uses text colors, not the series color. Show/table preferences in `localStorage` key `studeniqu.chartsPrefs`.
- `frontend/js/app.js`: state, sign-in screen, debounced saving to the API, and rendering. The old `localStorage` key `studeniqu.v1` is only read once after sign-in, to offer moving that data into the account.
- `frontend/js/cloud.js`: Neon Auth client (`signIn`, `signUp`, `signOut`, `currentUser`, and password reset by emailed code: `requestPasswordReset`, `resetPassword`) and API calls (`loadState`, `saveState`) with a cached short-lived JWT. Pure helpers `authMessage` and `tokenExpiry` are tested.
- `frontend/js/config.js`: public production URLs (not secrets). On Railway, `frontend/server.mjs` serves this path from the environment's variables instead.
- `frontend/server.mjs`: dependency-free static server; only `index.html`, `css/`, `js/`, `data/` and `tests/` are public.
- `frontend/js/vendor/neon-auth.js`: `@neon/auth` bundled as a classic script exposing `window.NeonAuth`. Built by `npm run build:auth` from `scripts/neon-auth-entry.mjs`; do not edit by hand.
- `backend/src/server.ts` starts the API; `backend/src/app.ts`: the Hono routes. `GET /state` and `PUT /state` verify the Neon Auth JWT (JWKS + issuer) and only touch rows with that user's `user_id`. Validation mirrors `js/data.js` `parseImport`. CORS allows only the origins in `ALLOWED_ORIGINS` (default: `localhost:8765`).
- `backend/src/ai-plan.ts`: AI planning, `POST /plan/chat`. Claude (default `claude-haiku-5-5`, override with `AI_MODEL`) through the Neon AI Gateway turns free Hebrew text into plan *options*; `buildPlan` in the browser still builds the schedule, and nothing is saved before approval. On only when `NEON_AI_GATEWAY_BASE_URL` and `NEON_AI_GATEWAY_TOKEN` are set (`GET /state` returns `aiPlanning`); on any failure `app.js` falls back to `chat.js`. Daily limits in table `ai_usage` (`AI_DAILY_LIMIT` 20 per user, `AI_DAILY_LIMIT_TOTAL` 300). Never log request text or send names or emails to the model. `npm test` in `backend/` uses a fake model and costs nothing.
- `backend/src/ai-import.ts`: syllabus import, `POST /import/syllabus` with `{ today, text }` or `{ today, file }` (base64 PDF, docx, JPEG, PNG or WebP; the kind is read from the bytes). The browser sends only `word/document.xml` of a docx (`slimWord` in `syllabus.js`, so pictures never leave the computer; up to 30 MB); its text comes from `wordText` (`fflate`), and photos are shrunk to a 2000 px JPEG in `app.js` before sending. Claude returns assignments; `readItems` validates them (a missing or impossible date or duration becomes `null`, never invented). `pdf-lib` counts pages before anything is paid for (20 pages, 3 MB; the gateway has no token counting). The document is never stored or logged. Daily limits `AI_IMPORT_LIMIT` 5 and `AI_IMPORT_LIMIT_TOTAL` 50, counted in `ai_usage` under the prefix `import:`.
- `frontend/js/syllabus.js`: pure helpers for that import (`fileProblem`, `reviewRows`, `toTasks`, messages). `app.js` shows the items for review; they become tasks only when the student adds them. The section is hidden when `aiPlanning` is false. Keep its limits in sync with `ai-import.ts`.
- `backend/src/ai-task.ts`: `POST /task/suggest` for one task returns `{ estHours, subtasks, reason }` (null hours or an empty list when the title is too vague). Only the task's title, course, due date, hours and steps are sent. Daily limits `AI_TASK_LIMIT` 20 and `AI_TASK_LIMIT_TOTAL` 200, prefix `task:`.
- `frontend/js/suggest.js`: pure helpers for it (`toDraft`, `apply`, `errorText`); `app.js` shows the draft inside the task (`renderSuggestion`) and changes the task only on "הוספה למשימה". Hours the student wrote are never replaced by default.
- `backend/src/notes-live.ts` (Neon Realtime, beta): the `notesQuery(userId)` live query (`rawSql`) and `createNotesRealtime`. `app.ts` seals it at `POST /notes/live` and writes notes at `POST /notes` and `DELETE /notes/:id`, returning each write's `txid`. `NEON_REALTIME_SECRET` never goes to the browser.
- `frontend/js/vendor/neon-realtime.js`: the `@neon/realtime/client` SDK bundled as `window.NeonRealtime` by `npm run build:realtime`; do not edit by hand. The public Realtime URL is in `js/config.js`. The live notes card in `app.js` subscribes with the sealed query and renews it 10 s before it expires.
- `backend/scripts/realtime-proof.ts`: `npm run realtime:proof` seals the query for a throwaway user, subscribes with the client SDK, inserts and deletes a real row, and checks the subscriber sees both. Cleans up after itself.
- `backend/db/schema.sql` + `backend/db/migrate.mjs`: tables `tasks`, `student_settings` and `notes` (primary key `id`, no row-level security, as Realtime requires). `npm run db:migrate` applies the schema over HTTPS (port 5432 is blocked on the dev machine).
- `backend/neon.ts`: declares `auth: true`, the private Object Storage bucket `documents` (for future document import; unused so far) and Realtime. Apply to the checked-out Neon branch with `npm run neon:deploy`.
- `frontend/tests/tests.html` + `tests/planner.test.js`: browser tests for planner, chat, data, charts and cloud helpers; `tests/voice.test.js` (voice, with a fake SpeechRecognition) registers into `window.STUDENIQU_EXTRA_TESTS`, which `planner.test.js` runs.
- `frontend/tests/a11y.js` + `tests/a11y.test.js`: accessibility helpers (contrast ratio, accessible name, automatic audit) and tests that load `index.html` in an iframe with a fake signed-in user (need a local static server; on `file://` they report "skipped").

## Accessibility (WCAG 2.2 AA)

- Every control needs an accessible name; per-task controls include the task title (`'מחיקת המשימה ' + task.title`).
- Controls that re-render get `data-focus="<stable key>"` so `renderTasks` can restore focus. After an action that removes or hides the focused element, move focus with `moveFocus(id)`.
- Never remove the focus outline without a `:focus-visible` replacement. Use `--focus` for rings and `--control-border` for form controls; text colors must stay >= 4.5:1 and UI parts >= 3:1 in light and dark. When a color changes, update `PALETTE` in `tests/a11y.test.js`.
- Charts are `role="img"` with an `aria-label` that lists every value; nothing focusable inside them.
- Use logical CSS properties (`inset-inline-start`, `padding-inline-start`) to keep RTL working.

## Code conventions

- Plain ES5-style classic scripts sharing the `window.Studeniqu` namespace; no build step for the web app. Sign-in needs an http(s) origin, so run the app from `http://localhost:8765` (or GitHub Pages), not `file://`.
- `backend/.env.local` (written by `neon checkout`) holds `DATABASE_URL` and other secrets and is gitignored, like every `.env*` file. Never commit it or any key. Local work uses the Neon `dev` branch. Port 5432 is blocked on the dev machine, so the local backend starts but cannot reach the database there; test data routes on Railway `dev`.
- Keep planning and chat logic pure and covered by tests; keep DOM code in `app.js`.
- When the data model changes, update `frontend/js/data.js`, `frontend/data/schema.json`, `frontend/data/README.md`, `backend/db/schema.sql` and the validation in `backend/src/app.ts` together.
- Build DOM with `textContent`, never `innerHTML` with user data.
- The schedule is built by a local algorithm; an AI model only interprets free-text change requests. When adding a plan option, update `defaultOptions`/`buildPlan` in `planner.js` and `cleanOptions`, the tool schema and `readAnswer` in `ai-plan.ts` together. Never commit API keys; the repo is public.

## Testing

Open `frontend/tests/tests.html` in a browser (via a local static server if `file://` blocks scripts). Run `npm test` and `npm run typecheck` in `backend/`. All tests must pass before pushing.

## Branches

- `main`: stable, reviewed content.
- `dev`: ongoing work. Make changes here and merge into `main` through a pull request.
- `feature/*`: experimental features branched from `dev` (e.g. `feature/charts-experimental`). Merge into `dev` only after the team approves.

## Writing rules for the spec

- Write in Hebrew, in the team's voice ("אנחנו מגדירים…"), not as a summary of a conversation.
- Keep RTL by wrapping Markdown content in `<div dir="rtl"> … </div>`.
- Do not invent interview results, decisions, integrations or numbers. Anything the team has not approved is marked **[הצעה]**.
- Keep every decision and open item. Unresolved items go in section 8 (החלטות פתוחות לפני פיתוח).
- When a section changes, update the reviewer-notes table (section 9) if it maps to that section.

## Core product principles (from the spec)

- The AI agent proposes; it never applies a change without the student's approval.
- Every value extracted from an imported document requires approval before it is saved.
- MVP core (priority): 1 tasks and deadlines, 2 AI study planning (daily or weekly plan, changes via chat, approval before saving). The other MVP capabilities (schedule, import, dashboard) are not ranked; do not rank them without a team decision.
- Success metric: at least 40% time saved on study planning vs. manual planning (a future target, not a measured result).
- MVP languages: Hebrew, English, Arabic (RTL and LTR).
