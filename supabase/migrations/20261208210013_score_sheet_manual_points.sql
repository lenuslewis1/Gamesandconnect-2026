create function event_ops.record_score_points(event_key text, payload jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  game_key text := payload->>'game';
  team_number integer;
  new_points integer;
  points_cap integer;
  old_score event_ops.scores%rowtype;
  result text;
  reason text;
begin
  if auth.uid() is null or coalesce(event_ops.role_for(event_key),'') not in ('super_admin','event_lead','judge') then
    raise exception 'Only an event lead or judge can enter championship points.' using errcode = '42501';
  end if;

  select e.points_cap into strict points_cap from event_ops.events e where e.id=event_key for update;
  team_number := (payload->>'team')::integer;
  if not exists (select 1 from event_ops.games g where g.event_id=event_key and g.id=game_key)
    or not exists (select 1 from event_ops.teams t where t.event_id=event_key and t.number=team_number) then
    raise exception 'Choose a team and game in this event.';
  end if;
  new_points := nullif(payload->>'points','')::integer;
  if new_points is null or new_points < 0 or new_points > points_cap then
    raise exception 'Enter whole points between zero and the championship cap.';
  end if;

  select s.* into old_score from event_ops.scores s
  where s.event_id=event_key and s.game=game_key and s.team=team_number;
  if old_score.updated_at is distinct from (payload->>'updated_at')::timestamptz then
    raise exception 'This score changed after you opened it. Refresh and review the latest entry.';
  end if;

  if old_score.event_id is not null then
    perform event_ops.save(event_key,'review_score',payload || jsonb_build_object('command','approve'));
  else
    if new_points + (select coalesce(sum(s.points),0) from event_ops.scores s
      where s.event_id=event_key and s.team=team_number and s.status='approved') > points_cap then
      raise exception 'Approved points must be nonnegative and within the championship cap.';
    end if;
    result := coalesce(nullif(trim(payload->>'raw'),''),'Manual points entry');
    reason := coalesce(nullif(trim(payload->>'note'),''),'Championship points entered manually.');
    insert into event_ops.scores(event_id,game,team,raw,points,status,submitted_by,reviewed_by,note,updated_at)
    values(event_key,game_key,team_number,result,new_points,'approved',auth.uid(),auth.uid(),left(reason,500),clock_timestamp());
    insert into event_ops.audit(event_id,actor,action,detail)
    values(event_key,auth.uid(),'record_score_points',jsonb_build_object('game',game_key,'team',team_number,'points',new_points));
    update public.event_ops_updates set version=version+1 where event_id=event_key;
  end if;

  perform event_ops.award_roots_game_points(event_key,game_key);

  update public.event_ops_display d set snapshot=jsonb_set(d.snapshot,'{leaderboard}',(
    select coalesce(jsonb_agg(to_jsonb(r) order by r.points desc,r.name),'[]') from (
      select t.name,t.colour,coalesce(sum(s.points),0) as points
      from event_ops.teams t left join event_ops.scores s on s.event_id=t.event_id and s.team=t.number and s.status='approved'
      where t.event_id=event_key group by t.number,t.name,t.colour
    ) r
  )) where d.event_id=event_key and d.snapshot->>'mode'='leaderboard' and d.snapshot->>'final' is distinct from 'true';
end;
$$;

create function public.event_ops_record_score_points(event_key text, payload jsonb) returns void
language sql security invoker set search_path = ''
as $$ select event_ops.record_score_points(event_key,payload); $$;

revoke all on function event_ops.record_score_points(text,jsonb), public.event_ops_record_score_points(text,jsonb) from public, anon, authenticated;
grant execute on function event_ops.record_score_points(text,jsonb), public.event_ops_record_score_points(text,jsonb) to authenticated;
