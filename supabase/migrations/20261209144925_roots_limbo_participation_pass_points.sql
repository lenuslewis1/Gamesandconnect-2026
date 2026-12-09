create function event_ops.record_limbo_points(event_key text, payload jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  pass_count integer;
  team_number integer;
  raw_result text;
begin
  if auth.uid() is null or coalesce(event_ops.role_for(event_key),'') not in ('super_admin','event_lead','judge') then
    raise exception 'Only an event lead or judge can record Limbo points.' using errcode='42501';
  end if;
  if event_key <> 'roots-2026' then raise exception 'This scoring rule is for Roots Limbo.'; end if;
  if coalesce(payload->>'passes','') !~ '^[0-9]{1,6}$' then raise exception 'Enter a whole number of successful passes.'; end if;
  pass_count := (payload->>'passes')::integer;
  team_number := (payload->>'team')::integer;
  raw_result := pass_count || ' passes + 3 participation';

  perform event_ops.record_score_points(event_key,jsonb_build_object(
    'game','limbo','team',team_number,'points',3+pass_count,
    'raw',raw_result,'updated_at',payload->>'updated_at',
    'note','Limbo: 3 participation points plus 1 point per successful pass.'
  ));
  update event_ops.scores set raw=raw_result where event_id=event_key and game='limbo' and team=team_number;
end;
$$;

create function public.event_ops_record_limbo_points(event_key text, payload jsonb) returns void
language sql security invoker set search_path=''
as $$ select event_ops.record_limbo_points(event_key,payload); $$;

revoke all on function event_ops.record_limbo_points(text,jsonb), public.event_ops_record_limbo_points(text,jsonb) from public,anon,authenticated;
grant execute on function event_ops.record_limbo_points(text,jsonb), public.event_ops_record_limbo_points(text,jsonb) to authenticated;

drop function public.event_ops_award_limbo_survivors(text,jsonb);
drop function event_ops.award_limbo_survivors(text,jsonb);

update event_ops.games set objectives='Earn 3 participation points per team plus 1 point per successful pass.',
  representatives=3,participation='Three participants per team'
where event_id='roots-2026' and id='limbo';
update event_ops.activities set instructions='Choose three participants per team and form one shared line. Lower the bar between turns. Record the team’s total successful passes and award 3 participation points plus 1 point per successful pass.'
where event_id='roots-2026' and game='limbo';
update public.event_ops_updates set version=version+1 where event_id='roots-2026';
