create schema if not exists event_ops;
revoke all on schema event_ops from public;
grant usage on schema event_ops to authenticated, anon;

create table event_ops.events (
  id text primary key check (id ~ '^[a-z0-9-]{1,80}$'),
  name text not null check (length(trim(name)) between 1 and 150),
  venue text not null check (length(trim(venue)) between 1 and 150),
  time_zone text not null,
  starts_at timestamptz not null,
  closes_at timestamptz not null check (closes_at > starts_at),
  points_cap integer not null check (points_cap > 0),
  registration_source text unique check (registration_source = 'key_roots'),
  allocations_published_at timestamptz
);

create table event_ops.staff (
  event_id text references event_ops.events on delete cascade,
  user_id uuid references auth.users on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  role text not null check (role in ('event_lead','facilitator','judge','technical','check_in','viewer')),
  ready boolean not null default false,
  primary key (event_id, user_id)
);
create table event_ops.super_admins (user_id uuid primary key references auth.users on delete cascade);
-- Bootstrap the confirmed Games & Connect account by immutable Auth ID.
insert into event_ops.super_admins
select id from auth.users where lower(email) = 'gamesandconnectgh@gmail.com' and email_confirmed_at is not null;

create table event_ops.teams (
  event_id text references event_ops.events on delete cascade,
  number integer check (number between 1 and 100),
  name text not null check (length(trim(name)) between 1 and 80),
  colour text not null check (colour ~ '^#[0-9a-fA-F]{6}$'),
  captain uuid,
  deputy uuid,
  primary key (event_id, number),
  check (captain is null or deputy is null or captain <> deputy)
);

create table event_ops.people (
  event_id text references event_ops.events on delete cascade,
  id uuid,
  registration_id uuid unique references public.key_roots_registrations(id) on delete cascade,
  full_name text check (length(trim(full_name)) between 1 and 150),
  organisation text check (length(trim(organisation)) between 1 and 150),
  department text check (length(trim(department)) between 1 and 150),
  team integer,
  checked_at timestamptz,
  checked_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  primary key (event_id, id),
  foreign key (event_id, team) references event_ops.teams,
  check (registration_id = id or (registration_id is null and full_name is not null and organisation is not null and department is not null))
);

create table event_ops.games (
  event_id text references event_ops.events on delete cascade,
  id text,
  name text not null check (length(trim(name)) between 1 and 150),
  description text not null default '',
  objectives text not null default '',
  rules text not null default '',
  equipment text not null default '',
  facilitator uuid,
  representatives integer not null default 0 check (representatives between 0 and 100),
  participation text not null default '',
  voluntary boolean not null default false,
  strenuous boolean not null default false,
  primary key (event_id,id),
  foreign key (event_id,facilitator) references event_ops.staff
);

create table event_ops.activities (
  event_id text references event_ops.events on delete cascade,
  id uuid default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 150),
  position integer not null,
  scheduled_start timestamptz not null,
  scheduled_end timestamptz not null check (scheduled_end >= scheduled_start),
  game text,
  facilitator uuid,
  equipment text not null default '',
  instructions text not null default '',
  notes text not null default '',
  status text not null default 'upcoming' check (status in ('upcoming','preparing','ready','in_progress','paused','completed','skipped')),
  started_at timestamptz,
  ended_at timestamptz,
  deadline timestamptz,
  paused_seconds integer check (paused_seconds >= 0),
  primary key (event_id,id),
  foreign key (event_id,game) references event_ops.games,
  foreign key (event_id,facilitator) references event_ops.staff
);
create unique index one_active_event_activity on event_ops.activities(event_id) where status in ('in_progress','paused');

create table event_ops.scores (
  event_id text,
  game text,
  team integer,
  raw text not null check (length(trim(raw)) between 1 and 500),
  points integer check (points >= 0),
  status text not null check (status in ('submitted','approved','rejected')),
  submitted_by uuid references auth.users on delete set null,
  reviewed_by uuid references auth.users on delete set null,
  note text not null default '',
  updated_at timestamptz not null default now(),
  primary key (event_id,game,team),
  foreign key (event_id,game) references event_ops.games,
  foreign key (event_id,team) references event_ops.teams,
  check (status <> 'approved' or points is not null)
);
create table event_ops.representatives (
  event_id text,
  game text,
  team integer,
  person uuid,
  opted_in boolean not null,
  primary key (event_id,game,person),
  foreign key (event_id,game) references event_ops.games,
  foreign key (event_id,team) references event_ops.teams
);
create table event_ops.items (
  event_id text references event_ops.events on delete cascade,
  id uuid default gen_random_uuid(),
  kind text check (kind in ('equipment','charades','quiz','fixtures','awards','incidents')),
  title text not null check (length(trim(title)) between 1 and 150),
  details text not null default '' check (length(details) <= 4000),
  done boolean not null default false,
  owner uuid references auth.users on delete set null,
  primary key (event_id,id)
);
create table event_ops.audit (
  id bigint generated always as identity primary key,
  event_id text references event_ops.events on delete cascade,
  actor uuid references auth.users on delete set null,
  action text not null,
  detail jsonb not null,
  occurred_at timestamptz not null default now()
);

