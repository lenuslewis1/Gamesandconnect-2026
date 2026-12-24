create function event_ops.reset_scores(event_key text, payload jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  reset_scope text := payload->>'scope';
  game_key text := payload->>'game';
  team_number integer := (payload->>'team')::integer;
  expected jsonb;
  current_scores jsonb;
  removed integer;
  pending integer := 0;
begin
  if auth.uid() is null or coalesce(event_ops.role_for(event_key),'') not in ('super_admin','event_lead') then
    raise exception 'Only an event lead can reset scores.' using errcode='42501';
  end if;
  if reset_scope is null or reset_scope not in ('score','game','event')
    or (reset_scope <> 'event' and nullif(game_key,'') is null)
    or (reset_scope = 'score' and team_number is null)
    or jsonb_typeof(payload->'expected') is distinct from 'array' then
    raise exception 'Choose which scores to reset.';
  end if;

  perform 1 from event_ops.events where id=event_key for update;
  select jsonb_agg(jsonb_build_array(s.game,s.team,s.updated_at) order by s.game,s.team) into current_scores
  from event_ops.scores s
  where s.event_id=event_key and (reset_scope='event' or s.game=game_key)
    and (reset_scope<>'score' or s.team=team_number);

  select jsonb_agg(jsonb_build_array(e.game,e.team,e.updated_at) order by e.game,e.team) into expected
  from jsonb_to_recordset(payload->'expected') as e(game text,team integer,updated_at timestamptz);
  if current_scores is distinct from expected then
    raise exception 'Scores changed before the reset. Refresh and review the latest scores.';
  end if;
  if current_scores is null then return; end if;

  delete from event_ops.scores s
  where s.event_id=event_key and (reset_scope='event' or s.game=game_key)
    and (reset_scope<>'score' or s.team=team_number);
  get diagnostics removed = row_count;

  -- A replacement result can change the entire game's ranking. Preserve manually
  -- approved points and put dependent automatic awards back into review.
  if reset_scope='score' and event_key='roots-2026'
    and game_key in ('jenga','limbo','charades','kahoot','fitness','tug','reaction') then
    update event_ops.scores s set points=null,status='submitted',note='',updated_at=clock_timestamp()
    where s.event_id=event_key and s.game=game_key and s.status='approved'
      and s.reviewed_by is null and s.note='Championship points awarded automatically.';
    get diagnostics pending = row_count;
  end if;

  insert into event_ops.audit(event_id,actor,action,detail)
  values(event_key,auth.uid(),'reset_scores',jsonb_strip_nulls(jsonb_build_object(
    'scope',reset_scope,'game',game_key,'team',team_number,'removed',removed,'awaiting_recalculation',pending
  )));

  if exists (select 1 from public.event_ops_display d where d.event_id=event_key and d.snapshot->>'mode'='leaderboard') then
    -- Republish the standings as provisional after a scoring correction.
    perform event_ops.save(event_key,'display',jsonb_build_object('command','leaderboard'));
  else
    update public.event_ops_updates set version=version+1 where event_id=event_key;
  end if;
end;
$$;

create function public.event_ops_reset_scores(event_key text, payload jsonb) returns void
language sql security invoker set search_path = ''
as $$ select event_ops.reset_scores(event_key,payload); $$;

revoke all on function event_ops.reset_scores(text,jsonb), public.event_ops_reset_scores(text,jsonb) from public, anon, authenticated;
grant execute on function event_ops.reset_scores(text,jsonb), public.event_ops_reset_scores(text,jsonb) to authenticated;
