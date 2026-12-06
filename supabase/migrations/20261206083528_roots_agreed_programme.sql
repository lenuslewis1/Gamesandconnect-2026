-- Apply the 7-page agreed run of show to the existing Roots event.
-- Keep the participant roster, staffing, team allocations and scores untouched.
do $$
declare
  updated_slots integer;
begin
  perform 1 from event_ops.events where id = 'roots-2026' for update;
  if not found then
    raise exception 'The Roots event is missing.';
  end if;
  if exists (select 1 from public.event_ops_display where event_id = 'roots-2026')
    or exists (select 1 from event_ops.activities where event_id = 'roots-2026' and status <> 'upcoming') then
    raise exception 'Review the current Roots programme before replacing a programme already in use.';
  end if;

  -- Reuse the three superseded planning slots for the confirmed awards sequence.
  update event_ops.activities as a
  set position = outline.position,
      title = outline.title,
      scheduled_start = ('2026-12-09 ' || outline.starts || '+00')::timestamptz,
      scheduled_end = ('2026-12-09 ' || outline.ends || '+00')::timestamptz,
      instructions = outline.instructions
  from (values
    ('Arena setup',1,'Equipment setup and arena preparation','14:30','15:30','Games & Connect. Confirm venue access. Set up the arena and keep exits, accessible routes and the area behind the screen clear.'),
    ('Technical testing',2,'Technical testing and facilitator briefing','15:30','16:00','Games & Connect. Test screen, PA, internet, laptop and offline quiz backup. Brief facilitators and judges.'),
    ('Client programme',3,'Client internal programme','16:00','17:30','Client-led. Confirm internal timings and handover with the client.'),
    ('Attendance confirmation',4,'Late team allocation','17:30','17:45','Use the existing registration roster. Place late additions in teams with fewer members if needed.'),
    ('Captain briefing',5,'Captain briefing','17:45','18:00','Games & Connect. Confirm team names, chants, rotating representatives and captain devices.'),
    ('Welcome and competition briefing',6,'Welcome and competition briefing','18:00','18:10','MC. Introduce the championship, captains, scoring and safety. Lead the energiser.'),
    ('Team Chants & Identity',7,'Team Chants & Identity','18:10','18:20','All teams. Instructions 1 min, preparation 2 min, presentations 6 min, judges’ notes 1 min. Judges award up to 10 points per team.'),
    ('Giant Jenga',8,'Giant Jenga','18:20','18:40','Rules 2 min, two groups of five 12 min, final 4 min, scoring 2 min.'),
    ('Limbo',9,'Limbo','18:40','18:55','Demo 2 min, first rounds 5 min, eliminations 5 min, final 2 min, scoring 1 min.'),
    ('Industry Charades',10,'Industry Charades','18:55','19:15','Instructions 2 min, ten 60-second rounds with transitions 15 min, tie-break 2 min, scoring 1 min.'),
    ('DJ and refreshment break',11,'DJ, refreshments and leaderboard update','19:15','19:25','Joint. Announce leaders, update scores and test the laptop, screen, network and captain devices.'),
    ('Kahoot Live Quiz',12,'Kahoot Live Quiz','19:25','19:45','Join and brief 3 min, quiz 14 min, reveal 2 min, scoring 1 min.'),
    ('Corporate Fitness Challenge',13,'Corporate Fitness Challenge','19:45','20:05','Warm-up 3 min, push-ups 5 min, plank 5 min, squats 5 min, scoring 2 min.'),
    ('Tug of War',14,'Tug of War','20:05','20:30','Safety briefing 3 min, opening matches 10 min, knockout 8 min, final 3 min, recording 1 min.'),
    ('Left & Right Reaction Challenge',15,'Left & Right Reaction Challenge','20:30','20:45','Demo 2 min, two heats 5 min each, final 2 min, scoring 1 min.'),
    ('Final score collation',16,'Final score collation','20:45','20:50','Judges verify cumulative scores and apply the agreed overall tie-break if required. Rank points for each scored game run from 10 for first to 1 for tenth. Chants are judged directly out of 10. Publish the approved results.'),
    ('Awards and closing',17,'Optional special recognition','20:50','20:52','Joint. Present only confirmed special awards.'),
    ('Games & Connect team reporting',18,'Second Runner-Up','20:52','20:54','Joint. Recognise the team with the third-highest cumulative score.'),
    ('Internal briefing',19,'First Runner-Up','20:54','20:56','Joint. Recognise the team with the second-highest cumulative score.'),
    ('Equipment and venue checks',20,'Champions and trophy presentation','20:56','20:58','Joint. Recognise the highest-scoring team. Confirm prizes with the client.'),
    ('Equipment breakdown',22,'Equipment breakdown and removal','21:00','21:00','Games & Connect. Begin after closing.')
  ) as outline(original,position,title,starts,ends,instructions)
  where a.event_id = 'roots-2026' and a.title = outline.original;
  get diagnostics updated_slots = row_count;
  if updated_slots <> 21 then
    raise exception 'Review Roots programme changes before applying the agreed outline.';
  end if;

  insert into event_ops.activities(event_id,title,position,scheduled_start,scheduled_end,instructions)
  values ('roots-2026','Group photo and closing',21,'2026-12-09 20:58+00','2026-12-09 21:00+00',
    'Joint. Gather teams, take the group photo and close by 9:00 p.m.');

  update event_ops.events set points_cap = 80 where id = 'roots-2026';
  update event_ops.games as game
  set description = outline.description, objectives = outline.objectives, rules = outline.rules, equipment = outline.equipment
  from (values
    ('chants','Teams present their chant and identity.','Celebrate team identity and participation.','All teams participate. Judges award up to 10 championship points per team.','Microphone and judges’ score sheets'),
    ('jenga','Play with two visible Giant Jenga towers.','Complete as many successful moves as possible.','Remove and replace one block per 15-second turn. Rank successful moves. Agree tie and reset rules before play. Keep spectators outside the fall area.','Two Giant Jenga sets, timer and score sheets'),
    ('limbo','Pass under a lightweight pole lowered gradually within safe limits.','Rank teams by combined successful rounds.','Three volunteers per team. Avoid forced bending or unsafe movements.','Adjustable stand, lightweight pole and floor markers'),
    ('charades','Act out hospitality, architecture and construction terms.','Score one raw point per correct guess. Rank teams by correct guesses.','Two representatives act and the entire team guesses. Allow 60 seconds per team and reserve a tie-break round. Confirm final prompt cards with the client.','Printed cards, timer and score sheets'),
    ('kahoot','Teams discuss projected quiz questions and captains submit one response per team.','Rank by quiz results.','20 questions: Ghana 5, Key Architectural 4, Roots 4, management 4, general knowledge 3. Confirm company and management inputs with the client. Use projected or printed questions and A–D cards if offline.','Laptop, charger, display adapters, screen, PA, internet, one smartphone per team and offline A–D cards'),
    ('fitness','Run push-ups, plank and squats as voluntary events.','Combine the three event rankings.','Use a different representative for each event. Push-ups 30 seconds, plank up to 60 seconds, squats 30 seconds. Count controlled repetitions. Offer accessible alternatives and stop for discomfort, dizziness or pain.','Mats, timers, whistle and score sheets'),
    ('tug','Five opening matches feed into a seeded knockout.','Rank results using the agreed seeding, bye and eliminated-team rules.','Use six eligible volunteers per team. Agree the bye, rest and backup plan before play. Use a non-slip surface with clearance and supervision. Do not wrap the rope around hands or bodies.','Suitable rope, boundary markers and whistle'),
    ('reaction','Players follow rapid left and right commands across marked lines.','Rank teams by combined survival.','Incorrect movement eliminates a player. Use five players per team, preferably those who sat out fitness or Tug of War. Keep clear spacing and allow stepping as an alternative to jumping.','Floor tape, whistle and microphone')
  ) outline(id,description,objectives,rules,equipment)
  where game.event_id = 'roots-2026' and game.id = outline.id;

  insert into event_ops.items(event_id,kind,title,details)
  select 'roots-2026', seed.kind, seed.title, seed.details
  from (values
    ('charades','Room service','Hospitality'),
    ('charades','Hotel check-in','Hospitality'),
    ('charades','Housekeeping','Hospitality'),
    ('charades','Carrying luggage','Hospitality'),
    ('charades','Setting a restaurant table','Hospitality'),
    ('charades','Serving a VIP guest','Hospitality'),
    ('charades','Making a reservation','Hospitality'),
    ('charades','Handling a customer complaint','Hospitality'),
    ('charades','Site inspection','Architecture & Construction'),
    ('charades','Reading a blueprint','Architecture & Construction'),
    ('charades','Mixing concrete','Architecture & Construction'),
    ('charades','Operating a crane','Architecture & Construction'),
    ('charades','Taking measurements','Architecture & Construction'),
    ('charades','Laying bricks','Architecture & Construction'),
    ('charades','Presenting a building design','Architecture & Construction'),
    ('charades','Installing a window','Architecture & Construction'),
    ('fixtures','Team 1 vs Team 2','Tug of War opening match 1'),
    ('fixtures','Team 3 vs Team 4','Tug of War opening match 2'),
    ('fixtures','Team 5 vs Team 6','Tug of War opening match 3'),
    ('fixtures','Team 7 vs Team 8','Tug of War opening match 4'),
    ('fixtures','Team 9 vs Team 10','Tug of War opening match 5'),
    ('awards','Overall Games Champions','Highest cumulative score.'),
    ('awards','First Runner-Up','Second-highest cumulative score.'),
    ('awards','Second Runner-Up','Third-highest cumulative score.'),
    ('awards','Best Team Spirit','Optional. Enthusiasm and sportsmanship.'),
    ('awards','Best Team Captain','Optional. Leadership.'),
    ('awards','Most Outstanding Participant','Optional. Positive contribution.'),
    ('equipment','Team lists and captain tags','Verify team lists, colour identifiers and captain tags.'),
    ('equipment','Printed charades cards and offline quiz cards','Confirm client approval of the final prompts. Pack A–D cards.'),
    ('equipment','Quiz laptop, charger and adapters','Test the laptop against the client screen and available network.'),
    ('equipment','Arena markers, timers and fitness mats','Include floor tape, whistles and score sheets.'),
    ('equipment','Printed programme, score sheets and clipboards','Include staff IDs and confirm first-aid arrangements.')
  ) seed(kind,title,details)
  where not exists (select 1 from event_ops.items i where i.event_id='roots-2026' and i.kind=seed.kind and lower(i.title)=lower(seed.title));

  update public.event_ops_updates set version = version + 1 where event_id = 'roots-2026';
end;
$$;
