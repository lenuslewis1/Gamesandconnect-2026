update event_ops.games set name='Reaction Game',
  description='React to Blue, Red and Yellow colour calls.',
  rules='Choose five representatives. React to the colour called by the facilitator: Blue, Red or Yellow. A player who reacts incorrectly is eliminated.',
  equipment='Blue, red and yellow markers, whistle and microphone'
where event_id='roots-2026' and id='reaction';

update event_ops.activities set title='Reaction Game',
  instructions='Explain the reactions for Blue, Red and Yellow. Call each colour, mark incorrect reactions out, and record survivors after each call.'
where event_id='roots-2026' and game='reaction';

update public.event_ops_updates set version=version+1 where event_id='roots-2026';
