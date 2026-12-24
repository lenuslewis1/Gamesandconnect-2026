create function event_ops.restart_team_setup(event_key text, payload jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  setup_id constant uuid := '169b3b6c-2987-4f75-8745-d52d51027938';
begin
  if auth.uid() is null or coalesce(event_ops.role_for(event_key),'') not in ('super_admin','event_lead') then
    raise exception 'Only an event lead can restart Team Setup.' using errcode='42501';
  end if;
  if event_key <> 'roots-2026' then
    raise exception 'This event does not use the Roots Team Setup timer.';
  end if;

  perform 1 from event_ops.events where id=event_key for update;
  update event_ops.activities
  set status='upcoming', started_at=null, ended_at=null, deadline=null, paused_seconds=null
  where event_id=event_key and id=setup_id and game is null and status in ('completed','skipped');
  if not found then
    raise exception 'Team Setup is no longer ready to restart. Refresh and check its status.';
  end if;

  -- The existing start action enforces that no other activity is running.
  perform event_ops.save(event_key,'activity',jsonb_build_object('id',setup_id,'command','start'));
  perform event_ops.save(event_key,'display',jsonb_build_object('id',setup_id,'command','activity'));
end;
$$;

create function public.event_ops_restart_team_setup(event_key text, payload jsonb) returns void
language sql security invoker set search_path = ''
as $$ select event_ops.restart_team_setup(event_key,payload); $$;

revoke all on function event_ops.restart_team_setup(text,jsonb), public.event_ops_restart_team_setup(text,jsonb)
from public, anon, authenticated;
grant execute on function event_ops.restart_team_setup(text,jsonb), public.event_ops_restart_team_setup(text,jsonb)
to authenticated;
