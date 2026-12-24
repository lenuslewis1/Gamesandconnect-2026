create function event_ops.change_fitness_heats(event_key text, station_key text, operation text, payload jsonb) returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  state event_ops.fitness_ballots%rowtype;
  competition jsonb;
  draw_order integer[];
  all_teams integer[];
  group_index integer;
  selected integer;
begin
  if auth.uid() is null or coalesce(event_ops.role_for(event_key),'') not in ('super_admin','event_lead','judge') then
    raise exception 'Only an event lead or judge can update Fitness groups.' using errcode='42501';
  end if;
  perform 1 from event_ops.events where id=event_key for update;
  if event_key <> 'roots-2026' or station_key is null or station_key not in ('push-ups','squats','plank') then
    raise exception 'Select a Roots fitness exercise.';
  end if;
  select * into state from event_ops.fitness_ballots where event_id=event_key and station=station_key;
  state.revision := coalesce(state.revision,0);
  if state.revision is distinct from (payload->>'revision')::integer then raise exception 'The Fitness draw changed. Refresh and try again.'; end if;
  competition := state.rounds->0;
  if operation='draw' then
    if coalesce(jsonb_array_length(state.rounds),0)>0 then raise exception 'Reset saved Fitness records before drawing new groups.'; end if;
    select array_agg(number order by number) into all_teams from event_ops.teams where event_id=event_key;
    if cardinality(all_teams) is distinct from 10 then raise exception 'Two groups of five require exactly ten teams.'; end if;
    if jsonb_typeof(payload->'teams') is distinct from 'array' then raise exception 'Draw all ten teams once.'; end if;
    select array_agg(value::integer order by position) into draw_order from jsonb_array_elements_text(payload->'teams') with ordinality as t(value,position);
    if (select array_agg(n order by n) from unnest(draw_order) n) is distinct from all_teams then raise exception 'Draw all ten teams once.'; end if;
    competition := jsonb_build_object('groups',jsonb_build_array(to_jsonb(draw_order[1:5]),to_jsonb(draw_order[6:10])),
      'winners',jsonb_build_array(null,null),'champion',null);
  elsif operation='group_winner' then
    group_index := (payload->>'group')::integer;
    selected := (payload->>'team')::integer;
    if group_index is null or selected is null or group_index not between 0 and 1 or competition->'groups' is null
      or not (competition->'groups'->group_index @> jsonb_build_array(selected)) then raise exception 'Select a team from this heat.'; end if;
    if competition->'champion' <> 'null'::jsonb then raise exception 'The final winner is already recorded.'; end if;
    competition := jsonb_set(competition,array['winners',group_index::text],to_jsonb(selected));
  elsif operation='final_winner' then
    if competition->'champion' <> 'null'::jsonb then raise exception 'The final winner is already recorded. Reset Fitness records to start again.'; end if;
    selected := (payload->>'team')::integer;
    if competition->'winners'->>0 is null or competition->'winners'->>1 is null
      or selected is null or not (competition->'winners' @> jsonb_build_array(selected)) then
      raise exception 'Record both group winners and select one of the finalists.';
    end if;
    competition := jsonb_set(competition,'{champion}',to_jsonb(selected));
  else raise exception 'Unknown Fitness group action.'; end if;
  insert into event_ops.fitness_ballots(event_id,station,revision,rounds,nominees)
    values(event_key,station_key,state.revision+1,jsonb_build_array(competition),coalesce(state.nominees,'{}'))
    on conflict(event_id,station) do update set revision=excluded.revision,rounds=excluded.rounds;
  insert into event_ops.audit(event_id,actor,action,detail)
    values(event_key,auth.uid(),'fitness_heats',jsonb_build_object('operation',operation,'station',station_key,'team',selected));
  update public.event_ops_updates set version=version+1 where event_id=event_key;
  return event_ops.fitness_ballot(event_key,station_key);
end;
$$;

create function public.event_ops_change_fitness_heats(event_key text, station_key text, operation text, payload jsonb) returns jsonb
language sql security invoker set search_path=''
as $$ select event_ops.change_fitness_heats(event_key,station_key,operation,payload); $$;
revoke all on function event_ops.change_fitness_heats(text,text,text,jsonb), public.event_ops_change_fitness_heats(text,text,text,jsonb) from public,anon,authenticated;
grant execute on function event_ops.change_fitness_heats(text,text,text,jsonb), public.event_ops_change_fitness_heats(text,text,text,jsonb) to authenticated;


update event_ops.games set
  description='Two heats of five teams per exercise, followed by a final between the two heat winners.',
  rules='Nominate one different volunteer per team for push-ups, squats and plank. Five nominees start together in each heat. Continue until one participant remains. The winner of each heat advances to a final between the two heat winners.'
where event_id='roots-2026' and id='fitness';
update event_ops.activities set instructions='Run two heats of five nominees for each exercise. Start each heat together and record the last participant remaining. Run a final between the two heat winners and crown the exercise champion.'
where event_id='roots-2026' and game='fitness';
update public.event_ops_updates set version=version+1 where event_id='roots-2026';
