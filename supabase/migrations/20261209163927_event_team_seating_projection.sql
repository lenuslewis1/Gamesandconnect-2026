create function event_ops.publish_seating(event_key text, payload jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  event_row event_ops.events%rowtype;
  selected event_ops.teams%rowtype;
  table_number integer := (payload->>'team')::integer;
begin
  if auth.uid() is null or coalesce(event_ops.role_for(event_key),'') not in ('super_admin','event_lead','technical') then
    raise exception 'Only an event lead or technical coordinator can publish a team.' using errcode = '42501';
  end if;
  select * into strict event_row from event_ops.events where id=event_key for update;
  select * into selected from event_ops.teams t where t.event_id=event_key and t.number=table_number;
  if not found then
    raise exception 'Select a team for this event.';
  end if;

  -- The public display snapshot contains table details only. Staff get names through the private roster.
  insert into public.event_ops_display(event_id,snapshot)
  values(event_key,jsonb_build_object(
    'event',event_row.name,'venue',event_row.venue,'points_cap',event_row.points_cap,'mode','seating',
    'seating',jsonb_build_object('number',selected.number,'name',selected.name,'colour',selected.colour)
  ))
  on conflict(event_id) do update set snapshot=excluded.snapshot;

  insert into event_ops.audit(event_id,actor,action,detail)
  values(event_key,auth.uid(),'publish_seating',jsonb_build_object('team',table_number));
  update public.event_ops_updates set version=version+1 where event_id=event_key;
end;
$$;

create function public.event_ops_publish_seating(event_key text, payload jsonb) returns void
language sql security invoker set search_path = ''
as $$ select event_ops.publish_seating(event_key,payload); $$;

revoke all on function event_ops.publish_seating(text,jsonb), public.event_ops_publish_seating(text,jsonb)
from public, anon, authenticated;
grant execute on function event_ops.publish_seating(text,jsonb), public.event_ops_publish_seating(text,jsonb)
to authenticated;
