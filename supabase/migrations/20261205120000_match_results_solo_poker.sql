-- Migration: opens match_results to every main-page game on sfjc.dev/leaderboards?tab=games. Solo runs (24 solves,
-- SET deck clears) file under the player's board group like Daily scores, and Poker records 1 row per player per hand.
-- match_board aggregates the rows per player for the API, so the page never pulls raw rows.

alter table match_results drop constraint if exists match_results_game_check;
alter table match_results add constraint match_results_game_check check (game in ('24', 'set', 'poker'));
alter table match_results add column if not exists mode text not null default 'group' check (mode in ('solo', 'group'));
alter table match_results add column if not exists group_code text not null default 'public';
alter table match_results add column if not exists hints int;

create index if not exists match_results_mode_played_idx on match_results (mode, played_at);

-- Sums each player's rows per mode and game since p_since. Solo rows count only on the viewer's group board, and
-- times count only runs without hints. Names merge regardless of case.
create or replace function match_board(p_since timestamptz, p_group text)
returns table (
  mode text, game text, name text, played bigint, wins bigint, total bigint, sets bigint, best_ms int, avg_ms int
)
language sql stable security invoker set search_path = public as $$
  select mode, game, min(player_name), count(*), count(*) filter (where won), coalesce(sum(score), 0),
    coalesce(sum(sets_found), 0), min(solve_ms_best) filter (where coalesce(hints, 0) = 0),
    round(avg(coalesce(solve_ms_avg, solve_ms_best)) filter (where coalesce(hints, 0) = 0))::int
  from match_results
  where played_at >= p_since and (mode = 'group' or group_code = p_group)
  group by mode, game, lower(player_name)
$$;

revoke all on function match_board(timestamptz, text) from public, anon, authenticated;
grant execute on function match_board(timestamptz, text) to service_role;
