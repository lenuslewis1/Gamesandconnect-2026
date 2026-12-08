create table event_ops.game_display_sessions (
  event_id text primary key references event_ops.events on delete cascade,
  operator_id uuid not null references auth.users on delete cascade,
  session_id uuid not null,
  activity_id uuid not null,
  revision integer not null
);
alter table event_ops.game_display_sessions enable row level security;
revoke all on event_ops.game_display_sessions from public, anon, authenticated;

create function event_ops.project_game(
  event_key text, activity_key uuid, session_key uuid, sequence integer, frame jsonb
) returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  operator uuid := auth.uid();
  stage jsonb;
  session_row event_ops.game_display_sessions%rowtype;
  deadline timestamptz;
  seconds integer;
  lines jsonb;
  game_key text;
  wheel jsonb;
  rotation numeric;
  drawn integer[];
  prompt text;
begin
  if operator is null or coalesce(event_ops.role_for(event_key),'') not in ('super_admin','event_lead','technical') then
    raise exception 'Only the event lead or technical coordinator can publish a game.' using errcode='42501';
  end if;
  if session_key is null or activity_key is null or sequence is null or sequence < 0 then
    raise exception 'Invalid game display request.';
  end if;
  perform 1 from event_ops.events where id=event_key for update;
  select game into game_key from event_ops.activities where event_id=event_key and id=activity_key;
  if sequence = 0 then
    if game_key is null then
      raise exception 'This activity has no scheduled game.';
    end if;
  else
    select * into session_row from event_ops.game_display_sessions where event_id=event_key;
    if session_row.session_id is distinct from session_key or session_row.operator_id is distinct from operator
      or session_row.activity_id is distinct from activity_key
      or not exists (
        select 1 from public.event_ops_display where event_id=event_key and snapshot->>'mode'='activity'
          and snapshot#>>'{activity,id}'=activity_key::text and snapshot ? 'stage'
      ) then
      return false;
    end if;
    if sequence <= session_row.revision then return true; end if;
    if frame is null then
      perform event_ops.save(event_key,'display',jsonb_build_object('command','clear'));
      delete from event_ops.game_display_sessions where event_id=event_key;
      return true;
    end if;
  end if;

  deadline := (frame->>'deadline')::timestamptz;
  seconds := (frame->>'seconds')::integer;
  lines := frame->'lines';
  if nullif(btrim(frame->>'heading'),'') is null or char_length(frame->>'heading') > 160
    or char_length(frame->>'team') > 160 or char_length(frame->>'detail') > 1500
    or seconds not between 0 and 3600 or deadline > now()+interval '1 hour'
    or (deadline is not null and seconds is not null) then
    raise exception 'Invalid game display stage.';
  end if;
  if lines is not null then
    if jsonb_typeof(lines) <> 'array' or jsonb_array_length(lines) > 100 then raise exception 'Invalid display lines.'; end if;
    if exists (select 1 from jsonb_array_elements(lines) item
      where jsonb_typeof(item) <> 'string' or char_length(item #>> '{}') > 400) then
      raise exception 'Invalid display lines.';
    end if;
  end if;
  if frame ? 'wheel' then
    rotation := (frame#>>'{wheel,rotation}')::numeric;
    if game_key is distinct from 'chants' or rotation is null or rotation not between 0 and 200000
      or jsonb_typeof(frame#>'{wheel,drawn}') is distinct from 'array' then
      raise exception 'Invalid Chants wheel.';
    end if;
    if jsonb_array_length(frame#>'{wheel,drawn}') > 100 then raise exception 'Invalid Chants wheel.'; end if;
    drawn := array(select item::integer from jsonb_array_elements_text(frame#>'{wheel,drawn}') item);
    select jsonb_build_object('rotation',rotation,'teams',coalesce(jsonb_agg(
      jsonb_build_object('name',t.name,'colour',t.colour,
        'dimmed',coalesce(t.number = any(drawn) and t.number <> drawn[cardinality(drawn)],false))
      order by t.number),'[]'::jsonb))
    into wheel from event_ops.teams t where t.event_id=event_key;
  end if;
  if frame ? 'prompt_id' then
    if game_key is distinct from 'charades' or deadline is null or deadline > now()+interval '3 minutes' then
      raise exception 'Invalid Charades prompt stage.';
    end if;
    if deadline > now() then
      select i.title into strict prompt from event_ops.items i
      where i.event_id=event_key and i.kind='charades' and i.id=(frame->>'prompt_id')::uuid;
    else
      deadline := null;
    end if;
  end if;
  stage := jsonb_strip_nulls(jsonb_build_object(
    'heading',frame->>'heading','team',frame->>'team','detail',frame->>'detail',
    'deadline',deadline,'seconds',seconds,'lines',lines,'wheel',wheel,'prompt',prompt
  ));

  if sequence = 0 then
    perform event_ops.save(event_key,'display',jsonb_build_object('command','activity','id',activity_key));
    insert into event_ops.game_display_sessions values(event_key,operator,session_key,activity_key,sequence)
    on conflict(event_id) do update set operator_id=excluded.operator_id,session_id=excluded.session_id,
      activity_id=excluded.activity_id,revision=excluded.revision;
  else
    update event_ops.game_display_sessions set revision=sequence where event_id=event_key;
  end if;
  update public.event_ops_display set snapshot=jsonb_set(snapshot,'{stage}',stage)
    where event_id=event_key and snapshot->'stage' is distinct from stage;
  return true;
end;
$$;

create function public.event_ops_project_game(
  event_key text, activity_key uuid, session_key uuid, sequence integer, frame jsonb
) returns boolean language sql security invoker set search_path = ''
as $$ select event_ops.project_game(event_key,activity_key,session_key,sequence,frame); $$;

revoke all on function event_ops.project_game(text,uuid,uuid,integer,jsonb),
  public.event_ops_project_game(text,uuid,uuid,integer,jsonb) from public, anon, authenticated;
grant execute on function event_ops.project_game(text,uuid,uuid,integer,jsonb),
  public.event_ops_project_game(text,uuid,uuid,integer,jsonb) to authenticated;
