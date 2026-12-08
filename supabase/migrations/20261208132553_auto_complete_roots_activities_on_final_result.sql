create or replace function event_ops.award_roots_game_points(event_key text, game_key text) returns void
language plpgsql set search_path = ''
as $$
declare
  awards jsonb;
  team_count integer;
  championship_cap integer;
  awarded integer;
  result_count integer;
  finished_activity uuid;
  game_completed boolean;
begin
  if event_key <> 'roots-2026' or game_key not in ('chants','jenga','limbo','charades','kahoot','fitness','tug','reaction') then
    return;
  end if;

  -- The event operations RPC already holds this lock. Use it here too so the cap
  -- and all ranks are computed against one set of results.
  select points_cap into championship_cap from event_ops.events where id=event_key for update;
  select count(*) into team_count from event_ops.teams where event_id=event_key;
  select exists (select 1 from event_ops.activities a
    where a.event_id=event_key and a.game=game_key and a.status='completed') into game_completed;

  if not game_completed then
    select a.id into finished_activity from event_ops.activities a
    where a.event_id=event_key and a.game=game_key and a.status in ('upcoming','preparing','ready','in_progress','paused')
    order by (a.status in ('in_progress','paused')) desc, a.position, a.id limit 1;
    if finished_activity is null then return; end if;
  end if;

  with parsed as (
    select s.team,s.status,
      regexp_match(trim(s.raw), '^([0-9]{1,9}(?:\.[0-9]{1,3})?)(?:[[:space:]]+[[:alpha:]][[:alpha:][:space:]-]*)?(?:[[:space:]]*/[[:space:]]*([1-9][0-9]{0,5}))?$') as result,
      case when game_key='fitness' then regexp_match(trim(s.raw), '^([1-9][0-9]?)[[:space:]]*\+[[:space:]]*([1-9][0-9]?)[[:space:]]*\+[[:space:]]*([1-9][0-9]?)(?:[[:space:]]*/[[:space:]]*([1-9][0-9]{0,5}))?$') end as fitness
    from event_ops.scores s where s.event_id=event_key and s.game=game_key and s.status in ('submitted','approved')
  ), metrics as (
    select team,status,
      case when fitness is null then result[1]::numeric
        when greatest(fitness[1]::int,fitness[2]::int,fitness[3]::int) <= team_count
          then fitness[1]::int + fitness[2]::int + fitness[3]::int end as metric,
      coalesce(fitness[4],result[2])::int as tie_break
    from parsed
  ), valid as (
    select * from metrics where metric is not null and case game_key
      when 'chants' then metric between 0 and 10 and metric=trunc(metric)
      when 'tug' then metric between 1 and team_count and metric=trunc(metric) and tie_break is null
      when 'fitness' then metric between 3 and team_count*3 and metric=trunc(metric)
      else true end
  ), ranked as (
    select *, row_number() over (order by case when game_key in ('fitness','tug') then metric else -metric end, tie_break) as place,
      count(*) over (partition by metric) as ties,
      count(*) over (partition by metric,tie_break) as same_tie_break
    from valid
  )
  select jsonb_agg(jsonb_build_object('team',team,'points',case when game_key='chants' then metric::int else greatest(0,11-place)::int end))
    filter (where status='submitted'),count(*) into awards,result_count from ranked
  having game_key='chants' or (count(*)=team_count and not bool_or(ties>1 and (tie_break is null or same_tie_break>1)));

  if awards is null or (not game_completed and result_count <> team_count) or exists (
    select 1 from jsonb_to_recordset(awards) as award(team int,points int)
    where award.points + (select coalesce(sum(s.points),0) from event_ops.scores s
      where s.event_id=event_key and s.team=award.team and s.game<>game_key and s.status='approved') > championship_cap
  ) then return; end if;

  update event_ops.scores s set status='approved',points=award.points,reviewed_by=null,
    note='Championship points awarded automatically.',updated_at=clock_timestamp()
  from jsonb_to_recordset(awards) as award(team int,points int)
  where s.event_id=event_key and s.game=game_key and s.team=award.team and s.status='submitted';
  get diagnostics awarded = row_count;
  if awarded = 0 then return; end if;

  insert into event_ops.audit(event_id,actor,action,detail)
  values(event_key,auth.uid(),'auto_award_points',jsonb_build_object('game',game_key,'awards',awards));

  if finished_activity is not null then
    update event_ops.activities set status='completed',ended_at=clock_timestamp(),deadline=null,paused_seconds=null
    where event_id=event_key and id=finished_activity;

    insert into event_ops.audit(event_id,actor,action,detail)
    values(event_key,auth.uid(),'activity',jsonb_build_object('activity',finished_activity,'command','complete','automatic',true));

    update public.event_ops_display d set snapshot=jsonb_set(d.snapshot,'{activity}',(
      select jsonb_build_object('id',a.id,'title',a.title,'status',a.status,'deadline',a.deadline,'paused_seconds',a.paused_seconds)
      from event_ops.activities a where a.event_id=event_key and a.id=finished_activity
    )) where d.event_id=event_key and d.snapshot->>'mode'='activity' and d.snapshot#>>'{activity,id}'=finished_activity::text;
  end if;

  -- Refresh an already projected live leaderboard without interrupting other display modes.
  update public.event_ops_display d set snapshot=jsonb_set(d.snapshot,'{leaderboard}',(
    select coalesce(jsonb_agg(to_jsonb(r) order by r.points desc,r.name),'[]') from (
      select t.name,t.colour,coalesce(sum(s.points),0) as points
      from event_ops.teams t left join event_ops.scores s on s.event_id=t.event_id and s.team=t.number and s.status='approved'
      where t.event_id=event_key group by t.number,t.name,t.colour
    ) r
  )) where d.event_id=event_key and d.snapshot->>'mode'='leaderboard' and d.snapshot->>'final' is distinct from 'true';
end;
$$;
