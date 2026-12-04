-- Migration: publishes a party transition and its score awards in 1 transaction. A transition first claims the room
-- (phase party_transition) and runs its writes. Points are no longer added during those writes, where a failure and
-- retry could add them twice. They ride along here and land exactly once, together with the next phase, or not at
-- all if another request already published or rolled back the claim.

create or replace function party_publish_transition(p_pin text, p_version int, p_patch jsonb, p_awards jsonb)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  n party_rooms;
begin
  select * into n from party_rooms
    where pin = p_pin and version = p_version and phase = 'party_transition'
    for update;
  if not found then
    return false;
  end if;
  n := jsonb_populate_record(n, p_patch);
  update party_rooms
    set phase = n.phase, round_index = n.round_index, step_index = n.step_index, deadline_at = n.deadline_at,
        settings = n.settings, updated_at = now(), last_activity = now(), version = p_version + 1
    where pin = p_pin;
  update party_players pl
    set score = pl.score + a.delta
    from (
      select (e ->> 'player')::uuid as pid, sum((e ->> 'delta')::int) as delta
      from jsonb_array_elements(coalesce(p_awards, '[]'::jsonb)) e
      group by 1
    ) a
    where pl.room_pin = p_pin and pl.player_id = a.pid;
  return true;
end;
$$;

revoke all on function party_publish_transition(text, int, jsonb, jsonb) from public, anon, authenticated;

drop function if exists party_add_score(text, text, int);
