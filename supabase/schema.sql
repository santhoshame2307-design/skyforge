-- ─────────────────────────────────────────────────────────────
--  SKYFORGE leaderboard — run this in Supabase → SQL Editor
-- ─────────────────────────────────────────────────────────────
create extension if not exists pgcrypto;

create table if not exists public.leaderboard (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  player_name      text        not null check (char_length(trim(player_name)) between 1 and 40),
  division         text        not null check (char_length(trim(division)) between 1 and 40),
  success          boolean     not null,                                   -- did the aircraft fly?
  completion_pct   smallint    not null check (completion_pct between 0 and 100), -- % of the 20 assembly decisions done right (best try)
  attempts         smallint    not null check (attempts between 1 and 3),  -- tries used
  duration_seconds integer     not null check (duration_seconds between 0 and 86400), -- hangar entry → final flight
  score            integer     not null default 0 check (score between 0 and 1000),
  manual_peeks     smallint    not null default 0 check (manual_peeks between 0 and 999)
);

-- ranking: flew first, then highest completion, fewest tries, fastest time
create index if not exists leaderboard_rank_idx
  on public.leaderboard (success desc, completion_pct desc, attempts asc, duration_seconds asc);
create index if not exists leaderboard_division_idx on public.leaderboard (division);

-- Row Level Security: anyone with the anon key can read the board and add a run,
-- nobody can edit or delete runs from the browser.
alter table public.leaderboard enable row level security;

drop policy if exists "leaderboard is public" on public.leaderboard;
create policy "leaderboard is public"
  on public.leaderboard for select
  to anon, authenticated
  using (true);

drop policy if exists "anyone can submit a run" on public.leaderboard;
create policy "anyone can submit a run"
  on public.leaderboard for insert
  to anon, authenticated
  with check (true);

-- Optional: best run per player + division (handy for a "personal best" board)
create or replace view public.leaderboard_best
with (security_invoker = true) as
select distinct on (lower(player_name), lower(division)) *
from public.leaderboard
order by lower(player_name), lower(division),
         success desc, completion_pct desc, attempts asc, duration_seconds asc;
