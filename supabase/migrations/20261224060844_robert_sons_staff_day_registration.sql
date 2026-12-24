create function public.register_robert_sons_2027(p_name text, p_department text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  staff_name text := trim(regexp_replace(p_name, '[[:space:]]+', ' ', 'g'));
  dept text := trim(regexp_replace(p_department, '[[:space:]]+', ' ', 'g'));
  staff_day constant text := 'staff-day-2027-01-08';
begin
  if now() >= timestamptz '2027-01-08 00:00:00+00' then return 'closed'; end if;
  if coalesce(length(staff_name),0) not between 2 and 100 or coalesce(length(dept),0) not between 1 and 100
    or staff_name !~ '^[[:alpha:]]' or dept !~ '^[[:alnum:]]' then return 'invalid'; end if;
  perform 1 from event_ops.events where id=staff_day and starts_at >= timestamptz '2027-01-08 00:00+00'
    and starts_at < timestamptz '2027-01-09 00:00+00' for update;
  if not found then return 'closed'; end if;
  insert into event_ops.people(event_id,id,full_name,organisation,department,advance)
  select staff_day,gen_random_uuid(),staff_name,'Robert & Sons',dept,true
  where not exists (select 1 from event_ops.people where event_id=staff_day and lower(full_name)=lower(staff_name) and lower(department)=lower(dept));
  return 'registered';
end;
$$;
revoke all on function public.register_robert_sons_2027(text,text) from public;
grant execute on function public.register_robert_sons_2027(text,text) to anon,authenticated;
