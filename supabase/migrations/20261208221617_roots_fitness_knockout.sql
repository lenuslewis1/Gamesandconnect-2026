-- Each exercise runs a separate single-elimination bracket.
create table event_ops.fitness_ballots (
  event_id text not null references event_ops.events on delete cascade check (event_id = 'roots-2026'),
  station text not null check (station in ('push-ups','squats','plank')),
  revision integer not null check (revision > 0),
  rounds jsonb not null check (jsonb_typeof(rounds) = 'array'),
  nominees jsonb not null check (jsonb_typeof(nominees) = 'object'),
  primary key (event_id, station)
);
alter table event_ops.fitness_ballots enable row level security;
revoke all on event_ops.fitness_ballots from public, anon, authenticated;

create function event_ops.fitness_ballot(event_key text, station_key text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  result jsonb;
  access_role text := event_ops.role_for(event_key);
begin
  if auth.uid() is null or coalesce(access_role,'') not in
    ('super_admin','event_lead','facilitator','judge','technical') then
    raise exception 'You cannot view this event’s fixture draw.' using errcode = '42501';
  end if;
  if event_key <> 'roots-2026' or not coalesce(station_key in ('push-ups','squats','plank'),false) then
    raise exception 'Select a Roots Fitness exercise.';
  end if;
  select jsonb_build_object('revision',b.revision,'rounds',b.rounds) ||
    case when access_role in ('super_admin','event_lead','facilitator')
      then jsonb_build_object('nominees',b.nominees) else '{}'::jsonb end
    into result from event_ops.fitness_ballots b
    where b.event_id=event_key and b.station=station_key;
  return coalesce(result,'{"revision":0,"rounds":[]}'::jsonb);
end;
$$;

create function event_ops.change_fitness_ballot(event_key text, station_key text, operation text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  state event_ops.fitness_ballots%rowtype;
  latest jsonb;
  next_round jsonb;
  expected_teams integer[];
  draw_order integer[];
  sorted_draw integer[];
  match_index integer;
  winner integer;
  access_role text := event_ops.role_for(event_key);
  nominee_team integer;
  nominee_person uuid;
begin
  if auth.uid() is null or coalesce(access_role,'') not in ('super_admin','event_lead','judge') then
    raise exception 'Only an event lead or judge can save a fixture draw.' using errcode = '42501';
  end if;
  perform 1 from event_ops.events where id=event_key for update;
  if event_key <> 'roots-2026' or not coalesce(station_key in ('push-ups','squats','plank'),false) then
    raise exception 'Select a Roots Fitness exercise.';
  end if;

  select b.* into state from event_ops.fitness_ballots b
    where b.event_id=event_key and b.station=station_key;
  state.revision := coalesce(state.revision,0);
  state.rounds := coalesce(state.rounds,'[]');
  state.nominees := coalesce(state.nominees,'{}');
  if state.revision is distinct from (payload->>'revision')::integer then
    raise exception 'Another operator updated the draw. Review the latest fixtures before trying again.';
  end if;
  latest := state.rounds->-1;

  if operation='set_nominee' then
    if access_role not in ('super_admin','event_lead') then
      raise exception 'Only an event lead can save Fitness nominees.' using errcode = '42501';
    end if;
    nominee_team := (payload->>'team')::integer;
    nominee_person := (payload->>'person')::uuid;
    if not exists (
      select 1 from event_ops.roster r where r.event_id = event_key
        and r.team = nominee_team and r.id = nominee_person and r.attendance is distinct from 'No'
    ) then
      raise exception 'Select a participant from this team.';
    end if;
    if state.nominees ? nominee_team::text and exists (
      select 1 from jsonb_array_elements(state.rounds) as round
      cross join lateral jsonb_array_elements(round) as match
      where match->>'winner' is not null and match->>'second' is not null
        and nominee_team in ((match->>'first')::integer,(match->>'second')::integer)
    ) then
      raise exception 'This nominee has already competed in this exercise.';
    end if;
    if exists (
      select 1 from event_ops.fitness_ballots b where b.event_id = event_key
        and b.station <> station_key and b.nominees->>nominee_team::text = nominee_person::text
    ) then
      raise exception 'Choose a different volunteer for each exercise.';
    end if;
    state.nominees := jsonb_set(state.nominees,array[nominee_team::text],to_jsonb(nominee_person));

  elsif operation='publish_round' then
    if latest is null then
      select array_agg(number order by number) into expected_teams from event_ops.teams where event_id=event_key;
    else
      if exists (select 1 from jsonb_array_elements(latest) as fixture where fixture->>'winner' is null) then
        raise exception 'Record every winner before drawing the next round.';
      end if;
      select array_agg((fixture->>'winner')::integer order by (fixture->>'winner')::integer) into expected_teams
      from jsonb_array_elements(latest) as fixture;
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
    state.rounds := jsonb_set(state.rounds,array[(jsonb_array_length(state.rounds)-1)::text,match_index::text,'winner'],to_jsonb(winner));
  else
    raise exception 'Unknown fixture draw action.';
  end if;

  insert into event_ops.fitness_ballots(event_id,station,revision,rounds,nominees)
  values(event_key,station_key,state.revision+1,state.rounds,state.nominees)
  on conflict(event_id,station) do update set revision=excluded.revision,rounds=excluded.rounds,nominees=excluded.nominees;
  insert into event_ops.audit(event_id,actor,action,detail)
  values(event_key,auth.uid(),operation,jsonb_build_object('game','fitness','station',station_key,'round',jsonb_array_length(state.rounds)));
  update public.event_ops_updates set version=version+1 where event_id=event_key;
  return event_ops.fitness_ballot(event_key,station_key);
end;
$$;

create function public.event_ops_fitness_ballot(event_key text, station_key text) returns jsonb
language sql stable security invoker set search_path=''
as $$ select event_ops.fitness_ballot(event_key,station_key); $$;

create function public.event_ops_change_fitness_ballot(event_key text, station_key text, operation text, payload jsonb) returns jsonb
language sql security invoker set search_path=''
as $$ select event_ops.change_fitness_ballot(event_key,station_key,operation,payload); $$;

revoke all on function event_ops.fitness_ballot(text,text), event_ops.change_fitness_ballot(text,text,text,jsonb),
  public.event_ops_fitness_ballot(text,text), public.event_ops_change_fitness_ballot(text,text,text,jsonb) from public, anon, authenticated;
grant execute on function event_ops.fitness_ballot(text,text), event_ops.change_fitness_ballot(text,text,text,jsonb),
  public.event_ops_fitness_ballot(text,text), public.event_ops_change_fitness_ballot(text,text,text,jsonb) to authenticated;

update event_ops.games
set description = 'Run separate head-to-head knockouts for push-ups, squats and plank holds.',
    objectives = 'The winner of each match advances in that exercise until a champion is decided.',
    participation = 'One different volunteer per team for each exercise',
    rules = 'Both nominees start together. For push-ups and squats, keep doing valid repetitions until one nominee stops or cannot maintain form. For plank, the nominee who holds valid form longer wins. Keep each team’s nominee for that exercise through the bracket.'
where event_id = 'roots-2026' and id = 'fitness';

update event_ops.activities
set instructions = 'Warm up, confirm one nominee per team for each exercise, and use the Fitness tab to draw and run the three separate knockouts. Start each pair together and record the winner after each match. Only winners advance.'
where event_id = 'roots-2026' and game = 'fitness';
