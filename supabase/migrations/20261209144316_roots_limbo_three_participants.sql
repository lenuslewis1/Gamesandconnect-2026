create or replace function event_ops.award_limbo_survivors(event_key text, payload jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  team_count integer;
  survivors jsonb := payload->'survivors';
  entry record;
begin
  if auth.uid() is null or coalesce(event_ops.role_for(event_key),'') not in ('super_admin','event_lead','judge') then
    raise exception 'Only an event lead or judge can award Limbo points.' using errcode = '42501';
  end if;
  if event_key <> 'roots-2026' then
    raise exception 'Survivor scoring is available for Roots Connect Limbo.';
  end if;

  perform 1 from event_ops.events where id=event_key for update;
  select count(*) into team_count from event_ops.teams where event_id=event_key;
  if jsonb_typeof(survivors) is distinct from 'array' or team_count = 0
    or jsonb_array_length(survivors) <> team_count then
    raise exception 'Enter a survivor count for every team, including zero.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(survivors) as row
    where jsonb_typeof(row->'team') is distinct from 'number' or coalesce(row->>'team','') !~ '^[1-9][0-9]{0,2}$'
      or jsonb_typeof(row->'remaining') is distinct from 'number' or coalesce(row->>'remaining','') !~ '^[0-9]{1,3}$'
  ) then
    raise exception 'Enter whole survivor counts for this event’s teams.';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(survivors) as s(team integer,remaining integer)
    left join event_ops.teams t on t.event_id=event_key and t.number=s.team
    where t.number is null
  ) or (select count(distinct s.team) from jsonb_to_recordset(survivors) as s(team integer)) <> team_count then
    raise exception 'Enter one valid survivor count per team.';
  end if;
  if exists (select 1 from jsonb_to_recordset(survivors) as s(remaining integer) where s.remaining > 3) then
    raise exception 'Each team has three Limbo participants. Enter a survivor count from 0 to 3.';
  end if;
  if (select sum(s.remaining) from jsonb_to_recordset(survivors) as s(remaining integer)) >= 10 then
    raise exception 'Limbo points can be awarded once fewer than 10 participants remain.';
  end if;
  if exists (select 1 from event_ops.scores s where s.event_id=event_key and s.game='limbo') then
    raise exception 'Limbo already has saved results. Review them before starting a fresh round.';
  end if;

  for entry in select * from jsonb_to_recordset(survivors) as s(team integer,remaining integer) order by s.team loop
    perform event_ops.record_score_points(event_key,jsonb_build_object(
      'game','limbo','team',entry.team,'points',entry.remaining,
      'raw',entry.remaining || ' remaining','note','Limbo survivor count.'
    ));
  end loop;
end;
$$;

update event_ops.games set representatives=3,
  participation='Three participants per team',
  rules='Choose three participants per team. All selected participants join one long line. Take turns dancing under the bar without touching it or falling. Lower the bar between turns while it is safe to do so.'
where event_id='roots-2026' and id='limbo';

update event_ops.activities set instructions='Choose three participants per team and form one shared line. Lower the bar between turns. When fewer than ten participants remain across all teams, record each team’s survivors, from zero to three.'
where event_id='roots-2026' and game='limbo';

update public.event_ops_updates set version=version+1 where event_id='roots-2026';
