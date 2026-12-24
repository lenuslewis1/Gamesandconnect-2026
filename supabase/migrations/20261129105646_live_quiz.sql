create schema if not exists live_quiz;
revoke all on schema live_quiz from public;
grant usage on schema live_quiz to anon, authenticated;

create table live_quiz.quizzes (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null,
    title text not null,
    mode text not null check (mode in ('team', 'individual')),
    teams jsonb not null,
    questions jsonb not null,
    updated_at timestamptz not null default now()
);

create table live_quiz.rooms (
    code text primary key,
    owner_id uuid not null,
    title text not null,
    mode text not null,
    teams jsonb not null,
    questions jsonb not null,
    phase text not null default 'lobby',
    question_number integer not null default 0,
    deadline timestamptz,
    created_at timestamptz not null default now()
);

create table live_quiz.entrants (
    id uuid primary key default gen_random_uuid(),
    code text not null references live_quiz.rooms(code),
    name text not null,
    token uuid not null,
    unique (code, token)
);
create unique index quiz_entrant_name on live_quiz.entrants(code, lower(name));

create table live_quiz.answers (
    entrant_id uuid not null references live_quiz.entrants(id),
    question_number integer not null,
    choice integer not null,
    points integer not null,
    primary key (entrant_id, question_number)
);

alter table live_quiz.quizzes enable row level security;
alter table live_quiz.rooms enable row level security;
alter table live_quiz.entrants enable row level security;
alter table live_quiz.answers enable row level security;
revoke all on all tables in schema live_quiz from public, anon, authenticated;

