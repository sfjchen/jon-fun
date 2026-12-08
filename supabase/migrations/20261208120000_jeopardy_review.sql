-- Migration: adds review drafts for Jeopardy boards. 1 row per board holds every candidate question (picks,
-- backups and cuts) that /games/jeopardy/review edits; saving rebuilds the board's clues from the picks. Only the
-- service role reads or writes, through /api/goonies/jeopardy, since drafts quote private group chats.

create table if not exists public.jeopardy_review (
  slug text primary key references public.jeopardy_boards (slug) on delete cascade,
  doc jsonb not null,
  version bigint not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.jeopardy_review enable row level security;