create table public.event_ops_updates (
  event_id text primary key references event_ops.events on delete cascade,
  version bigint not null default 0
);
create table public.event_ops_display (
  event_id text primary key references event_ops.events on delete cascade,
  snapshot jsonb not null
);
alter table public.event_ops_updates enable row level security;
alter table public.event_ops_display enable row level security;
revoke all on public.event_ops_updates, public.event_ops_display from public, anon, authenticated;
grant select on public.event_ops_updates to authenticated;
grant select on public.event_ops_display to anon, authenticated;
create policy published_event_display on public.event_ops_display for select to anon, authenticated using (true);

create function event_ops.role_for(event_key text) returns text
language sql stable security definer set search_path = ''
as $$
  select case when exists (select 1 from event_ops.super_admins where user_id = auth.uid())
    then 'super_admin' else (select role from event_ops.staff where event_id = event_key and user_id = auth.uid())
  end;
$$;
revoke all on function event_ops.role_for(text) from public;
grant execute on function event_ops.role_for(text) to authenticated;
create policy event_staff_updates on public.event_ops_updates for select to authenticated
using (event_ops.role_for(event_id) <> 'viewer');

create function event_ops.event_list() returns jsonb
language sql stable security definer set search_path=''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'name',e.name) order by e.starts_at desc),'[]')
  from event_ops.events e where auth.uid() is not null and event_ops.role_for(e.id) is not null;
$$;

-- Match registration rows on demand. Only operational overlays and walk-ins are stored here.
create view event_ops.roster as
select e.id as event_id, r.id, false as walk_in, coalesce(p.full_name,r.full_name) as full_name,
  coalesce(p.organisation,case when r.organisation = 'Key Architects' then 'Key Architectural' else r.organisation end) as organisation,
  coalesce(p.department,r.department) as department, r.attendance, r.game_preferences, r.activity_type,
  r.captain_interest, r.created_at, p.team, p.checked_at, p.checked_by
from event_ops.events e join public.key_roots_registrations r on e.registration_source = 'key_roots'
left join event_ops.people p on p.event_id = e.id and p.registration_id = r.id
union all
select event_id,id,true,full_name,organisation,department,'Yes','{}',null,null,created_at,team,checked_at,checked_by
from event_ops.people where registration_id is null;

