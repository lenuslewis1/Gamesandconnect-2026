create or replace function public.submit_robert_sons_2027(response jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare
 day_id constant text := 'staff-day-2027-01-08';
 person uuid;
 staff_name text := trim(regexp_replace(response->>'full_name','[[:space:]]+',' ','g'));
 dept text := trim(regexp_replace(response->>'department','[[:space:]]+',' ','g'));
 org text := trim(regexp_replace(coalesce(response->>'organisation','Robert & Sons'),'[[:space:]]+',' ','g'));
 suggestions text := coalesce(response->>'other_games','');
 suggestion text;
 games text[];
begin
 if response is null or length(response::text)>5000 or response->'acknowledged' is distinct from 'true'::jsonb
 or coalesce(response->>'attendance','') not in ('Yes','No','Yet to confirm')
 or jsonb_typeof(response->'game_preferences') is distinct from 'array' then return 'invalid'; end if;
 games := array(select jsonb_array_elements_text(response->'game_preferences'));
 if not games <@ array['Limbo','Giant Jenga','Table Tennis','Archery','Word Search','Charades','Live Quiz Challenge','Happy to participate in any game'] then return 'invalid'; end if;
 if length(org) not between 1 and 150 or org='Other' or length(suggestions)>300 then return 'invalid'; end if;
 for suggestion in select trim(regexp_replace(value,'[[:space:]]+',' ','g')) from regexp_split_to_table(suggestions, '[,;]') as value loop
   if suggestion <> '' and not exists (select 1 from unnest(games) g where lower(g)=lower(suggestion)) then
     games := array_append(games,suggestion);
   end if;
 end loop;
  if now() >= timestamptz '2027-01-08 00:00:00+00' then return 'closed'; end if;
  if coalesce(length(staff_name),0) not between 2 and 100 or coalesce(length(dept),0) not between 1 and 100
    or staff_name !~ '^[[:alpha:]]' or dept !~ '^[[:alnum:]]' then return 'invalid'; end if;
  perform 1 from event_ops.events where id=day_id and starts_at >= timestamptz '2027-01-08 00:00+00'
    and starts_at < timestamptz '2027-01-09 00:00+00' for update;
  if not found then return 'closed'; end if;
  insert into event_ops.people(event_id,id,full_name,organisation,department,advance)
  select day_id,gen_random_uuid(),staff_name,org,dept,true
  where not exists (select 1 from event_ops.people where event_id=day_id and lower(organisation)=lower(org) and lower(full_name)=lower(staff_name) and lower(department)=lower(dept)) returning id into person;
  if person is null then return 'registered'; end if;
 insert into event_ops.staff_day_responses values(day_id,person,response->>'attendance',games,response->>'activity_type',
 jsonb_build_object('sex',response->>'sex','phone',response->>'phone','email',response->>'email',
 'accessibility',response->>'accessibility','attendee_type',response->>'attendee_type',
 'games_availability',response->>'games_availability','mixed_team',response->>'mixed_team','acknowledged',true))
 on conflict do nothing;
 return 'registered';
end; $$;
