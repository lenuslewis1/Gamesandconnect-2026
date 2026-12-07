create function event_ops.award_roots_game_points(event_key text, game_key text) returns void
language plpgsql set search_path = ''
as $$
declare
  awards jsonb;
  team_count integer;
  championship_cap integer;
  awarded integer;
begin
  if event_key <> 'roots-2026' or game_key not in ('chants','jenga','limbo','charades','kahoot','fitness','tug','reaction')
    or not exists (select 1 from event_ops.activities a where a.event_id=event_key and a.game=game_key and a.status='completed') then
    return;
  end if;

  -- The event operations RPC already holds this lock. Use it here too so the cap
  -- and all ranks are computed against one set of results.
  select points_cap into championship_cap from event_ops.events where id=event_key for update;
  select count(*) into team_count from event_ops.teams where event_id=event_key;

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
    filter (where status='submitted') into awards from ranked
  having game_key='chants' or (count(*)=team_count and not bool_or(ties>1 and (tie_break is null or same_tie_break>1)));

  if awards is null or exists (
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

create function event_ops.on_roots_game_result() returns trigger
language plpgsql set search_path = ''
as $$
begin
  perform event_ops.award_roots_game_points(new.event_id,new.game);
  return new;
end;
$$;

revoke all on function event_ops.award_roots_game_points(text,text), event_ops.on_roots_game_result() from public, anon, authenticated;

create trigger award_roots_points_on_completion
after update of status on event_ops.activities for each row
when (new.event_id='roots-2026' and new.game is not null and new.status='completed' and old.status is distinct from new.status)
execute function event_ops.on_roots_game_result();

create trigger award_roots_points_on_late_result
after insert or update of raw on event_ops.scores for each row
when (new.event_id='roots-2026' and new.status='submitted')
execute function event_ops.on_roots_game_result();
