create function event_ops.change_jenga_groups(event_key text, operation text, payload jsonb) returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  state event_ops.fixture_ballots%rowtype;
  competition jsonb;
  draw_order integer[];
  all_teams integer[];
  group_index integer;
  selected integer;
  entry record;
  awarded_points integer;
  saved_at timestamptz;
  result_label text;
begin
  if auth.uid() is null or coalesce(event_ops.role_for(event_key),'') not in ('super_admin','event_lead','judge') then
    raise exception 'Only an event lead or judge can update Jenga groups.' using errcode='42501';
  end if;
  perform 1 from event_ops.events where id=event_key for update;
  select * into state from event_ops.fixture_ballots where event_id=event_key and game='jenga';
  state.revision := coalesce(state.revision,0);
  if state.revision is distinct from (payload->>'revision')::integer then raise exception 'The Jenga draw changed. Refresh and try again.'; end if;
  competition := state.rounds->0;
  if operation='draw' then
    if coalesce(jsonb_array_length(state.rounds),0)>0 then raise exception 'Reset saved Jenga records before drawing new groups.'; end if;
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
      or not (competition->'groups'->group_index @> jsonb_build_array(selected)) then raise exception 'Select a team from this tower group.'; end if;
    if competition->'champion' <> 'null'::jsonb then raise exception 'The final winner is already recorded.'; end if;
    competition := jsonb_set(competition,array['winners',group_index::text],to_jsonb(selected));
  elsif operation='final_winner' then
    if competition->'champion' <> 'null'::jsonb then raise exception 'The final winner is already recorded. Reset Jenga records to start again.'; end if;
    selected := (payload->>'team')::integer;
    if competition->'winners'->>0 is null or competition->'winners'->>1 is null
      or selected is null or not (competition->'winners' @> jsonb_build_array(selected)) then
      raise exception 'Record both group winners and select one of the finalists.';
    end if;
    competition := jsonb_set(competition,'{champion}',to_jsonb(selected));
    for entry in select number from event_ops.teams where event_id=event_key order by number loop
      awarded_points := case when entry.number=selected then 10
        when competition->'winners' @> jsonb_build_array(entry.number) then 5 else 2 end;
      result_label := case awarded_points when 10 then 'Jenga winner' when 5 then 'Jenga runner-up' else 'Jenga participation' end;
      select updated_at into saved_at from event_ops.scores
        where event_id=event_key and game='jenga' and team=entry.number;
      perform event_ops.record_score_points(event_key,jsonb_build_object(
        'game','jenga','team',entry.number,'points',awarded_points,'updated_at',saved_at,
        'raw',result_label,'note','Jenga final placement and participation points.'
      ));
      update event_ops.scores set raw=result_label where event_id=event_key and game='jenga' and team=entry.number;
    end loop;
    update event_ops.activities set status='completed',ended_at=clock_timestamp(),deadline=null,paused_seconds=null
      where event_id=event_key and game='jenga' and status not in ('completed','skipped');
    update public.event_ops_display d set snapshot=jsonb_set(d.snapshot,'{activity}',(
      select jsonb_build_object('id',a.id,'title',a.title,'status',a.status,'deadline',a.deadline,'paused_seconds',a.paused_seconds)
      from event_ops.activities a where a.event_id=event_key and a.id::text=d.snapshot#>>'{activity,id}'
    )) where d.event_id=event_key and d.snapshot->>'mode'='activity'
      and exists(select 1 from event_ops.activities a where a.event_id=event_key and a.game='jenga' and a.id::text=d.snapshot#>>'{activity,id}');
  else raise exception 'Unknown Jenga group action.'; end if;
  insert into event_ops.fixture_ballots values(event_key,'jenga',state.revision+1,jsonb_build_array(competition))
    on conflict(event_id,game) do update set revision=excluded.revision,rounds=excluded.rounds;
  insert into event_ops.audit(event_id,actor,action,detail)
    values(event_key,auth.uid(),'jenga_groups',jsonb_build_object('operation',operation,'team',selected));
  update public.event_ops_updates set version=version+1 where event_id=event_key;
  return event_ops.fixture_ballot(event_key,'jenga');
end;
$$;

create function public.event_ops_change_jenga_groups(event_key text, operation text, payload jsonb) returns jsonb
language sql security invoker set search_path=''
as $$ select event_ops.change_jenga_groups(event_key,operation,payload); $$;
revoke all on function event_ops.change_jenga_groups(text,text,jsonb), public.event_ops_change_jenga_groups(text,text,jsonb) from public,anon,authenticated;
grant execute on function event_ops.change_jenga_groups(text,text,jsonb), public.event_ops_change_jenga_groups(text,text,jsonb) to authenticated;

update event_ops.games set
  description='Two groups of five teams compete on two Jenga towers. Each group winner advances to the final.',
  objectives='Win the final for 10 points. The runner-up earns 5 points and each other participating team earns 2 points.'
where event_id='roots-2026' and id='jenga';
update event_ops.activities set
  instructions='Draw five teams for each of two towers. Record each tower group winner, then run the final between those two teams. Save the final winner to award 10, 5 and 2 points.'
where event_id='roots-2026' and game='jenga';
update public.event_ops_updates set version=version+1 where event_id='roots-2026';
