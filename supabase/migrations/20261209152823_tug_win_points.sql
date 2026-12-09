create function event_ops.score_tug_matches() returns trigger
language plpgsql set search_path=''
as $$
declare
  team_row record;
  wins integer;
  saved_at timestamptz;
  result_label text;
begin
  if new.event_id <> 'roots-2026' or new.game <> 'tug' or jsonb_array_length(new.rounds)=0 then return new; end if;
  if not exists (
    select 1 from jsonb_array_elements(new.rounds) r
    cross join lateral jsonb_array_elements(r) m
    where m->>'second' is not null and m->>'winner' is not null
  ) then return new; end if;

  for team_row in select number from event_ops.teams where event_id=new.event_id order by number loop
    select count(*) into wins from jsonb_array_elements(new.rounds) r
    cross join lateral jsonb_array_elements(r) m
    where m->>'second' is not null and (m->>'winner')::integer=team_row.number;
    select updated_at into saved_at from event_ops.scores
      where event_id=new.event_id and game='tug' and team=team_row.number;
    result_label := 'Tug of War wins: ' || wins;
    perform event_ops.record_score_points(new.event_id,jsonb_build_object(
      'game','tug','team',team_row.number,'points',wins*5,'updated_at',saved_at,
      'raw',result_label,'note','Tug of War: 5 points per match win; 0 points per loss.'
    ));
    update event_ops.scores set raw=result_label
      where event_id=new.event_id and game='tug' and team=team_row.number;
  end loop;
  return new;
end;
$$;
revoke all on function event_ops.score_tug_matches() from public,anon,authenticated;
create trigger score_tug_match_results after insert or update of rounds on event_ops.fixture_ballots
for each row when (new.event_id='roots-2026' and new.game='tug')
execute function event_ops.score_tug_matches();

update event_ops.games set objectives='Earn 5 points per match win. A loss earns 0 points.'
where event_id='roots-2026' and id='tug';
update event_ops.activities set instructions='Draw and save matchups, run each match and record the winner. Each win adds 5 points, each loss adds 0. Byes and second-chance draws add no points.'
where event_id='roots-2026' and game='tug';
update public.event_ops_updates set version=version+1 where event_id='roots-2026';
