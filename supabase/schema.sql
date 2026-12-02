-- ─────────────────────────────────────────────────────────────
--  SKYFORGE leaderboard — run this in Supabase → SQL Editor
-- ─────────────────────────────────────────────────────────────
create extension if not exists pgcrypto;

-- One finished campaign per player (name + division). Max 3 tries per campaign.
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

-- a player (same name + division, case-insensitive) can only be on the board once
create unique index if not exists leaderboard_player_uniq
  on public.leaderboard (lower(trim(player_name)), lower(trim(division)));

-- ranking: flew first, then highest completion, fewest tries, fastest time
create index if not exists leaderboard_rank_idx
  on public.leaderboard (success desc, completion_pct desc, attempts asc, duration_seconds asc);
create index if not exists leaderboard_division_idx on public.leaderboard (division);

-- Every test flight is logged here so the 3-try limit survives refreshes / other devices.
create table if not exists public.flight_attempts (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  player_name    text     not null check (char_length(trim(player_name)) between 1 and 40),
  division       text     not null check (char_length(trim(division)) between 1 and 40),
  attempt_no     smallint not null check (attempt_no between 1 and 3),
  success        boolean  not null,
  completion_pct smallint not null check (completion_pct between 0 and 100),
  primary_fault  text     check (char_length(primary_fault) <= 40)
);
create unique index if not exists flight_attempts_uniq
  on public.flight_attempts (lower(trim(player_name)), lower(trim(division)), attempt_no);

-- Row Level Security
alter table public.leaderboard enable row level security;
alter table public.flight_attempts enable row level security;

drop policy if exists "leaderboard is public" on public.leaderboard;
create policy "leaderboard is public" on public.leaderboard
  for select to anon, authenticated using (true);

drop policy if exists "anyone can submit a run" on public.leaderboard;
create policy "anyone can submit a run" on public.leaderboard
  for insert to anon, authenticated with check (true);

-- attempts: insert only (read through player_status below)
drop policy if exists "anyone can log an attempt" on public.flight_attempts;
create policy "anyone can log an attempt" on public.flight_attempts
  for insert to anon, authenticated with check (true);

-- How many tries has this player used, and are they done?
create or replace function public.player_status(p_name text, p_division text)
returns table (attempts_used int, finished boolean)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce((select max(attempt_no)::int from public.flight_attempts
              where lower(trim(player_name)) = lower(trim(p_name))
                and lower(trim(division))    = lower(trim(p_division))), 0) as attempts_used,
    exists (select 1 from public.leaderboard
            where lower(trim(player_name)) = lower(trim(p_name))
              and lower(trim(division))    = lower(trim(p_division)))
    or exists (select 1 from public.flight_attempts
               where lower(trim(player_name)) = lower(trim(p_name))
                 and lower(trim(division))    = lower(trim(p_division))
                 and (success or attempt_no >= 3)) as finished;
$$;
revoke all on function public.player_status(text, text) from public;
grant execute on function public.player_status(text, text) to anon, authenticated;

-- Optional: best run per player + division
create or replace view public.leaderboard_best
with (security_invoker = true) as
select distinct on (lower(player_name), lower(division)) *
from public.leaderboard
order by lower(player_name), lower(division),
         success desc, completion_pct desc, attempts asc, duration_seconds asc;
