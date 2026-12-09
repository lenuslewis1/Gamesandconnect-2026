create function event_ops.award_limbo_survivors(event_key text, payload jsonb) returns void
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

create function public.event_ops_award_limbo_survivors(event_key text, payload jsonb) returns void
language sql security invoker set search_path = ''
as $$ select event_ops.award_limbo_survivors(event_key,payload); $$;

revoke all on function event_ops.award_limbo_survivors(text,jsonb), public.event_ops_award_limbo_survivors(text,jsonb)
from public, anon, authenticated;
grant execute on function event_ops.award_limbo_survivors(text,jsonb), public.event_ops_award_limbo_survivors(text,jsonb)
to authenticated;

drop function public.event_ops_award_jenga_survivors(text,jsonb);
drop function event_ops.award_jenga_survivors(text,jsonb);

update event_ops.games
set objectives = 'Complete as many successful moves as possible.'
where event_id='roots-2026' and id='jenga'
  and objectives='Award each team one point per participant still standing when fewer than ten participants remain across all teams.';

update event_ops.games
set rules = 'Remove and replace one block per 15-second turn. Rank successful moves. Agree tie and reset rules before play. Keep spectators outside the fall area.'
where event_id='roots-2026' and id='jenga'
  and rules='Take turns removing and stacking blocks. If your team causes the tower to collapse, your team is eliminated. When fewer than ten participants remain across all teams, record how many each team has left.';

update event_ops.games
set objectives = 'Award each team one point per participant still standing when fewer than ten participants remain across all teams.'
where event_id='roots-2026' and id='limbo';

update event_ops.activities
set instructions = 'Form one long line. Participants take turns dancing under the bar. Lower it between turns while it is safe to do so. When fewer than ten participants remain across all teams, record how many each team has left.'
where event_id='roots-2026' and game='limbo';

update public.event_ops_updates set version=version+1 where event_id='roots-2026';