create function event_ops.snapshot(event_key text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  access_role text := event_ops.role_for(event_key);
  event_row event_ops.events%rowtype;
  can_read_roster boolean;
begin
  if auth.uid() is null or access_role is null then
    raise exception 'You do not have access to this event.' using errcode = '42501';
  end if;
  if access_role = 'viewer' then
    return jsonb_build_object('role',access_role);
  end if;
  select * into strict event_row from event_ops.events where id = event_key;
  if access_role = 'viewer' then return jsonb_build_object('role',access_role); end if;
  can_read_roster := access_role in ('super_admin','event_lead','check_in','facilitator');
  return jsonb_build_object(
    'role',access_role,'event',to_jsonb(event_row) - 'registration_source',
    'teams',(select coalesce(jsonb_agg(to_jsonb(t) - 'event_id' order by t.number),'[]') from event_ops.teams t where t.event_id = event_key),
    'people',case when can_read_roster then (select coalesce(jsonb_agg(to_jsonb(r) - 'event_id' order by r.full_name,r.id),'[]')
      from event_ops.roster r where r.event_id = event_key and (access_role <> 'facilitator' or r.team is not null)) else '[]' end,
    'games',(select coalesce(jsonb_agg(to_jsonb(g) - 'event_id' order by g.name),'[]') from event_ops.games g where g.event_id = event_key and access_role <> 'check_in'),
    'activities',(select coalesce(jsonb_agg((to_jsonb(a) - 'event_id') - case when access_role = 'check_in' then 'notes' else '' end order by a.position),'[]')
      from event_ops.activities a where a.event_id = event_key and access_role <> 'check_in'),
    'scores',(select coalesce(jsonb_agg(to_jsonb(s) - 'event_id' order by s.updated_at desc),'[]') from event_ops.scores s
      where s.event_id = event_key and access_role <> 'check_in' and (s.status = 'approved' or access_role in ('super_admin','event_lead','judge')
        or (access_role = 'facilitator' and s.submitted_by = auth.uid()))),
    'staff',(select coalesce(jsonb_agg(to_jsonb(m) - 'event_id' order by m.name),'[]') from event_ops.staff m where m.event_id = event_key and access_role <> 'check_in'),
    'representatives',case when can_read_roster then (select coalesce(jsonb_agg(to_jsonb(r) - 'event_id'),'[]')
      from event_ops.representatives r where r.event_id = event_key) else '[]' end,
    'items',(select coalesce(jsonb_agg(to_jsonb(i) - 'event_id' order by i.kind,i.title),'[]') from event_ops.items i
      where i.event_id = event_key and (access_role in ('super_admin','event_lead')
      or (i.kind = 'incidents' and i.owner = auth.uid()) or (i.kind = 'quiz' and access_role = 'technical')
      or (i.kind in ('equipment','charades','fixtures','awards') and access_role in ('facilitator','judge','technical')))),
    'audit',case when access_role in ('super_admin','event_lead') then (select coalesce(jsonb_agg(to_jsonb(logs) order by logs.id desc),'[]')
      from (select id,actor,action,occurred_at from event_ops.audit where event_id = event_key order by id desc limit 100) logs) else '[]' end,
    'display',(select snapshot from public.event_ops_display where event_id = event_key)
  );
end;
$$;

create function event_ops.registration_details(event_key text, person_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or coalesce(event_ops.role_for(event_key),'') not in ('super_admin','event_lead') then
    raise exception 'Only event leads can view private registration details.' using errcode = '42501';
  end if;
  return (select jsonb_build_object('phone', r.phone, 'email', r.email, 'accessibility',r.accessibility)
    from event_ops.events e join public.key_roots_registrations r on e.registration_source = 'key_roots'
    where e.id = event_key and r.id = person_id);
end;
$$;

create function event_ops.save(event_key text, operation text, payload jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  access_role text := event_ops.role_for(event_key);
  lead boolean := coalesce(access_role in ('super_admin','event_lead'),false);
  judge boolean := coalesce(access_role = 'judge',false);
  technical boolean := coalesce(access_role = 'technical',false);
  facilitator boolean := coalesce(access_role = 'facilitator',false);
  check_in boolean := coalesce(access_role = 'check_in',false);
  event_row event_ops.events%rowtype;
  roster_row event_ops.roster%rowtype;
  activity_row event_ops.activities%rowtype;
  game_row event_ops.games%rowtype;
  item_id uuid;
  person_id uuid;
  team_number integer;
  command text;
  record_kind text;
  proposed record;
  projected_display jsonb;
  old_score jsonb;
  proposed_points integer;
  event_now timestamptz := clock_timestamp();
  audit_detail jsonb := payload;
begin
  if auth.uid() is null or access_role is null or access_role = 'viewer' then
    raise exception 'You do not have access to change this event.' using errcode = '42501';
  end if;
  if (operation = 'create_event' and access_role = 'super_admin') or (operation = 'settings' and lead) then
    if not exists (select 1 from pg_catalog.pg_timezone_names where name = payload->>'time_zone') then
      raise exception 'Select a valid IANA time zone.';
    end if;
  end if;
  if operation = 'create_event' then
    if access_role <> 'super_admin' then raise exception 'Super admin access required.' using errcode = '42501'; end if;
    insert into event_ops.events(id,name,venue,time_zone,starts_at,closes_at,points_cap)
    values(event_key,trim(payload->>'name'),trim(payload->>'venue'),payload->>'time_zone',
      (payload->>'starts_at')::timestamp at time zone (payload->>'time_zone'),
      (payload->>'closes_at')::timestamp at time zone (payload->>'time_zone'),(payload->>'points_cap')::integer);
    insert into public.event_ops_updates(event_id) values(event_key);
    return;
  end if;

  -- Serialize changes within one event so allocation, timers and approval caps stay consistent.
  select * into strict event_row from event_ops.events where id = event_key for update;
  event_now := clock_timestamp();
  person_id := nullif(payload->>'person','')::uuid;
  team_number := nullif(payload->>'team','')::integer;
  item_id := nullif(payload->>'id','')::uuid;
  command := payload->>'command';
  record_kind := payload->>'kind';

  case
    when operation = 'walk_in' and (lead or check_in) then
      if nullif(trim(payload->>'full_name'),'') is null or nullif(trim(payload->>'organisation'),'') is null then
        raise exception 'Name and organisation are required.';
      end if;
      if exists (select 1 from event_ops.people where event_id = event_key and id = person_id
        and registration_id is null and full_name = trim(payload->>'full_name') and organisation = trim(payload->>'organisation')) then return; end if;
      if not coalesce((payload->>'allow_duplicate')::boolean,false) and exists (
        select 1 from event_ops.roster where event_id = event_key and lower(trim(full_name)) = lower(trim(payload->>'full_name'))
          and lower(trim(organisation)) = lower(trim(payload->>'organisation'))
      ) then raise exception 'Possible duplicate. Search the registration list before confirming this walk-in.'; end if;
      insert into event_ops.people(event_id,id,full_name,organisation,department,team,checked_at,checked_by)
      values(event_key,person_id,trim(payload->>'full_name'),trim(payload->>'organisation'),
        coalesce(nullif(trim(payload->>'department'),''),'Unspecified'),team_number,event_now,auth.uid());
      audit_detail := jsonb_build_object('person',person_id,'team',team_number);
    when (operation = 'check_in' and (lead or check_in)) or (operation in ('undo_check_in','assign','edit_person') and lead) then
      select * into strict roster_row from event_ops.roster where event_id = event_key and id = person_id;
      insert into event_ops.people(event_id,id,registration_id)
      select event_key,person_id,person_id where not roster_row.walk_in on conflict do nothing;
      if operation = 'check_in' then
        update event_ops.people set checked_at = event_now, checked_by = auth.uid()
        where event_id = event_key and id = person_id and checked_at is null;
        if not found then raise exception 'This participant is already checked in.'; end if;
      elsif operation = 'undo_check_in' then
        update event_ops.people set checked_at = null, checked_by = null where event_id = event_key and id = person_id;
      elsif operation = 'assign' then
        if roster_row.team is distinct from team_number then
          delete from event_ops.representatives where event_id = event_key and person = person_id;
          update event_ops.teams set captain = case when captain = person_id then null else captain end,
            deputy = case when deputy = person_id then null else deputy end where event_id = event_key and number = roster_row.team;
        end if;
        update event_ops.people set team = team_number where event_id = event_key and id = person_id;
      else
        if nullif(trim(payload->>'full_name'),'') is null or nullif(trim(payload->>'organisation'),'') is null
          or nullif(trim(payload->>'department'),'') is null then raise exception 'Name, organisation and department are required.'; end if;
        update event_ops.people set full_name = trim(payload->>'full_name'),
          organisation = trim(payload->>'organisation'), department = trim(payload->>'department')
        where event_id = event_key and id = person_id;
        audit_detail := jsonb_build_object('person',person_id);
      end if;
    when operation = 'allocate' and lead then
      for proposed in select * from jsonb_to_recordset(payload->'assignments') as x(person uuid,team integer) loop
        select * into strict roster_row from event_ops.roster where event_id = event_key and id = proposed.person;
        if roster_row.team is not null or roster_row.attendance = 'No' or proposed.team is null then
          raise exception 'The roster changed. Refresh and generate a new allocation preview.';
        end if;
        update event_ops.people set team=proposed.team where event_id=event_key and id=proposed.person;
        if not found then
          insert into event_ops.people(event_id,id,registration_id,team)
          values(event_key,proposed.person,proposed.person,proposed.team);
        end if;
      end loop;
      update event_ops.events set allocations_published_at = event_now where id = event_key;
      audit_detail := jsonb_build_object('assigned',jsonb_array_length(payload->'assignments'));
    when operation = 'team' and lead then
      if nullif(payload->>'captain','') is not null and not exists (select 1 from event_ops.roster
        where event_id = event_key and team = team_number and id = (payload->>'captain')::uuid) then raise exception 'Select a captain from this team.'; end if;
      if nullif(payload->>'deputy','') is not null and not exists (select 1 from event_ops.roster
        where event_id = event_key and team = team_number and id = (payload->>'deputy')::uuid) then raise exception 'Select a deputy from this team.'; end if;
      insert into event_ops.teams(event_id,number,name,colour,captain,deputy)
      values(event_key,team_number,trim(payload->>'name'),payload->>'colour',nullif(payload->>'captain','')::uuid,nullif(payload->>'deputy','')::uuid)
      on conflict(event_id,number) do update set name = excluded.name,colour = excluded.colour,captain = excluded.captain,deputy = excluded.deputy;
    when operation = 'game' and lead then
      insert into event_ops.games(event_id,id,name,description,objectives,rules,equipment,facilitator,representatives,participation,voluntary,strenuous)
      values(event_key,payload->>'game',trim(payload->>'name'),left(payload->>'description',4000),left(payload->>'objectives',4000),
        left(payload->>'rules',4000),left(payload->>'equipment',4000),nullif(payload->>'facilitator','')::uuid,
        (payload->>'representatives')::integer,left(payload->>'participation',500),
        coalesce((payload->>'voluntary')::boolean,false),coalesce((payload->>'strenuous')::boolean,false))
      on conflict(event_id,id) do update set name=excluded.name,description=excluded.description,objectives=excluded.objectives,
        rules=excluded.rules,equipment=excluded.equipment,facilitator=excluded.facilitator,representatives=excluded.representatives,
        participation=excluded.participation,voluntary=excluded.voluntary,strenuous=excluded.strenuous;
    when operation = 'representative' and (lead or facilitator) then
      select * into strict game_row from event_ops.games where event_id = event_key and id = payload->>'game';
      if facilitator and game_row.facilitator is distinct from auth.uid() then raise exception 'This game is assigned to another facilitator.' using errcode = '42501'; end if;
      if command = 'remove' then
        delete from event_ops.representatives where event_id=event_key and game=game_row.id and person=person_id;
      else
        select * into strict roster_row from event_ops.roster where event_id=event_key and id=person_id and team is not null;
        if game_row.voluntary and not coalesce((payload->>'opted_in')::boolean,false) then raise exception 'Confirm voluntary participation first.'; end if;
        if (select count(*) from event_ops.representatives where event_id=event_key and game=game_row.id and team=roster_row.team) >= game_row.representatives then
          raise exception 'This team already has its required representatives.';
        end if;
        insert into event_ops.representatives values(event_key,game_row.id,roster_row.team,person_id,coalesce((payload->>'opted_in')::boolean,false))
        on conflict do nothing;
      end if;
    when operation = 'activity_details' and lead then
      insert into event_ops.activities(event_id,id,title,position,scheduled_start,scheduled_end,game,facilitator,equipment,instructions,notes)
      values(event_key,coalesce(item_id,gen_random_uuid()),trim(payload->>'title'),
        (select coalesce(max(position),0)+1 from event_ops.activities where event_id=event_key),
        (payload->>'scheduled_start')::timestamp at time zone event_row.time_zone,
        (payload->>'scheduled_end')::timestamp at time zone event_row.time_zone,nullif(payload->>'game',''),
        nullif(payload->>'facilitator','')::uuid,left(payload->>'equipment',4000),left(payload->>'instructions',4000),left(payload->>'notes',4000))
      on conflict(event_id,id) do update set title=excluded.title,scheduled_start=excluded.scheduled_start,scheduled_end=excluded.scheduled_end,
        game=excluded.game,facilitator=excluded.facilitator,equipment=excluded.equipment,instructions=excluded.instructions,notes=excluded.notes;
    when operation = 'activity' and (lead or technical) then
      if command = 'next' then
        if not lead then raise exception 'Only event leads can start the next activity.' using errcode = '42501'; end if;
        select id into item_id from event_ops.activities where event_id=event_key and status in ('upcoming','preparing','ready') order by position limit 1;
        command := 'start';
      end if;
      select * into strict activity_row from event_ops.activities where event_id=event_key and id=item_id;
      if technical and command not in ('pause','resume','extend') then raise exception 'Technical access covers timer controls.' using errcode = '42501'; end if;
      if command = 'start' and activity_row.status in ('upcoming','preparing','ready') then
        if exists (select 1 from event_ops.activities where event_id=event_key and status in ('in_progress','paused')) then
          raise exception 'Complete or skip the active activity first.';
        end if;
        update event_ops.activities set status='in_progress',started_at=event_now,deadline=event_now+(scheduled_end-scheduled_start)
          where event_id=event_key and id=item_id;
      elsif command = 'pause' and activity_row.status = 'in_progress' then
        update event_ops.activities set status='paused',paused_seconds=greatest(0,ceil(extract(epoch from deadline-event_now))::integer)
          where event_id=event_key and id=item_id;
      elsif command = 'resume' and activity_row.status = 'paused' then
        update event_ops.activities set status='in_progress',deadline=event_now+make_interval(secs=>paused_seconds),paused_seconds=null
          where event_id=event_key and id=item_id;
      elsif command = 'extend' and activity_row.status in ('in_progress','paused') then
        if coalesce((payload->>'minutes')::integer,0) not between 1 and 60 then raise exception 'Enter an extension of 1–60 minutes.'; end if;
        update event_ops.activities set deadline=case when status='in_progress' then greatest(deadline,event_now)+make_interval(mins=>(payload->>'minutes')::integer) else deadline end,
          paused_seconds=case when status='paused' then paused_seconds+60*(payload->>'minutes')::integer else null end
          where event_id=event_key and id=item_id;
      elsif (command='complete' and activity_row.status in ('in_progress','paused'))
         or (command='skip' and activity_row.status not in ('completed','skipped')) then
        update event_ops.activities set status=case when command='complete' then 'completed' else 'skipped' end,
          ended_at=event_now,deadline=null,paused_seconds=null where event_id=event_key and id=item_id;
      elsif command in ('preparing','ready') and activity_row.status in ('upcoming','preparing','ready') then
        update event_ops.activities set status=command where event_id=event_key and id=item_id;
      elsif command in ('up','down') and activity_row.status in ('upcoming','preparing','ready') then
        select id,position into proposed from event_ops.activities where event_id=event_key and status in ('upcoming','preparing','ready')
          and case when command='up' then position<activity_row.position else position>activity_row.position end
          order by abs(position-activity_row.position) limit 1;
        if not found then return; end if;
        update event_ops.activities set position=activity_row.position where event_id=event_key and id=proposed.id;
        update event_ops.activities set position=proposed.position where event_id=event_key and id=item_id;
      else raise exception 'That action is unavailable for the current activity status.';
      end if;
      audit_detail := jsonb_build_object('activity',item_id,'command',command);
      -- Refresh timing only for the activity already selected for display.
      update public.event_ops_display d set snapshot=jsonb_set(d.snapshot,'{activity}',
        (select jsonb_build_object('id',a.id,'title',a.title,'status',a.status,'deadline',a.deadline,'paused_seconds',a.paused_seconds)
         from event_ops.activities a where a.event_id=event_key and a.id=item_id))
        where d.event_id=event_key and d.snapshot#>>'{activity,id}'=item_id::text;
    when operation = 'submit_score' and (lead or judge or facilitator) then
      if facilitator and not exists (select 1 from event_ops.games where event_id=event_key and id=payload->>'game' and event_ops.games.facilitator=auth.uid()) then
        raise exception 'This game is assigned to another facilitator.' using errcode = '42501';
      end if;
      insert into event_ops.scores(event_id,game,team,raw,status,submitted_by)
      values(event_key,payload->>'game',team_number,trim(payload->>'raw'),'submitted',auth.uid())
      on conflict(event_id,game,team) do update set raw=excluded.raw,status='submitted',submitted_by=auth.uid(),
        reviewed_by=null,points=null,note='',updated_at=event_now
      where event_ops.scores.status <> 'approved'
        and (not facilitator or event_ops.scores.submitted_by=auth.uid());
      if not found then raise exception 'This result needs a scorekeeper to make changes.'; end if;
    when operation = 'review_score' and (lead or judge) then
      if command not in ('approve','reject') or command is null then raise exception 'Choose approve or reject.'; end if;
      select to_jsonb(s) into strict old_score from event_ops.scores s where s.event_id=event_key and s.game=payload->>'game' and s.team=team_number;
      if (payload->>'updated_at')::timestamptz is distinct from (old_score->>'updated_at')::timestamptz then
        raise exception 'This score changed after you opened it. Refresh and review the latest submission.';
      end if;
      proposed_points := case when command='approve' then (payload->>'points')::integer end;
      if command='approve' and (proposed_points is null or proposed_points < 0 or proposed_points +
        (select coalesce(sum(points),0) from event_ops.scores where event_id=event_key and team=team_number
          and game<>payload->>'game' and status='approved') > event_row.points_cap) then
        raise exception 'Approved points must be nonnegative and within the championship cap.';
      end if;
      if (command='reject' or old_score->>'status'='approved') and nullif(trim(payload->>'note'),'') is null then
        raise exception 'Enter a reason for rejecting or adjusting a score.';
      end if;
      update event_ops.scores set status=case when command='approve' then 'approved' else 'rejected' end,
        points=proposed_points,reviewed_by=auth.uid(),note=coalesce(left(trim(payload->>'note'),500),''),updated_at=event_now
        where event_id=event_key and game=payload->>'game' and team=team_number;
      audit_detail := payload || jsonb_build_object('previous',old_score);
    when operation = 'display' and (lead or technical) then
      projected_display := jsonb_build_object('event',event_row.name,'venue',event_row.venue,'points_cap',event_row.points_cap);
      if command='activity' then
        select jsonb_build_object('id',id,'title',title,'status',status,'deadline',deadline,'paused_seconds',paused_seconds) as public_activity
          into strict proposed from event_ops.activities where event_id=event_key and id=item_id;
        projected_display := projected_display || jsonb_build_object('activity',proposed.public_activity,'mode','activity');
      elsif command='announcement' then
        if nullif(trim(payload->>'message'),'') is null then raise exception 'Enter an announcement.'; end if;
        projected_display := projected_display || jsonb_build_object('announcement',left(trim(payload->>'message'),300),'mode','announcement');
      elsif command='leaderboard' or (command='final' and lead) then
        projected_display := projected_display || jsonb_build_object('leaderboard',(
          select coalesce(jsonb_agg(to_jsonb(r) order by r.points desc,r.name),'[]') from (
            select t.name,t.colour,coalesce(sum(s.points),0) as points
            from event_ops.teams t left join event_ops.scores s on s.event_id=t.event_id and s.team=t.number and s.status='approved'
            where t.event_id=event_key group by t.number,t.name,t.colour
          ) r
        ),'mode','leaderboard','final',command='final');
      elsif command='clear' then
        delete from public.event_ops_display where event_id=event_key;
        projected_display := null;
      else raise exception 'Unknown display action.'; end if;
      if projected_display is not null then
        insert into public.event_ops_display values(event_key,projected_display) on conflict(event_id) do update set snapshot=excluded.snapshot;
      end if;
    when operation = 'staff' and lead then
      insert into event_ops.staff(event_id,user_id,name,role)
      values(event_key,(payload->>'user_id')::uuid,trim(payload->>'name'),payload->>'role')
      on conflict(event_id,user_id) do update set name=excluded.name,role=excluded.role;
    when operation = 'remove_staff' and lead then
      update event_ops.activities set facilitator=null where event_id=event_key and facilitator=(payload->>'user_id')::uuid;
      update event_ops.games set facilitator=null where event_id=event_key and event_ops.games.facilitator=(payload->>'user_id')::uuid;
      delete from event_ops.staff where event_id=event_key and user_id=(payload->>'user_id')::uuid;
    when operation = 'ready' and not check_in then
      update event_ops.staff set ready=(payload->>'ready')::boolean where event_id=event_key and user_id=auth.uid();
      if not found then raise exception 'Add an event staff assignment for this account first.'; end if;
    when operation = 'item' and (
      (lead and record_kind in ('equipment','charades','quiz','fixtures','awards','incidents'))
      or (facilitator and record_kind in ('equipment','incidents'))
      or (technical and record_kind in ('quiz','equipment'))
      or (judge and record_kind='fixtures')) then
      if item_id is not null and not exists (select 1 from event_ops.items where event_id=event_key and id=item_id
          and kind=record_kind and (kind<>'incidents' or lead or owner=auth.uid())) then
        raise exception 'You cannot edit this record.' using errcode = '42501';
      end if;
      insert into event_ops.items(event_id,id,kind,title,details,done,owner)
      values(event_key,coalesce(item_id,gen_random_uuid()),record_kind,trim(payload->>'title'),coalesce(payload->>'details',''),
        coalesce((payload->>'done')::boolean,false),auth.uid())
      on conflict(event_id,id) do update set title=excluded.title,details=excluded.details,done=excluded.done;
      audit_detail := jsonb_build_object('kind',record_kind,'record',item_id);
    when operation = 'settings' and lead then
      if (payload->>'points_cap')::integer < coalesce((select max(t.total) from
        (select sum(points) as total from event_ops.scores where event_id=event_key and status='approved' group by team) t),0) then
        raise exception 'The cap is lower than an existing approved team total.';
      end if;
      update event_ops.events set name=trim(payload->>'name'),venue=trim(payload->>'venue'),time_zone=payload->>'time_zone',
        starts_at=(payload->>'starts_at')::timestamp at time zone (payload->>'time_zone'),
        closes_at=(payload->>'closes_at')::timestamp at time zone (payload->>'time_zone'),
        points_cap=(payload->>'points_cap')::integer where id=event_key;
    else raise exception 'Your event role cannot perform this action.' using errcode = '42501';
  end case;

  insert into event_ops.audit(event_id,actor,action,detail) values(event_key,auth.uid(),operation,audit_detail);
  update public.event_ops_updates set version=version+1 where event_id=event_key;
end;
$$;

revoke all on all functions in schema event_ops from public, anon, authenticated;
grant execute on function event_ops.role_for(text),event_ops.event_list(),event_ops.snapshot(text),event_ops.registration_details(text,uuid),event_ops.save(text,text,jsonb) to authenticated;

create function public.event_ops_list() returns jsonb language sql stable security invoker set search_path=''
as $$ select event_ops.event_list(); $$;
create function public.event_ops_snapshot(event_key text) returns jsonb language sql stable security invoker set search_path=''
as $$ select event_ops.snapshot(event_key); $$;
create function public.event_ops_registration_details(event_key text, person_id uuid) returns jsonb language sql stable security invoker set search_path=''
as $$ select event_ops.registration_details(event_key,person_id); $$;
create function public.event_ops_save(event_key text, operation text, payload jsonb) returns void language sql security invoker set search_path=''
as $$ select event_ops.save(event_key,operation,payload); $$;
revoke all on function public.event_ops_list(), public.event_ops_snapshot(text), public.event_ops_registration_details(text,uuid), public.event_ops_save(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.event_ops_list(), public.event_ops_snapshot(text), public.event_ops_registration_details(text,uuid), public.event_ops_save(text,text,jsonb) to authenticated;

insert into event_ops.events(id,name,venue,time_zone,starts_at,closes_at,points_cap,registration_source)
values('roots-2026','Roots Connect & Celebrate 2026','The Conclave, Osu, Accra','Africa/Accra',
  '2026-12-09 16:00+00','2026-12-09 21:00+00',70,'key_roots');
insert into public.event_ops_updates(event_id) values('roots-2026');

insert into event_ops.teams(event_id,number,name,colour) values
('roots-2026',1,'Red','#C53B49'),('roots-2026',2,'Blue','#2F66BD'),('roots-2026',3,'Green','#409248'),
('roots-2026',4,'Yellow','#E3B325'),('roots-2026',5,'Purple','#8356BA'),('roots-2026',6,'Orange','#DD752A'),
('roots-2026',7,'Pink','#D8659B'),('roots-2026',8,'Black','#242727'),('roots-2026',9,'White','#FFFFFF'),
('roots-2026',10,'Turquoise','#2BA9A0');

insert into event_ops.games(event_id,id,name,representatives,participation,voluntary,strenuous) values
('roots-2026','chants','Team Chants & Identity',0,'Everyone',false,false),
('roots-2026','jenga','Giant Jenga',3,'Three representatives',false,false),
('roots-2026','limbo','Limbo',3,'Three voluntary representatives',true,false),
('roots-2026','charades','Industry Charades',2,'Two actors, entire team guesses',false,false),
('roots-2026','kahoot','Kahoot Live Quiz',0,'Entire team, one device',false,false),
('roots-2026','fitness','Corporate Fitness Challenge',3,'Three voluntary representatives',true,true),
('roots-2026','tug','Tug of War',6,'Six eligible volunteers',true,true),
('roots-2026','reaction','Left & Right Reaction Challenge',5,'Five representatives',false,false);

insert into event_ops.activities(event_id,title,position,scheduled_start,scheduled_end,game)
select 'roots-2026',title,position,('2026-12-09 '||start_time||'+00')::timestamptz,('2026-12-09 '||end_time||'+00')::timestamptz,game
from (values
(1,'Games & Connect team reporting','14:00','14:00',null),(2,'Internal briefing','14:00','14:15',null),
(3,'Equipment and venue checks','14:15','14:30',null),(4,'Arena setup','14:30','15:30',null),
(5,'Technical testing','15:30','16:00',null),(6,'Client programme','16:00','17:30',null),
(7,'Attendance confirmation','17:30','17:45',null),(8,'Captain briefing','17:45','18:00',null),
(9,'Welcome and competition briefing','18:00','18:10',null),(10,'Team Chants & Identity','18:10','18:20','chants'),
(11,'Giant Jenga','18:20','18:40','jenga'),(12,'Limbo','18:40','18:55','limbo'),
(13,'Industry Charades','18:55','19:15','charades'),(14,'DJ and refreshment break','19:15','19:25',null),
(15,'Kahoot Live Quiz','19:25','19:45','kahoot'),(16,'Corporate Fitness Challenge','19:45','20:05','fitness'),
(17,'Tug of War','20:05','20:30','tug'),(18,'Left & Right Reaction Challenge','20:30','20:45','reaction'),
(19,'Final score collation','20:45','20:50',null),(20,'Awards and closing','20:50','21:00',null),
(21,'Equipment breakdown','21:00','21:00',null)
) s(position,title,start_time,end_time,game);

insert into event_ops.items(event_id,kind,title)
select 'roots-2026','equipment',item from unnest(array['PA and microphones','Projector and display connection',
  'Quiz internet connection and backup hotspot','Giant Jenga set','Limbo equipment','Tug of War rope','Team identifiers','First aid kit']) as item;

do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname='supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table public.event_ops_updates, public.event_ops_display;
  end if;
end;
$$;
