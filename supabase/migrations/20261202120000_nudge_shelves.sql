-- Gives each shelf its own nudges, so a friend can be nudged once a day for Daily and once for Beta.
alter table nudges add column if not exists shelf text not null default 'daily' check (shelf in ('daily', 'beta'));
alter table nudges drop constraint if exists nudges_pkey;
alter table nudges add primary key (group_code, from_name, to_name, day, shelf);
