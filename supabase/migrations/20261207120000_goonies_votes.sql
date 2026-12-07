-- Migration: adds the live votes for the Goonies Christmas site at /goonies. 1 room row holds the card on the TV, its
-- round and whether it is revealed; each phone's vote is 1 row per round. Writes go through /api/goonies with the
-- service role, and everyone may read both tables and follow them in realtime.

create table if not exists public.goonies_room (
  id text primary key,
  card text not null default '' check (char_length(card) <= 170),
  round int not null default 0,
  reveal boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.goonies_votes (
  round int not null,
  voter text not null check (char_length(voter) between 1 and 20),
  choice text not null check (char_length(choice) between 1 and 20),
  at timestamptz not null default now(),
  primary key (round, voter)
);

alter table public.goonies_room enable row level security;
alter table public.goonies_votes enable row level security;
create policy "goonies room read" on public.goonies_room for select to public using (true);
create policy "goonies votes read" on public.goonies_votes for select to public using (true);

insert into public.goonies_room (id) values ('main') on conflict (id) do nothing;

alter publication supabase_realtime add table public.goonies_room, public.goonies_votes;
