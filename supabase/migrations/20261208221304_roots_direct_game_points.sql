create or replace function event_ops.on_roots_game_result() returns trigger
language plpgsql set search_path = ''
as $$
declare
  captures text[];
  count_value bigint;
  earned bigint;
  championship_cap integer;
  other_points bigint;
  finished_activity uuid;
begin
  if tg_table_name = 'scores' then
    -- The explicit unit distinguishes correct answers and station measurements
    -- from older Kahoot platform scores and Fitness placement results.
    if new.game = 'fitness' then
      captures := regexp_match(trim(new.raw), '^([0-9]{1,9}) push-ups, ([0-9]{1,9}) seconds plank, ([0-9]{1,9}) squats$', 'i');
      earned := captures[1]::bigint + 2 * (captures[2]::bigint / 10) + captures[3]::bigint;
    elsif new.game = 'kahoot' then
      captures := regexp_match(trim(new.raw), '^([0-9]{1,2}) correct(?: / [1-9][0-9]{0,5})?$', 'i');
      count_value := captures[1]::bigint;
      if count_value > 20 then raise exception 'Enter between 0 and 20 correct Kahoot answers.'; end if;
      earned := 2 * count_value;
    elsif new.game in ('chants','jenga','limbo','charades','reaction') then
      captures := regexp_match(trim(new.raw),
        '^([0-9]{1,9})(?:[[:space:]]+[[:alpha:]][[:alpha:][:space:]-]*)?(?:[[:space:]]*/[[:space:]]*[1-9][0-9]{0,5})?$', 'i');
      count_value := captures[1]::bigint;
      if count_value is null then raise exception 'Enter a whole number for this game result.'; end if;
      if new.game = 'chants' and count_value > 10 then raise exception 'Enter between 0 and 10 points for Chants.'; end if;
      earned := case when new.game in ('jenga','limbo','charades') then 2 * count_value else count_value end;
    end if;

    if earned is not null then
      select e.points_cap into strict championship_cap from event_ops.events e where e.id=new.event_id for update;
      select coalesce(sum(s.points),0) into other_points
      from event_ops.scores s where s.event_id=new.event_id and s.team=new.team
        and s.game<>new.game and s.status='approved';

      if earned + other_points > championship_cap then
        raise exception 'This result earns % points, but the team has % points remaining under the championship cap.',
          earned,greatest(0,championship_cap-other_points);
      end if;

      update event_ops.scores set points=earned::integer,status='approved',reviewed_by=null,
        note='Game points recorded automatically.',updated_at=clock_timestamp()
      where event_id=new.event_id and game=new.game and team=new.team and status='submitted';

      insert into event_ops.audit(event_id,actor,action,detail)
      values(new.event_id,auth.uid(),'auto_record_game_points',jsonb_build_object('game',new.game,'team',new.team,'points',earned));

      -- Keep automatic completion when every team has an official score.
      if not exists (select 1 from event_ops.activities a
          where a.event_id=new.event_id and a.game=new.game and a.status='completed')
        and not exists (select 1 from event_ops.teams t where t.event_id=new.event_id and not exists (
          select 1 from event_ops.scores s where s.event_id=t.event_id and s.game=new.game
            and s.team=t.number and s.status='approved'
        )) then
        select a.id into finished_activity from event_ops.activities a
        where a.event_id=new.event_id and a.game=new.game and a.status in ('upcoming','preparing','ready','in_progress','paused')
        order by (a.status in ('in_progress','paused')) desc,a.position,a.id limit 1;
        if found then
          update event_ops.activities set status='completed',ended_at=clock_timestamp(),deadline=null,paused_seconds=null
          where event_id=new.event_id and id=finished_activity;
          insert into event_ops.audit(event_id,actor,action,detail)
          values(new.event_id,auth.uid(),'activity',jsonb_build_object('activity',finished_activity,'command','complete','automatic',true));
          update public.event_ops_display d set snapshot=jsonb_set(d.snapshot,'{activity}',(
            select jsonb_build_object('id',a.id,'title',a.title,'status',a.status,'deadline',a.deadline,'paused_seconds',a.paused_seconds)
            from event_ops.activities a where a.event_id=new.event_id and a.id=finished_activity
          )) where d.event_id=new.event_id and d.snapshot->>'mode'='activity' and d.snapshot#>>'{activity,id}'=finished_activity::text;
        end if;
      end if;

      update public.event_ops_display d set snapshot=jsonb_set(d.snapshot,'{leaderboard}',(
        select coalesce(jsonb_agg(to_jsonb(r) order by r.points desc,r.name),'[]') from (
          select t.name,t.colour,coalesce(sum(s.points),0) as points
          from event_ops.teams t left join event_ops.scores s on s.event_id=t.event_id and s.team=t.number and s.status='approved'
          where t.event_id=new.event_id group by t.number,t.name,t.colour
        ) r
      )) where d.event_id=new.event_id and d.snapshot->>'mode'='leaderboard' and d.snapshot->>'final' is distinct from 'true';
      return new;
    end if;
  end if;

  -- Keep the existing placement rules for results that depend on an official ranking.
  perform event_ops.award_roots_game_points(new.event_id,new.game);
  return new;
end;
$$;
