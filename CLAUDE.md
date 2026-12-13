# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project

STUDENIQU is an academic project (team: Ahmad Mahameed, Adyan Nujidat, Gizal Gudi): an app that helps university and college students manage academic tasks and deadlines and get an AI-proposed daily or weekly study plan that the student approves.

Current stage: first working version of the two core capabilities (tasks and study planning), with sign-up/sign-in and data saved per user in a database. The web app is a static site with no build step; the backend runs on Neon (project "students q", `shiny-dew-66514721`, region aws-eu-central-1): Lakebase Postgres, Neon Auth (email and password) and one Neon Function (the API).

## Repository layout

- `README.md`: project overview and how to run (Hebrew, RTL).
- `docs/SPEC.md`: product spec (1 Nov 2026, Hebrew, RTL), the source of truth for scope and decisions.
- `docs/PLAN.md`: implementation plan for the current version.
- `index.html`, `css/style.css`: UI (Hebrew, RTL, light and dark).
- `js/planner.js`: pure planning functions (`buildPlan`, `missedSessions`, date helpers). No DOM access.
- `js/chat.js`: pure Hebrew command parser (`applyCommand`) that returns new plan options. No DOM access.
- `js/data.js`: pure data functions (`fromSample`, `toExport`, `parseImport`). Imports are validated against the shape in `data/schema.json`.
- `data/`: `sample-data.js` (sample student data, dates relative to today), `schema.json` (export/import format), `README.md` (data model in Hebrew). Keep all three in sync when the data model changes.
- `js/charts.js` (experimental): pure `chartData` plus inline-SVG rendering with a table view. Single-series bars in `--series-1`; text uses text colors, not the series color. Show/table preferences in `localStorage` key `studeniqu.chartsPrefs`.
- `js/app.js`: state, sign-in screen, debounced saving to the API, and rendering. The old `localStorage` key `studeniqu.v1` is only read once after sign-in, to offer moving that data into the account.
- `js/cloud.js`: Neon Auth client (`signIn`, `signUp`, `signOut`, `currentUser`) and API calls (`loadState`, `saveState`) with a cached short-lived JWT. Pure helpers `authMessage` and `tokenExpiry` are tested.
- `js/config.js`: public Neon Auth and API URLs (not secrets).
- `js/vendor/neon-auth.js`: `@neon/auth` bundled as a classic script exposing `window.NeonAuth`. Built by `npm run build:auth` from `scripts/neon-auth-entry.mjs`; do not edit by hand.
- `api/index.ts`: Hono API on Neon Functions. `GET /state` and `PUT /state` verify the Neon Auth JWT (JWKS + issuer) and only touch rows with that user's `user_id`. Validation mirrors `js/data.js` `parseImport`. CORS allows only the GitHub Pages origin and `localhost:8765`.
- `api/notes-live.ts` (Neon Realtime, beta): the `notesQuery(userId)` live query (`rawSql`) and `createNotesRealtime`. `api/index.ts` seals it at `POST /notes/live` and writes notes at `POST /notes` and `DELETE /notes/:id`, returning each write's `txid`. The secret reaches the function as `REALTIME_SECRET` (declared in `neon.ts`) and never goes to the browser.
- `js/vendor/neon-realtime.js`: the `@neon/realtime/client` SDK bundled as `window.NeonRealtime` by `npm run build:realtime`; do not edit by hand. The public Realtime URL is in `js/config.js`. The live notes card in `app.js` subscribes with the sealed query and renews it 10 s before it expires.
- `scripts/realtime-proof.ts`: `npm run realtime:proof` seals the query for a throwaway user, subscribes with the client SDK, inserts and deletes a real row, and checks the subscriber sees both. Cleans up after itself.
- `db/schema.sql` + `db/migrate.mjs`: tables `tasks`, `student_settings` and `notes` (primary key `id`, no row-level security, as Realtime requires). `npm run db:migrate` applies the schema over HTTPS (port 5432 is blocked on the dev machine).
- `neon.ts`: declares `auth: true`, the private Object Storage bucket `documents` (for future document import; unused so far), Realtime, and the `api` function. Deploy with `npm run deploy` (`neon deploy --env .env.local`).
- `tests/tests.html` + `tests/planner.test.js`: browser tests for planner, chat, data, charts and cloud helpers.

## Code conventions

- Plain ES5-style classic scripts sharing the `window.Studeniqu` namespace; no build step for the web app. Sign-in needs an http(s) origin, so run the app from `http://localhost:8765` (or GitHub Pages), not `file://`.
- `.env.local` (written by `neon link`) holds `DATABASE_URL` and is gitignored. Never commit it or any key.
- Keep planning and chat logic pure and covered by tests; keep DOM code in `app.js`.
- When the data model changes, update `js/data.js`, `data/schema.json`, `data/README.md`, `db/schema.sql` and the validation in `api/index.ts` together.
- Build DOM with `textContent`, never `innerHTML` with user data.
- The planner is a local algorithm, not an AI model. Never commit API keys; the repo is public.

## Testing

Open `tests/tests.html` in a browser (via a local static server if `file://` blocks scripts). All tests must pass before pushing.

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
