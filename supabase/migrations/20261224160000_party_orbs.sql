-- Migration: adds Orb Night, the group version of the Daily Orbs format, to the party rooms. 1 row holds 1 player's
-- progress on 1 puzzle, and v counts its writes so 2 racing guesses never overwrite each other. Only the service role
-- reads or writes it, since found items would give answers away while a round is on.

alter table public.party_rooms drop constraint if exists party_rooms_game_kind_check;
alter table public.party_rooms add constraint party_rooms_game_kind_check
  check (game_kind in ('quiplash', 'fibbage', 'eay', 'orbs'));

create table if not exists public.party_orbs_runs (
  room_pin text not null references public.party_rooms(pin) on delete cascade,
  round_index int not null,
  player_id uuid not null,
  found jsonb not null default '[]'::jsonb,
  misses jsonb not null default '[]'::jsonb,
  quit boolean not null default false,
  v int not null default 0,
  primary key (room_pin, round_index, player_id)
);

alter table public.party_orbs_runs enable row level security;
