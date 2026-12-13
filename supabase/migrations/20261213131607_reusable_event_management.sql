alter table event_ops.events add column competition boolean not null default true;
alter table event_ops.people add column advance boolean not null default false;

create or replace function event_ops.event_list() returns jsonb
language sql stable security definer set search_path=''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',e.id,'name',e.name,'venue',e.venue,'time_zone',e.time_zone,
    'starts_at',e.starts_at,'closes_at',e.closes_at,'competition',e.competition,
    'role',event_ops.role_for(e.id),'points_cap',e.points_cap,
    'activities',(select count(*) from event_ops.activities a where a.event_id=e.id),
    'completed',(select count(*) from event_ops.activities a where a.event_id=e.id and status='completed')
  ) order by e.starts_at desc),'[]')
  from event_ops.events e where auth.uid() is not null and event_ops.role_for(e.id) is not null;
$$;

-- Keep external registrations and locally entered guests distinct.
create or replace view event_ops.roster as
select e.id as event_id, r.id, false as walk_in, coalesce(p.full_name,r.full_name) as full_name,
  coalesce(p.organisation,case when r.organisation = 'Key Architects' then 'Key Architectural' else r.organisation end) as organisation,
  coalesce(p.department,r.department) as department, r.attendance, r.game_preferences, r.activity_type,
  r.captain_interest, r.created_at, p.team, p.checked_at, p.checked_by
from event_ops.events e join public.key_roots_registrations r on e.registration_source = 'key_roots'
left join event_ops.people p on p.event_id = e.id and p.registration_id = r.id
union all
select event_id,id,not advance,full_name,organisation,department,'Yes','{}',null,null,created_at,team,checked_at,checked_by
from event_ops.people where registration_id is null;

create function event_ops.manage(event_key text, operation text, payload jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare
  access_role text := event_ops.role_for(event_key);
  source_id text := nullif(payload->>'source','');
  shift_by interval;
  competitive boolean;
  guest uuid;
begin
  if auth.uid() is null or access_role is null then
    raise exception 'Event access required.' using errcode='42501';
  end if;
  if operation='register' then
    if access_role not in ('event_lead','super_admin','check_in') then
      raise exception 'Registration access required.' using errcode='42501';
    end if;
    perform 1 from event_ops.events where id=event_key for update;
    guest := (payload->>'person')::uuid;
    if not coalesce((payload->>'allow_duplicate')::boolean,false) and exists (
      select 1 from event_ops.roster where event_id=event_key and lower(trim(full_name))=lower(trim(payload->>'full_name'))
        and lower(trim(organisation))=lower(trim(payload->>'organisation'))
    ) then raise exception 'Possible duplicate. Check the roster before adding this participant.'; end if;
    insert into event_ops.people(event_id,id,full_name,organisation,department,team,advance)
    values(event_key,guest,coalesce(trim(payload->>'full_name'),''),coalesce(trim(payload->>'organisation'),''),
      coalesce(nullif(trim(payload->>'department'),''),'Unspecified'),nullif(payload->>'team','')::integer,true);
    insert into event_ops.audit(event_id,actor,action,detail) values(event_key,auth.uid(),operation,jsonb_build_object('person',guest));
    update public.event_ops_updates set version=version+1 where event_id=event_key;
    return;
  end if;

  perform event_ops.save(event_key,operation,payload);
  if operation in ('settings','create_event') then
    update event_ops.events set competition=coalesce((payload->>'competition')::boolean,competition)
      where id=event_key and registration_source is null returning competition into competitive;
    if competitive=false and exists(select 1 from event_ops.games where event_id=event_key) then
      raise exception 'Keep team competition enabled for events with games.';
    end if;
  end if;
  if operation='create_event' and source_id is not null then
    if access_role <> 'super_admin' or source_id=event_key then raise exception 'Invalid source event.'; end if;
    select dest.starts_at-src.starts_at into strict shift_by from event_ops.events src,event_ops.events dest
      where src.id=source_id and dest.id=event_key;
    if competitive then
      insert into event_ops.teams(event_id,number,name,colour)
        select event_key,number,name,colour from event_ops.teams where event_id=source_id;
      insert into event_ops.games(event_id,id,name,description,objectives,rules,equipment,representatives,participation,voluntary,strenuous)
        select event_key,id,name,description,objectives,rules,equipment,representatives,participation,voluntary,strenuous
        from event_ops.games where event_id=source_id;
    end if;
    insert into event_ops.items(event_id,kind,title,details)
      select event_key,kind,title,details from event_ops.items
      where event_id=source_id and (kind='equipment' or (competitive and kind in ('charades','quiz')));
    insert into event_ops.activities(event_id,title,position,scheduled_start,scheduled_end,game,equipment,instructions)
      select event_key,title,position,scheduled_start+shift_by,scheduled_end+shift_by,game,equipment,instructions
      from event_ops.activities where event_id=source_id and (competitive or game is null);
  end if;
end;
$$;
revoke all on function event_ops.manage(text,text,jsonb) from public,anon;
grant execute on function event_ops.manage(text,text,jsonb) to authenticated;
create or replace function public.event_ops_save(event_key text,operation text,payload jsonb)
returns void language sql security invoker set search_path=''
as $$ select event_ops.manage(event_key,operation,payload); $$;
