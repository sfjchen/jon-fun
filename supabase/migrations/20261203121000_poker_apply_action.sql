-- Migration: applies 1 poker betting action in 1 transaction. The action route computes the result, and this
-- function writes it only while the table is still in the state the result was computed from (compare-and-set on
-- the game state row, which also locks it). A double submit or 2 racing requests apply once, and no other request
-- can see the turn moved before the player rows are written.

create or replace function poker_apply_action(
  p_pin text,
  p_player text,
  p_hand int,
  p_from_action_on int,
  p_from_round text,
  p_from_bet int,
  p_from_pot int,
  p_state jsonb,
  p_seat jsonb,
  p_reopen boolean,
  p_reset_street boolean,
  p_action text,
  p_amount int
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update poker_game_state
    set current_bet = (p_state ->> 'current_bet')::int,
        pot_main = (p_state ->> 'pot_main')::int,
        action_on = (p_state ->> 'action_on')::int,
        betting_round = p_state ->> 'betting_round'
    where room_pin = p_pin and hand_number = p_hand and action_on = p_from_action_on
      and betting_round = p_from_round and current_bet = p_from_bet and pot_main = p_from_pot;
  if not found then
    return false;
  end if;
  update poker_players
    set has_acted = true,
        has_folded = (p_seat ->> 'has_folded')::boolean,
        current_bet = (p_seat ->> 'current_bet')::int,
        chips = (p_seat ->> 'chips')::int,
        is_all_in = (p_seat ->> 'is_all_in')::boolean
    where room_pin = p_pin and player_id = p_player;
  if p_reopen then
    update poker_players set has_acted = false where room_pin = p_pin and player_id <> p_player;
  end if;
  if p_reset_street then
    update poker_players set has_acted = false, current_bet = 0 where room_pin = p_pin;
  end if;
  insert into poker_actions (room_pin, hand_number, player_id, action, amount, timestamp)
    values (p_pin, p_hand, p_player, p_action, p_amount, now());
  update poker_rooms set last_activity = now() where pin = p_pin;
  return true;
end;
$$;

revoke all on function poker_apply_action(
  text, text, int, int, text, int, int, jsonb, jsonb, boolean, boolean, text, int
)
  from public, anon, authenticated;
