-- Migration: adds the live votes for the Sibbos Christmas site at /sibbos, the same shape as goonies_room and
-- goonies_votes. 1 room row holds the card on the TV, its round and whether it is revealed; each phone's vote is 1 row
-- per round. Writes go through /api/sibbos with the service role, and everyone may read both tables in realtime.

create table if not exists public.sibbos_room (
  id text primary key,
  card text not null default '' check (char_length(card) <= 170),
  round int not null default 0,
  reveal boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.sibbos_votes (
  round int not null,
  voter text not null check (char_length(voter) between 1 and 20),
  choice text not null check (char_length(choice) between 1 and 20),
  at timestamptz not null default now(),
  primary key (round, voter)
);

alter table public.sibbos_room enable row level security;
alter table public.sibbos_votes enable row level security;
create policy "sibbos room read" on public.sibbos_room for select to public using (true);
create policy "sibbos votes read" on public.sibbos_votes for select to public using (true);

insert into public.sibbos_room (id) values ('main') on conflict (id) do nothing;

alter publication supabase_realtime add table public.sibbos_room, public.sibbos_votes;
