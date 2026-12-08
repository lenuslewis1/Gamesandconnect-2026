do $$
declare
  briefing event_ops.activities%rowtype;
  setup_id constant uuid := '169b3b6c-2987-4f75-8745-d52d51027938';
begin
  perform 1 from event_ops.events where id='roots-2026' for update;
  if exists (select 1 from event_ops.activities where event_id='roots-2026' and id=setup_id) then return; end if;

  select * into strict briefing from event_ops.activities
  where event_id='roots-2026' and title='Captain briefing' and game is null;
  if briefing.status not in ('upcoming','preparing','ready')
    or briefing.scheduled_end - briefing.scheduled_start <= interval '5 minutes' then
    raise exception 'Team Setup needs five minutes before the captain briefing begins.';
  end if;

  update event_ops.activities set position=position+1
  where event_id='roots-2026' and position>=briefing.position;
  update event_ops.activities set scheduled_start=briefing.scheduled_start+interval '5 minutes'
  where event_id='roots-2026' and id=briefing.id;

  insert into event_ops.activities(event_id,id,title,position,scheduled_start,scheduled_end,facilitator,instructions)
  values ('roots-2026',setup_id,'Team Setup',briefing.position,briefing.scheduled_start,
    briefing.scheduled_start+interval '5 minutes',briefing.facilitator,
    'Give every team the same five minutes to choose a captain and team name, and create a chant before the games begin.');

  update event_ops.activities
  set instructions='Present the chants created during Team Setup. Spin for presentation order. Give each team one minute to present. Judges award up to 10 points per team.'
  where event_id='roots-2026' and game='chants' and status in ('upcoming','preparing','ready');

  update public.event_ops_updates set version=version+1 where event_id='roots-2026';
end;
$$;
