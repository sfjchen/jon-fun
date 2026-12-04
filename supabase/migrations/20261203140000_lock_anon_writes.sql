-- Migration: removes anon write access from game tables. Every write to them goes through API routes that use the
-- service role, which bypasses RLS, so these policies only let anyone holding the public anon key edit or delete
-- rooms, scores and hands directly. Read access stays, since clients read these tables and follow them in realtime.

do $$
declare
  p record;
begin
  for p in
    select tablename, policyname, cmd from pg_policies
    where schemaname = 'public'
      and cmd <> 'SELECT'
      and (coalesce(qual, '') = 'true' or coalesce(with_check, '') = 'true')
      and (tablename like 'party\_%' or tablename like 'poker\_%' or tablename like 'game24\_%'
        or tablename like 'pear\_navigator\_%' or tablename = 'daily_learn_entries')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
    if p.cmd = 'ALL' then
      execute format('create policy %I on public.%I for select to public using (true)',
        p.policyname || ' read', p.tablename);
    end if;
  end loop;
end $$;
