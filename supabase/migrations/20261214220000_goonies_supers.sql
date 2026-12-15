-- Migration: adds async superlative votes for the Goonies Christmas site at /goonies. Each friend's pick on each card
-- is 1 row, so everyone can vote on their own time and see how the group voted once they have. Writes go through
-- /api/goonies/superlatives with the service role, and only the service role reads them.

create table if not exists public.goonies_supers (
  voter text not null check (char_length(voter) between 1 and 20),
  card text not null check (char_length(card) between 1 and 170),
  choice text not null check (char_length(choice) between 1 and 20),
  at timestamptz not null default now(),
  primary key (voter, card)
);

alter table public.goonies_supers enable row level security;
