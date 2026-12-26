-- Migration: closes anon reads of daily_learn_entries. The policy left by 20261203140000_lock_anon_writes let anyone
-- with the public anon key read every daily log and its user_id, which is the writer's sync key. The app reads the
-- table only through API routes on the service role.

do $$
declare
  p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'daily_learn_entries'
  loop
    execute format('drop policy %I on public.daily_learn_entries', p.policyname);
  end loop;
end $$;

alter table public.daily_learn_entries enable row level security;
revoke all on public.daily_learn_entries from anon, authenticated;
