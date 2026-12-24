-- Apply one reviewed outline under the same event lock used by live operations.
create function event_ops.plan(event_key text, payload jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare
  ev event_ops.events%rowtype;
  current_data jsonb;
  entry jsonb;
  game_key text;
  slot uuid;
  kept uuid[] := '{}';
  chosen text[] := '{}';
  pos integer := 0;
  begins timestamptz;
  finishes timestamptz;
  minutes integer;
  gap integer;
begin
  if auth.uid() is null or coalesce(event_ops.role_for(event_key),'') not in ('super_admin','event_lead') then
    raise exception 'Only event leads can plan games.' using errcode='42501';
  end if;
  select * into strict ev from event_ops.events where id=event_key for update;
  if ev.registration_source is not null or exists (
    select 1 from event_ops.activities where event_id=event_key and status not in ('upcoming','preparing','ready')
  ) then raise exception 'Use live programme controls once play has started.'; end if;
  current_data := event_ops.snapshot(event_key);
  if current_data->'activities' is distinct from payload->'activities'
    or current_data->'games' is distinct from payload->'games'
    or current_data->'event'->'starts_at' is distinct from payload->'starts_at' then
    raise exception 'The event changed. Reload the plan before saving.';
  end if;
  if jsonb_typeof(payload->'rows') is distinct from 'array' or jsonb_array_length(payload->'rows')>300 then
    raise exception 'Choose a valid programme with at most 300 activities.';
  end if;
  finishes := ev.starts_at;
  for entry in select value from jsonb_array_elements(payload->'rows') loop
    pos := pos+1;
    minutes := (entry->>'minutes')::integer;
    gap := (entry->>'gap')::integer;
    if minutes is null or minutes not between 0 and 1440 or gap is null or gap not between -525600 and 525600 then
      raise exception 'Check the duration and start of each activity.';
    end if;
    begins := finishes + make_interval(mins=>gap);
    finishes := begins + make_interval(mins=>minutes);
    game_key := nullif(entry->>'game','');
    if game_key is not null then
      if length(game_key)>100 or game_key !~ '^[a-z0-9-]+$' then raise exception 'Invalid game.'; end if;
      if not exists(select 1 from event_ops.games where event_id=event_key and id=game_key) then
        insert into event_ops.games(event_id,id,name,rules,equipment,representatives,voluntary,strenuous)
          values(event_key,game_key,trim(entry->>'title'),left(coalesce(entry->>'rules',''),4000),
            left(coalesce(entry->>'equipment',''),4000),coalesce((entry->>'representatives')::integer,0),
            coalesce((entry->>'strenuous')::boolean,false),coalesce((entry->>'strenuous')::boolean,false));
      end if;
      chosen := array_append(chosen,game_key);
    end if;
    slot := (entry->>'id')::uuid;
    if slot is null then
      insert into event_ops.activities(event_id,title,position,scheduled_start,scheduled_end,game,equipment)
        values(event_key,trim(entry->>'title'),pos,begins,finishes,game_key,left(coalesce(entry->>'equipment',''),4000))
        returning id into slot;
    else
      if slot=any(kept) then raise exception 'Duplicate activity.'; end if;
      update event_ops.activities set title=trim(entry->>'title'),position=pos,scheduled_start=begins,scheduled_end=finishes
        where event_id=event_key and id=slot and game is not distinct from game_key;
      if not found then raise exception 'Unknown activity or game.'; end if;
    end if;
    kept := array_append(kept,slot);
  end loop;
  if exists(select 1 from event_ops.fixture_ballots where event_id=event_key and not(game=any(chosen)))
    or exists(select 1 from event_ops.scores where event_id=event_key and not(game=any(chosen)))
    or exists(select 1 from event_ops.representatives where event_id=event_key and not(game=any(chosen))) then
    raise exception 'Keep games that have fixtures, representatives or scores.';
  end if;
  delete from event_ops.activities where event_id=event_key and not(id=any(kept));
  delete from event_ops.games where event_id=event_key and not(id=any(chosen));
  if cardinality(chosen)>0 then update event_ops.events set competition=true where id=event_key; end if;
  if 'charades'=any(chosen) and not exists(select 1 from event_ops.items where event_id=event_key and kind='charades') then
    insert into event_ops.items(event_id,kind,title,details)
      select event_key,'charades',word,'General words · '||lpad(n::text,2,'0')
      from unnest(array['Dancing','Swimming','Fishing','Sleeping','Laughing','Cooking','Singing','Driving','Shopping','Reading','Football','Elephant','Rain','Camera','Drumming','Running','Painting','Flying','Climbing','Walking','Clapping','Typing','Bicycle','Lion','Monkey','Guitar','Teacher','Farmer','Pilot','Chef']) with ordinality as words(word,n);
  end if;
  insert into event_ops.audit(event_id,actor,action,detail)
    values(event_key,auth.uid(),'save_plan',jsonb_build_object('activities',pos,'games',chosen));
  update public.event_ops_updates set version=version+1 where event_id=event_key;
end;
$$;
revoke all on function event_ops.plan(text,jsonb) from public,anon;
grant execute on function event_ops.plan(text,jsonb) to authenticated;

create or replace function public.event_ops_save(event_key text,operation text,payload jsonb)
returns void language plpgsql security invoker set search_path='' as $$
begin
  if operation='save_plan' then perform event_ops.plan(event_key,payload);
  else perform event_ops.manage(event_key,operation,payload); end if;
end;
$$;
