create function event_ops.reset_game(event_key text, payload jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  game_key text := payload->>'game';
begin
  if auth.uid() is null or coalesce(event_ops.role_for(event_key),'') not in ('super_admin','event_lead') then
    raise exception 'Only an event lead can reset a game.' using errcode='42501';
  end if;

  perform 1 from event_ops.events where id = event_key for update;
  if not exists (select 1 from event_ops.games g where g.event_id = event_key and g.id = game_key) then
    raise exception 'Select a game for this event.';
  end if;

  perform event_ops.reset_scores(event_key,jsonb_build_object(
    'scope','game','game',game_key,'expected',payload->'expected'
  ));

  -- Keep revision numbers increasing so an operator viewing the previous draw
  -- cannot save a stale matchup or winner after the reset.
  update event_ops.fixture_ballots b set rounds = '[]', revision = b.revision + 1
  where b.event_id = event_key and b.game = game_key and b.rounds <> '[]';

  if game_key = 'fitness' then
    update event_ops.fitness_ballots b set rounds = '[]', revision = b.revision + 1
    where b.event_id = event_key and b.rounds <> '[]';
  end if;

  update event_ops.activities a set status = 'upcoming',
    started_at = null, ended_at = null, deadline = null, paused_seconds = null
  where a.event_id = event_key and a.game = game_key;

  if exists (
    select 1 from public.event_ops_display d where d.event_id = event_key and (
      (d.snapshot->>'mode' = 'charades' and game_key = 'charades')
      or (d.snapshot->>'mode' = 'activity' and exists (
        select 1 from event_ops.activities a where a.event_id = event_key and a.game = game_key
          and a.id::text = d.snapshot#>>'{activity,id}'
      ))
    )
  ) then
    perform event_ops.save(event_key,'display',jsonb_build_object('command','clear'));
  end if;

  insert into event_ops.audit(event_id,actor,action,detail)
  values(event_key,auth.uid(),'reset_game',jsonb_build_object('game',game_key));
  update public.event_ops_updates set version = version + 1 where event_id = event_key;
end;
$$;

create function public.event_ops_reset_game(event_key text, payload jsonb) returns void
language sql security invoker set search_path = ''
as $$ select event_ops.reset_game(event_key,payload); $$;

revoke all on function event_ops.reset_game(text,jsonb), public.event_ops_reset_game(text,jsonb)
from public, anon, authenticated;
grant execute on function event_ops.reset_game(text,jsonb), public.event_ops_reset_game(text,jsonb)
to authenticated;
