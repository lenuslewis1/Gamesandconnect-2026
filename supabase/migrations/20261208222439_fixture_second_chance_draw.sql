create or replace function event_ops.change_fixture_ballot(event_key text, game_key text, operation text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  state event_ops.fixture_ballots%rowtype;
  latest jsonb;
  next_round jsonb;
  expected_teams integer[];
  draw_order integer[];
  sorted_draw integer[];
  match_index integer;
  winner integer;
  defeated integer[];
  returning_team integer;
  round_complete boolean;
begin
  if auth.uid() is null or coalesce(event_ops.role_for(event_key),'') not in ('super_admin','event_lead','judge') then
    raise exception 'Only an event lead or judge can save a fixture draw.' using errcode = '42501';
  end if;
  perform 1 from event_ops.events where id=event_key for update;
  if not exists(select 1 from event_ops.games where event_id=event_key and id=game_key) then
    raise exception 'Select a game for this event.';
  end if;

  select * into state from event_ops.fixture_ballots where event_id=event_key and game=game_key;
  state.revision := coalesce(state.revision,0);
  state.rounds := coalesce(state.rounds,'[]');
  if state.revision is distinct from (payload->>'revision')::integer then
    raise exception 'Another operator updated the draw. Review the latest fixtures before trying again.';
  end if;
  latest := state.rounds->-1;
  if latest is not null then
    select array_agg((fixture->>'winner')::integer order by (fixture->>'winner')::integer),
      array_agg(case when fixture->>'winner'=fixture->>'first' then (fixture->>'second')::integer else (fixture->>'first')::integer end)
        filter (where fixture->>'second' is not null and fixture->>'winner' is not null),
      max((fixture->>'returning_team')::integer),bool_and(fixture->>'winner' is not null)
    into expected_teams,defeated,returning_team,round_complete
    from jsonb_array_elements(latest) as fixture;
  end if;

  if operation='publish_round' then
    if latest is null then
      select array_agg(number order by number) into expected_teams from event_ops.teams where event_id=event_key;
    else
      if not round_complete then
        raise exception 'Record every winner before drawing the next round.';
      end if;
      if cardinality(expected_teams) in (3,5) then
        if returning_team is null or not coalesce(returning_team=any(defeated),false) then
          raise exception 'Draw a returning team from this round’s losing teams first.';
        end if;
        select array_agg(team order by team) into expected_teams from unnest(expected_teams || returning_team) as team;
      end if;
    end if;
    if coalesce(cardinality(expected_teams),0) < 2 then
      raise exception 'At least two eligible teams are needed for another draw.';
    end if;
    if jsonb_typeof(payload->'teams') is distinct from 'array'
      or jsonb_array_length(payload->'teams') <> cardinality(expected_teams) then
      raise exception 'The draw must contain every eligible team once.';
    end if;
    select array_agg(value::integer order by position), array_agg(value::integer order by value::integer)
      into draw_order, sorted_draw from jsonb_array_elements_text(payload->'teams') with ordinality as entries(value,position);
    if sorted_draw is distinct from expected_teams then
      raise exception 'The draw must contain every eligible team once.';
    end if;

    select jsonb_agg(jsonb_build_object(
      'first',draw_order[position], 'second',draw_order[position+1],
      'winner',case when position=cardinality(draw_order) then draw_order[position] end
    ) order by position) into next_round from generate_series(1,cardinality(draw_order),2) as position;
    state.rounds := state.rounds || jsonb_build_array(next_round);

  elsif operation='record_returning_team' then
    if latest is null or not round_complete or cardinality(expected_teams) not in (3,5) or returning_team is not null then
      raise exception 'This round is not waiting for a second-chance draw.';
    end if;
    returning_team := (payload->>'team')::integer;
    if not coalesce(returning_team=any(defeated),false) then
      raise exception 'Choose one of the teams that lost in this round.';
    end if;
    select (position-1)::integer into strict match_index
    from jsonb_array_elements(latest) with ordinality as entries(fixture,position)
    where returning_team in ((fixture->>'first')::integer,(fixture->>'second')::integer);
    state.rounds := jsonb_set(state.rounds,array[(jsonb_array_length(state.rounds)-1)::text,match_index::text,'returning_team'],to_jsonb(returning_team));

  elsif operation='record_winner' then
    match_index := (payload->>'match')::integer;
    winner := (payload->>'winner')::integer;
    if latest is null or match_index is null or match_index < 0 or match_index >= jsonb_array_length(latest)
      or latest->match_index->>'second' is null then
      raise exception 'Select a match from the latest round.';
    end if;
    if winner is null or winner not in ((latest->match_index->>'first')::integer,(latest->match_index->>'second')::integer) then
      raise exception 'The winner must be one of the two teams in that match.';
    end if;
    if latest->match_index->>'returning_team' is not null and winner is distinct from (latest->match_index->>'winner')::integer then
      state.rounds := state.rounds #- array[(jsonb_array_length(state.rounds)-1)::text,match_index::text,'returning_team'];
    end if;
    state.rounds := jsonb_set(state.rounds,array[(jsonb_array_length(state.rounds)-1)::text,match_index::text,'winner'],to_jsonb(winner));
  else
    raise exception 'Unknown fixture draw action.';
  end if;

  insert into event_ops.fixture_ballots(event_id,game,revision,rounds)
  values(event_key,game_key,state.revision+1,state.rounds)
  on conflict(event_id,game) do update set revision=excluded.revision,rounds=excluded.rounds;
  insert into event_ops.audit(event_id,actor,action,detail)
  values(event_key,auth.uid(),operation,jsonb_build_object('game',game_key,'round',jsonb_array_length(state.rounds)) ||
    case when operation='record_returning_team' then jsonb_build_object('team',returning_team) else '{}'::jsonb end);
  update public.event_ops_updates set version=version+1 where event_id=event_key;
  return jsonb_build_object('revision',state.revision+1,'rounds',state.rounds);
end;
$$;
