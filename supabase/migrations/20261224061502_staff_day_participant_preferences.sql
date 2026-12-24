create table event_ops.staff_day_responses (
 event_id text not null check(event_id='staff-day-2027-01-08'),
 id uuid not null, primary key(event_id,id),
 foreign key(event_id,id) references event_ops.people(event_id,id) on delete cascade,
 attendance text not null check(attendance in ('Yes','No','Yet to confirm')),
 game_preferences text[] not null, activity_type text, details jsonb not null
);
alter table event_ops.staff_day_responses enable row level security;
revoke all on event_ops.staff_day_responses from public,anon,authenticated;

create or replace view event_ops.roster as
 SELECT e.id AS event_id,
    r.id,
    false AS walk_in,
    COALESCE(p.full_name, r.full_name) AS full_name,
    COALESCE(p.organisation,
        CASE
            WHEN (r.organisation = 'Key Architects'::text) THEN 'Key Architectural'::text
            ELSE r.organisation
        END) AS organisation,
    COALESCE(p.department, r.department) AS department,
    r.attendance,
    r.game_preferences,
    r.activity_type,
    r.captain_interest,
    r.created_at,
    p.team,
    p.checked_at,
    p.checked_by
   FROM ((event_ops.events e
     JOIN key_roots_registrations r ON ((e.registration_source = 'key_roots'::text)))
     LEFT JOIN event_ops.people p ON (((p.event_id = e.id) AND (p.registration_id = r.id))))
UNION ALL
 SELECT people.event_id,
    people.id,
    (NOT people.advance) AS walk_in,
    people.full_name,
    people.organisation,
    people.department,
    coalesce(d.attendance,'Yes') AS attendance,
    coalesce(d.game_preferences,'{}'::text[]) AS game_preferences,
    d.activity_type AS activity_type,
    NULL::text AS captain_interest,
    people.created_at,
    people.team,
    people.checked_at,
    people.checked_by
   FROM event_ops.people left join event_ops.staff_day_responses d using(event_id,id)
  WHERE (people.registration_id IS NULL);

CREATE OR REPLACE FUNCTION event_ops.registration_details(event_key text, person_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or coalesce(event_ops.role_for(event_key),'') not in ('super_admin','event_lead') then
    raise exception 'Only event leads can view private registration details.' using errcode = '42501';
  end if;
  if event_key='staff-day-2027-01-08' then
    return (select details from event_ops.staff_day_responses where event_id=event_key and id=person_id);
  end if;
  return (select jsonb_build_object('phone', r.phone, 'email', r.email, 'accessibility',r.accessibility)
    from event_ops.events e join public.key_roots_registrations r on e.registration_source = 'key_roots'
    where e.id = event_key and r.id = person_id);
end;
$function$
;

create function public.submit_robert_sons_2027(response jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare
 day_id constant text := 'staff-day-2027-01-08';
 person uuid;
 result text;
 games text[];
begin
 if response is null or length(response::text)>5000 or response->'acknowledged' is distinct from 'true'::jsonb
 or coalesce(response->>'attendance','') not in ('Yes','No','Yet to confirm')
 or jsonb_typeof(response->'game_preferences') is distinct from 'array' then return 'invalid'; end if;
 games := array(select jsonb_array_elements_text(response->'game_preferences'));
 if not games <@ array['Limbo','Giant Jenga','Table Tennis','Archery','Word Search','Charades','Live Quiz Challenge','Happy to participate in any game'] then return 'invalid'; end if;
 result := public.register_robert_sons_2027(response->>'full_name',response->>'department');
 if result <> 'registered' then return result; end if;
 select id into strict person from event_ops.people where event_id=day_id
 and lower(full_name)=lower(trim(regexp_replace(response->>'full_name','[[:space:]]+',' ','g')))
 and lower(department)=lower(trim(regexp_replace(response->>'department','[[:space:]]+',' ','g')));
 insert into event_ops.staff_day_responses values(day_id,person,response->>'attendance',games,response->>'activity_type',
 jsonb_build_object('sex',response->>'sex','phone',response->>'phone','email',response->>'email',
 'accessibility',response->>'accessibility','attendee_type',response->>'attendee_type',
 'games_availability',response->>'games_availability','mixed_team',response->>'mixed_team','acknowledged',true))
 on conflict do nothing;
 return 'registered';
end; $$;
revoke all on function public.submit_robert_sons_2027(jsonb) from public;
grant execute on function public.submit_robert_sons_2027(jsonb) to anon,authenticated;
revoke execute on function public.register_robert_sons_2027(text,text) from anon,authenticated;
