-- Migration: adds the trolley problem answers for the Goonies Christmas site at /goonies. Each friend's choice on each
-- problem is 1 row (pull the lever or not), so the page can show how much of the group agrees. Writes go through
-- /api/goonies/trolley with the service role, and only the service role reads them.

create table if not exists public.goonies_trolley (
  voter text not null check (char_length(voter) between 1 and 20),
  q text not null check (char_length(q) between 1 and 24),
  pull boolean not null,
  at timestamptz not null default now(),
  primary key (voter, q)
);

alter table public.goonies_trolley enable row level security;
