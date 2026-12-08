update event_ops.games set
  description='Everyone joins one long line and takes turns dancing under the bar.',
  objectives='Rank teams by combined successful passes.',
  rules='Everyone forms one long line. Take turns dancing under the bar without touching it or falling. Lower the bar between turns while it is safe to do so.',
  representatives=0,
  participation='Everyone joins one long line.'
where event_id='roots-2026' and id='limbo';

update event_ops.activities set
  instructions='Form one long line. Participants take turns dancing under the bar. Lower it between turns while it is safe to do so. Record each team’s total successful passes.'
where event_id='roots-2026' and game='limbo';

update public.event_ops_updates set version=version+1 where event_id='roots-2026';
