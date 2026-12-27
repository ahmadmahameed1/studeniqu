-- STUDENIQU database schema (Lakebase Postgres on Neon).
-- Applied by `npm run db:migrate`. Every statement is safe to run again.
-- user_id is the Neon Auth user id (the "sub" of the sign-in token).
-- Each statement ends with a semicolon at the end of a line.

create table if not exists tasks (
  user_id    text        not null,
  id         text        not null check (char_length(id) between 1 and 64),
  title      text        not null check (char_length(title) between 1 and 120),
  course     text        not null default '' check (char_length(course) <= 80),
  due        date        not null,
  est_hours  numeric(5,2) check (est_hours is null or (est_hours >= 0 and est_hours <= 200)),
  status     text        not null default 'todo' check (status in ('todo', 'doing', 'done')),
  subtasks   jsonb       not null default '[]'::jsonb check (jsonb_typeof(subtasks) = 'array'),
  position   integer     not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists student_settings (
  user_id       text        primary key,
  availability  jsonb       not null check (jsonb_typeof(availability) = 'object'),
  approved_plan jsonb       check (approved_plan is null or jsonb_typeof(approved_plan) = 'object'),
  updated_at    timestamptz not null default now()
);

-- Planning-time measurements for the success metric (spec section 6).
alter table student_settings add column if not exists planning_sessions jsonb not null default '[]'::jsonb;

-- Short notes shown as a live list (Neon Realtime). The primary key gives the stable replica identity
-- Realtime needs; row-level security stays off because Realtime rejects it (the sealed query filters by user).
create table if not exists notes (
  id         uuid        primary key,
  user_id    text        not null,
  body       text        not null check (char_length(body) between 1 and 280),
  created_at timestamptz not null default now()
);

create index if not exists notes_user_created on notes (user_id, created_at desc);

-- Daily count of AI requests, so the cost stays bounded. user_id '*' counts all users together.
-- Syllabus imports and task suggestions are counted apart, with the prefixes 'import:' and 'task:' ('import:<user id>', 'import:*').
create table if not exists ai_usage (
  user_id  text    not null,
  day      date    not null,
  requests integer not null default 0 check (requests >= 0),
  primary key (user_id, day)
);
