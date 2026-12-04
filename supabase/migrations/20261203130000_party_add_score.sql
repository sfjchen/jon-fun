-- Adds party points atomically through the server's service role.

create or replace function public.party_add_score(p_pin text, p_player text, p_delta int)
returns void
language sql
security definer
set search_path = public
as $$
  update party_players
  set score = score + p_delta
  where room_pin = p_pin and player_id = p_player::uuid;
$$;

revoke all on function public.party_add_score(text, text, int) from public, anon, authenticated;
grant execute on function public.party_add_score(text, text, int) to service_role;
