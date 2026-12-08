create table event_ops.charades_projection (
  event_id text primary key references event_ops.events on delete cascade,
  operator_id uuid not null references auth.users on delete cascade,
  session_id uuid not null,
  revision integer not null
);
alter table event_ops.charades_projection enable row level security;
revoke all on event_ops.charades_projection from public, anon, authenticated;

create function event_ops.project_charades(event_key text, command text, session_key uuid, sequence integer, payload jsonb)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  operator uuid := auth.uid();
  event_row event_ops.events%rowtype;
  owned event_ops.charades_projection%rowtype;
  screen_state text := payload->>'state';
  team_name text;
  prompt text;
  deadline timestamptz;
  correct integer;
begin
  if operator is null or coalesce(event_ops.role_for(event_key),'') not in ('super_admin','event_lead','technical') then
    raise exception 'Only the event lead or technical coordinator can project Charades.' using errcode='42501';
  end if;
  if session_key is null or sequence is null or sequence < 0 or command is null or command not in ('show','update','hide') then
    raise exception 'Invalid Charades display request.';
  end if;
  select * into strict event_row from event_ops.events where id=event_key for update;
  if not exists (select 1 from event_ops.games where event_id=event_key and id='charades') then
    raise exception 'Charades is not configured for this event.';
  end if;

  if command <> 'show' then
    select * into owned from event_ops.charades_projection p where p.event_id=event_key;
    if owned.session_id is distinct from session_key or owned.operator_id is distinct from operator
      or not exists (select 1 from public.event_ops_display d where d.event_id=event_key and d.snapshot->>'mode'='charades') then
      return false;
    end if;
    if sequence <= owned.revision then return true; end if;
  end if;

  if command = 'hide' then
    update public.event_ops_display set snapshot=jsonb_build_object(
      'event',event_row.name,'venue',event_row.venue,'points_cap',event_row.points_cap,'mode','idle') where event_id=event_key;
    update event_ops.charades_projection set revision=sequence where event_id=event_key;
  else
    if screen_state is null or screen_state not in ('ready','playing','finished') then
      raise exception 'Invalid Charades round state.';
    end if;
    if screen_state <> 'ready' then
      select t.name into strict team_name from event_ops.teams t where t.event_id=event_key and t.number=(payload->>'team')::integer;
      correct := (payload->>'correct')::integer;
      if correct is null or correct not between 0 and 10000 then raise exception 'Invalid number of correct guesses.'; end if;
    end if;
    if screen_state = 'playing' then
      select i.title into strict prompt from event_ops.items i where i.event_id=event_key and i.kind='charades' and i.id=(payload->>'card_id')::uuid;
      deadline := (payload->>'deadline')::timestamptz;
      if deadline is null or deadline > now()+interval '3 minutes' then raise exception 'Invalid Charades deadline.'; end if;
      if deadline <= now() then
        screen_state := 'finished';
        prompt := null;
      end if;
    end if;

    insert into event_ops.charades_projection values(event_key,operator,session_key,sequence)
    on conflict(event_id) do update set operator_id=excluded.operator_id,session_id=excluded.session_id,revision=excluded.revision;
    insert into public.event_ops_display values(event_key,jsonb_build_object(
      'event',event_row.name,'venue',event_row.venue,'points_cap',event_row.points_cap,'mode','charades',
      'charades',jsonb_strip_nulls(jsonb_build_object('state',screen_state,'team',team_name,'prompt',prompt,'correct',correct,'deadline',deadline))))
    on conflict(event_id) do update set snapshot=excluded.snapshot;
  end if;

  if command <> 'update' then
    update public.event_ops_updates set version=version+1 where event_id=event_key;
  end if;
  return true;
end;
$$;

create function public.event_ops_project_charades(event_key text, command text, session_key uuid, sequence integer, payload jsonb)
returns boolean language sql security invoker set search_path = ''
as $$ select event_ops.project_charades(event_key,command,session_key,sequence,payload); $$;

revoke all on function event_ops.project_charades(text,text,uuid,integer,jsonb),
  public.event_ops_project_charades(text,text,uuid,integer,jsonb) from public, anon, authenticated;
grant execute on function event_ops.project_charades(text,text,uuid,integer,jsonb),
  public.event_ops_project_charades(text,text,uuid,integer,jsonb) to authenticated;
