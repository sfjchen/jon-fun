-- Records that a player started a game on a day, so friends' drawers show it as started before a result exists.
create table if not exists game_starts (
  group_code text not null,
  name text not null,
  game text not null,
  day date not null,
  started_at timestamptz not null default now(),
  primary key (group_code, name, game, day)
);
alter table game_starts enable row level security;
create index if not exists game_starts_group_day on game_starts (group_code, day);
