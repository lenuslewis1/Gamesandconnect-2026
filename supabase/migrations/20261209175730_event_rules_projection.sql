create function event_ops.publish_rules(event_key text, payload jsonb) returns void
language plpgsql security definer set search_path=''
as $$
declare
  event_row event_ops.events%rowtype;
  rule_key text := payload->>'rule';
begin
  if auth.uid() is null or coalesce(event_ops.role_for(event_key),'') not in ('super_admin','event_lead','technical') then
    raise exception 'Only the event lead or technical coordinator can publish rules.' using errcode='42501';
  end if;
  if event_key <> 'roots-2026' or rule_key is null or rule_key not in
    ('general','jenga','limbo','charades','kahoot','fitness','tug','reaction') then raise exception 'Select the event rules to display.'; end if;
  select * into strict event_row from event_ops.events where id=event_key for update;
  insert into public.event_ops_display values(event_key,jsonb_build_object(
    'event',event_row.name,'venue',event_row.venue,'points_cap',event_row.points_cap,'mode','rules','rules',rule_key
  )) on conflict(event_id) do update set snapshot=excluded.snapshot;
  insert into event_ops.audit(event_id,actor,action,detail)
    values(event_key,auth.uid(),'publish_rules',jsonb_build_object('rule',rule_key));
  update public.event_ops_updates set version=version+1 where event_id=event_key;
end;
$$;
create function public.event_ops_publish_rules(event_key text, payload jsonb) returns void
language sql security invoker set search_path=''
as $$ select event_ops.publish_rules(event_key,payload); $$;
revoke all on function event_ops.publish_rules(text,jsonb),public.event_ops_publish_rules(text,jsonb) from public,anon,authenticated;
grant execute on function event_ops.publish_rules(text,jsonb),public.event_ops_publish_rules(text,jsonb) to authenticated;