create function live_quiz.snapshot(room live_quiz.rooms, player live_quiz.entrants, hosting boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare
    question jsonb := room.questions -> (room.question_number - 1);
    result jsonb;
    scores jsonb;
begin
    result := jsonb_build_object(
        'code', room.code, 'title', room.title, 'mode', room.mode, 'phase', room.phase,
        'number', room.question_number, 'total', jsonb_array_length(room.questions),
        'deadline', room.deadline, 'now', clock_timestamp(), 'name', player.name,
        'entrants', (select count(*) from live_quiz.entrants where code = room.code)
    );
    if room.phase = 'lobby' then
        result := result || jsonb_build_object('available', coalesce((
            select jsonb_agg(team.name order by team.position)
            from jsonb_array_elements_text(room.teams) with ordinality as team(name, position)
            where not exists (select 1 from live_quiz.entrants as e where e.code = room.code and e.name = team.name)
        ), '[]'::jsonb));
        if hosting then
            result := result || jsonb_build_object('roster', coalesce((
                select jsonb_agg(name order by name) from live_quiz.entrants where code = room.code
            ), '[]'::jsonb));
        end if;
    end if;
    if room.phase in ('question', 'reveal') then
        result := result || jsonb_build_object(
            'prompt', question->>'prompt', 'options', question->'options',
            'selected', (select choice from live_quiz.answers
                where entrant_id = player.id and question_number = room.question_number)
        );
        if hosting or room.phase = 'reveal' then
            result := result || jsonb_build_object('answered', (
                select count(*) from live_quiz.answers as a
                join live_quiz.entrants as e on e.id = a.entrant_id
                where e.code = room.code and a.question_number = room.question_number
            ));
        end if;
    end if;
    if room.phase = 'reveal' then
        result := result || jsonb_build_object('correct', question->'correct');
    end if;
    if room.phase in ('reveal', 'finished') then
        select jsonb_agg(jsonb_build_object('name', name, 'points', points, 'rank', rank)
            order by rank, name) into scores
        from (
            select name, points, rank() over (order by points desc) as rank
            from (
                select e.name, coalesce(sum(a.points), 0) as points
                from live_quiz.entrants as e
                left join live_quiz.answers as a on a.entrant_id = e.id
                where e.code = room.code group by e.id
            ) as totals
        ) as standings;
        result := result || jsonb_build_object('scores', coalesce(scores, '[]'::jsonb));
    end if;
    return result;
end;
$$;

create function live_quiz.host(action text, args jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    host_id uuid := auth.uid();
    room live_quiz.rooms;
    quiz live_quiz.quizzes;
    quiz_id uuid := (args->>'id')::uuid;
    title_input text := btrim(args->>'title');
    mode_input text := args->>'mode';
    teams_input jsonb := args->'teams';
    questions_input jsonb := args->'questions';
    question jsonb;
    room_code text;
begin
    if host_id is null or lower(coalesce(auth.jwt()->>'email', '')) not in
        ('mariame@ryamchouu.com', 'tunde@ryamchouu.com', 'gamesandconnectgh@gmail.com') then
        raise exception 'Sign in with a Games & Connect admin account.';
    end if;

    case action
        when 'library' then
            return jsonb_build_object(
                'quizzes', coalesce((select jsonb_agg(to_jsonb(q) - 'owner_id' order by updated_at desc)
                    from live_quiz.quizzes as q where owner_id = host_id), '[]'::jsonb),
                'rooms', coalesce((select jsonb_agg(to_jsonb(recent) order by created_at desc)
                    from (select code, title, mode, phase, created_at from live_quiz.rooms
                        where owner_id = host_id and (phase = 'finished' or created_at > now() - interval '12 hours')
                        order by created_at desc limit 20) as recent), '[]'::jsonb)
            );
        when 'save' then
            if coalesce(length(title_input), 0) not between 1 and 100
                or coalesce(mode_input, '') not in ('team', 'individual')
                or jsonb_typeof(questions_input) is distinct from 'array' then
                raise exception 'Enter a quiz title, format and questions.';
            end if;
            if jsonb_array_length(questions_input) not between 1 and 100 then
                raise exception 'Add between 1 and 100 questions.';
            end if;
            for question in select value from jsonb_array_elements(questions_input) loop
                if coalesce(length(btrim(question->>'prompt')), 0) not between 1 and 280
                    or jsonb_typeof(question->'options') is distinct from 'array'
                    or coalesce(question->>'correct', '') !~ '^[0-5]$'
                    or coalesce(question->>'seconds', '') !~ '^[0-9]{1,3}$' then
                    raise exception 'Every question needs a prompt, options, correct answer and timer.';
                end if;
                if jsonb_array_length(question->'options') not between 2 and 6
                    or (question->>'correct')::integer >= jsonb_array_length(question->'options')
                    or (question->>'seconds')::integer not between 5 and 120
                    or exists (select 1 from jsonb_array_elements(question->'options') as option(value)
                        where jsonb_typeof(value) <> 'string' or length(btrim(value #>> '{}')) not between 1 and 120) then
                    raise exception 'Check the question options and use a timer between 5 and 120 seconds.';
                end if;
            end loop;
            if mode_input = 'team' then
                if jsonb_typeof(teams_input) is distinct from 'array' then
                    raise exception 'Add team names.';
                end if;
                if jsonb_array_length(teams_input) not between 2 and 40 or exists (
                    select 1 from jsonb_array_elements(teams_input) as team(value)
                    where jsonb_typeof(value) <> 'string' or length(btrim(value #>> '{}')) not between 1 and 40
                ) then
                    raise exception 'Use 2 to 40 team names of up to 40 characters each.';
                end if;
                if (select count(distinct lower(btrim(name))) from jsonb_array_elements_text(teams_input) as team(name))
                    <> jsonb_array_length(teams_input) then
                    raise exception 'Use a different name for each team.';
                end if;
                select jsonb_agg(btrim(name) order by position) into teams_input
                from jsonb_array_elements_text(teams_input) with ordinality as team(name, position);
            else
                teams_input := '[]'::jsonb;
            end if;

            if quiz_id is null then
                insert into live_quiz.quizzes(owner_id, title, mode, teams, questions)
                values (host_id, title_input, mode_input, teams_input, questions_input)
                returning * into quiz;
            else
                update live_quiz.quizzes
                set title = title_input, mode = mode_input, teams = teams_input,
                    questions = questions_input, updated_at = now()
                where id = quiz_id and owner_id = host_id returning * into quiz;
                if not found then raise exception 'Quiz unavailable.'; end if;
            end if;
            return to_jsonb(quiz) - 'owner_id';
        when 'open' then
            select * into quiz from live_quiz.quizzes where id = quiz_id and owner_id = host_id;
            if not found then raise exception 'Quiz unavailable.'; end if;
            loop
                room_code := upper(left(gen_random_uuid()::text, 6));
                insert into live_quiz.rooms(code, owner_id, title, mode, teams, questions)
                values (room_code, host_id, quiz.title, quiz.mode, quiz.teams, quiz.questions)
                on conflict (code) do nothing returning * into room;
                exit when found;
            end loop;
            return live_quiz.snapshot(room, null, true);
        else
            if action not in ('state', 'advance', 'remove', 'end') then raise exception 'Unknown host action.'; end if;
    end case;

    room_code := upper(btrim(args->>'code'));
    if action = 'state' then
        select * into room from live_quiz.rooms where code = room_code and owner_id = host_id;
    else
        select * into room from live_quiz.rooms where code = room_code and owner_id = host_id for update;
    end if;
    if room.code is null or (room.phase <> 'finished' and room.created_at < now() - interval '12 hours') then
        raise exception 'Room unavailable.';
    end if;

    if action = 'remove' then
        if room.phase <> 'lobby' then raise exception 'Players can be removed while the lobby is open.'; end if;
        delete from live_quiz.entrants where code = room_code and name = args->>'name';
    elsif action = 'end' then
        update live_quiz.rooms set phase = 'finished', deadline = null
        where code = room_code returning * into room;
    elsif action = 'advance' then
        if args->>'phase' is distinct from room.phase or (args->>'number')::integer is distinct from room.question_number then
            raise exception 'The room has already moved on.';
        end if;
        if room.phase = 'lobby' and not exists (select 1 from live_quiz.entrants where code = room_code) then
            raise exception 'Wait for at least one player to join.';
        end if;

        if room.phase = 'question' then
            update live_quiz.rooms set phase = 'reveal' where code = room_code returning * into room;
        elsif room.phase = 'reveal' and room.question_number = jsonb_array_length(room.questions) then
            update live_quiz.rooms set phase = 'finished', deadline = null
            where code = room_code returning * into room;
        elsif room.phase in ('lobby', 'reveal') then
            question := room.questions -> room.question_number;
            update live_quiz.rooms set phase = 'question', question_number = question_number + 1,
                deadline = clock_timestamp() + make_interval(secs => (question->>'seconds')::integer)
            where code = room_code returning * into room;
        end if;
    end if;
    return live_quiz.snapshot(room, null, true);
end;
$$;

create function live_quiz.play(action text, args jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    room_code text := upper(btrim(args->>'code'));
    player_token uuid := (args->>'token')::uuid;
    player_name text := btrim(args->>'name');
    room live_quiz.rooms;
    player live_quiz.entrants;
    question jsonb;
    answer_choice integer;
    current_choice integer;
    received_at timestamptz := statement_timestamp();
begin
    if action = 'join' then
        select * into room from live_quiz.rooms where code = room_code for update;
    elsif action = 'answer' then
        select * into room from live_quiz.rooms where code = room_code for share;
    elsif action = 'state' then
        select * into room from live_quiz.rooms where code = room_code;
    else
        raise exception 'Unknown player action.';
    end if;
    if room.code is null or room.created_at < now() - interval '12 hours' then
        raise exception 'This game code is unavailable.';
    end if;

    if player_token is not null then
        select * into player from live_quiz.entrants where code = room_code and token = player_token;
    end if;

    if action = 'join' and player.id is null then
        if room.phase <> 'lobby' then raise exception 'This round has already started.'; end if;
        if player_token is null or coalesce(length(player_name), 0) not between 1 and 40 then
            raise exception 'Choose a name of up to 40 characters.';
        end if;
        if room.mode = 'team' and not (room.teams ? player_name) then
            raise exception 'Choose a team from the list.';
        end if;
        if exists (select 1 from live_quiz.entrants where code = room_code and lower(name) = lower(player_name)) then
            raise exception 'That name has already joined.';
        end if;
        if (select count(*) from live_quiz.entrants where code = room_code) >= 250 then
            raise exception 'The room is full.';
        end if;
        insert into live_quiz.entrants(code, name, token)
        values (room_code, player_name, player_token) returning * into player;
    elsif action = 'answer' then
        if player.id is null then raise exception 'Join the game to answer.'; end if;
        answer_choice := (args->>'choice')::integer;
        if (args->>'number')::integer is distinct from room.question_number then
            raise exception 'This question has closed.';
        end if;
        select choice into current_choice from live_quiz.answers
        where entrant_id = player.id and question_number = room.question_number;
        if found then return live_quiz.snapshot(room, player, false); end if;
        if room.phase <> 'question' or received_at >= room.deadline then
            raise exception 'This question has closed.';
        end if;
        question := room.questions -> (room.question_number - 1);
        if answer_choice is null or answer_choice < 0 or answer_choice >= jsonb_array_length(question->'options') then
            raise exception 'Choose an answer from the list.';
        end if;
        insert into live_quiz.answers(entrant_id, question_number, choice, points)
        values (player.id, room.question_number, answer_choice,
            case when answer_choice = (question->>'correct')::integer then 100 else 0 end)
        on conflict (entrant_id, question_number) do nothing;
    end if;
    return live_quiz.snapshot(room, player, false);
end;
$$;

create function public.live_quiz_host(action text, args jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$ select live_quiz.host(action, args) $$;

create function public.live_quiz_play(action text, args jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$ select live_quiz.play(action, args) $$;

revoke all on all functions in schema live_quiz from public, anon, authenticated;
revoke all on function public.live_quiz_host(text, jsonb), public.live_quiz_play(text, jsonb) from public, anon, authenticated;
grant execute on function live_quiz.host(text, jsonb), public.live_quiz_host(text, jsonb) to authenticated;
grant execute on function live_quiz.play(text, jsonb), public.live_quiz_play(text, jsonb) to anon, authenticated;
