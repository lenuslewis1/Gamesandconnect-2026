import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const event = 'roots-2026';
const users = {
  lead:'10000000-0000-4000-8000-000000000001',
  clerk:'10000000-0000-4000-8000-000000000002',
  judge:'10000000-0000-4000-8000-000000000003',
  technical:'10000000-0000-4000-8000-000000000004',
  viewer:'10000000-0000-4000-8000-000000000005',
  unrelated:'10000000-0000-4000-8000-000000000006',
  facilitator:'10000000-0000-4000-8000-000000000007',
};
const registration = '20000000-0000-4000-8000-000000000001';
const walkIn = '20000000-0000-4000-8000-000000000002';

test('Roots event migration connects the registration roster and enforces event operations and display permissions', async () => {
  const db = new PGlite();
  async function as(user) {
    await db.exec('reset role');
    await db.query("select set_config('request.user_id',$1,false)", [user ?? '']);
    await db.exec(user ? 'set role authenticated' : 'set role anon');
  }
  const snapshot = async (eventKey = event) => (await db.query('select public.event_ops_snapshot($1) as data',[eventKey])).rows[0].data;
  const save = (operation, payload, eventKey = event) => db.query('select public.event_ops_save($1,$2,$3)',[eventKey,operation,payload]);
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema private;
      create publication supabase_realtime;
      create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.user_id',true),'')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
      grant usage on schema auth to authenticated, anon;
    `);
    for (const [name,id] of Object.entries(users)) {
      await db.query('insert into auth.users values($1,$2,now())',[id,name === 'lead' ? 'gamesandconnectgh@gmail.com' : name+'@example.test']);
    }
    const folder = new URL('../supabase/migrations/',import.meta.url);
    for (const migration of ['20261129132224_key_roots_registrations.sql','20261205082937_event_control_centre.sql']) {
      await db.exec(await readFile(new URL(migration,folder),'utf8'));
    }

    await db.exec('begin');
    await db.exec(await readFile(new URL('20261206083528_roots_agreed_programme.sql',folder),'utf8'));
    await as(users.lead);
    const agreed = await snapshot();
    assert.equal(agreed.event.points_cap,80);
    assert.equal(agreed.activities.length,22);
    assert.match(agreed.activities[0].scheduled_start,/T14:30:00/);
    assert.equal(agreed.activities[3].title,'Late team allocation');
    assert.equal(agreed.activities[20].title,'Group photo and closing');
    assert.equal(agreed.items.filter(item => item.kind === 'charades').length,16);
    assert.equal(agreed.items.filter(item => item.kind === 'fixtures').length,5);
    assert.equal(agreed.items.filter(item => item.kind === 'awards').length,6);
    assert.ok(agreed.games.every(game => game.rules && game.equipment));
    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261208221150_roots_limbo_single_line.sql',folder),'utf8'));
    await as(users.lead);
    const limbo = (await snapshot()).games.find(game => game.id === 'limbo');
    assert.equal(limbo.representatives,0);
    assert.match(limbo.rules,/one long line.*lower the bar between turns/i);
    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261208211141_roots_pre_game_team_setup.sql',folder),'utf8'));
    await as(users.lead);
    const prepared = await snapshot();
    const setup = prepared.activities.find(row => row.title === 'Team Setup');
    const briefing = prepared.activities.find(row => row.title === 'Captain briefing');
    assert.equal(setup.game,null);
    assert.equal(setup.position+1,briefing.position);
    assert.ok(setup.position < prepared.activities.find(row => row.game === 'chants').position);
    assert.equal(Date.parse(setup.scheduled_end)-Date.parse(setup.scheduled_start),300_000);
    assert.equal(setup.scheduled_end,briefing.scheduled_start);
    await save('activity',{id:setup.id,command:'start'});
    await save('display',{id:setup.id,command:'activity'});
    const runningSetup = (await snapshot()).activities.find(row => row.id === setup.id);
    assert.equal(Date.parse(runningSetup.deadline)-Date.parse(runningSetup.started_at),300_000);
    assert.equal((await snapshot()).display.activity.id,setup.id);
    await save('activity',{id:setup.id,command:'pause'});
    assert.equal((await snapshot()).display.activity.status,'paused');
    await save('activity',{id:setup.id,command:'resume'});
    await save('activity',{id:setup.id,command:'complete'});
    assert.equal((await snapshot()).display.activity.status,'completed');
    assert.equal((await snapshot()).scores.length,0);
    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261209172817_restart_roots_team_setup_timer.sql',folder),'utf8'));
    const restartSetup = () => db.query('select public.event_ops_restart_team_setup($1,$2)',[event,{}]);
    await db.exec('savepoint replay_setup');
    await as(users.unrelated);
    await ballotRejects(restartSetup,/only an event lead/i);
    await as(users.lead);
    await save('activity',{id:briefing.id,command:'start'});
    await ballotRejects(restartSetup,/active activity first/i);
    assert.equal((await snapshot()).activities.find(row=>row.id===setup.id).status,'completed');
    await save('activity',{id:briefing.id,command:'complete'});
    await restartSetup();
    const replayed = await snapshot();
    const newSetup = replayed.activities.find(row=>row.id===setup.id);
    assert.equal(newSetup.status,'in_progress');
    assert.equal(Date.parse(newSetup.deadline)-Date.parse(newSetup.started_at),300_000);
    assert.equal(replayed.display.activity.id,setup.id);
    assert.equal(replayed.scores.length,0);
    await db.exec('rollback to replay_setup; release replay_setup');
    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261206211936_roots_charades_prompt_bank.sql',folder),'utf8'));
    await as(users.lead);
    const prompts = (await snapshot()).items.filter(item => item.kind === 'charades');
    assert.equal(prompts.length,60);
    for (const industry of ['Hospitality','Architecture']) {
      for (const difficulty of ['Easy','Intermediate','Challenging']) {
        assert.equal(prompts.filter(prompt => prompt.details === industry + ' · ' + difficulty).length,10);
      }
    }
    assert.ok(prompts.some(prompt => prompt.title === "Reviewing a contractor's work"));
    assert.ok(!prompts.some(prompt => prompt.title === 'Mixing concrete'));
    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261206221154_roots_charades_general_words.sql',folder),'utf8'));
    await as(users.lead);
    const allPrompts = (await snapshot()).items.filter(item => item.kind === 'charades');
    const general = allPrompts.filter(item => item.details.startsWith('General words · '))
      .sort((a,b) => a.details.localeCompare(b.details));
    assert.equal(allPrompts.length,127);
    assert.equal(general.length,67);
    assert.deepEqual(general.slice(0,3).map(item => item.title),['cry','old','pay']);
    assert.equal(general.at(-1).title,'brush your teeth');
    assert.equal(general.filter(item => item.title === 'honk').length,2);
    assert.equal(general.filter(item => item.title === 'curtain').length,2);

    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261207123958_event_fixture_ballots.sql',folder),'utf8'));
    const viewBallot = async () => (await db.query(
      'select public.event_ops_fixture_ballot($1,$2) as draw',[event,'tug'])).rows[0].draw;
    const changeBallot = async (action, payload) => (await db.query(
      'select public.event_ops_change_fixture_ballot($1,$2,$3,$4) as draw',[event,'tug',action,payload])).rows[0].draw;
    async function ballotRejects(run, pattern) {
      await db.exec('savepoint ballot_validation');
      await assert.rejects(run(),pattern);
      await db.exec('rollback to ballot_validation; release ballot_validation');
    }
    await as(users.unrelated);
    await ballotRejects(viewBallot,/cannot view/i);
    await ballotRejects(() => changeBallot('publish_round',{revision:0,teams:[]}),/only an event lead or judge/i);
    await as(users.lead);
    assert.deepEqual(await viewBallot(),{revision:0,rounds:[]});
    await ballotRejects(() => changeBallot('publish_round',{revision:0,teams:[1,1,3,4,5,6,7,8,9,10]}),/every eligible team once/i);
    let draw = await changeBallot('publish_round',{revision:0,teams:[10,1,9,2,8,3,7,4,6,5]});
    assert.equal(draw.rounds[0].length,5);
    assert.deepEqual(draw.rounds[0][0],{first:10,second:1,winner:null});
    await ballotRejects(() => changeBallot('publish_round',{revision:1,teams:[10,9,8,7,6]}),/every winner/i);
    await ballotRejects(() => changeBallot('record_winner',{revision:1,match:0,winner:9}),/one of the two teams/i);
    for (const [match,winner] of [10,9,8,7,6].entries()) {
      draw = await changeBallot('record_winner',{revision:draw.revision,match,winner});
    }
    await ballotRejects(() => changeBallot('publish_round',{revision:1,teams:[10,9,8,7,6]}),/another operator/i);
    draw = await changeBallot('publish_round',{revision:draw.revision,teams:[6,7,9,10,8]});
    assert.deepEqual(draw.rounds[1][2],{first:8,second:null,winner:8});
    assert.deepEqual(await viewBallot(),draw);

    await db.exec('savepoint second_chance_draw');
    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261208222439_fixture_second_chance_draw.sql',folder),'utf8'));
    const changeJenga = async (action,payload) => (await db.query(
      'select public.event_ops_change_fixture_ballot($1,$2,$3,$4) as draw',[event,'jenga',action,payload])).rows[0].draw;
    await as(users.lead);
    let jengaBracket = await changeJenga('publish_round',{revision:0,teams:[1,2,3,4,5,6,7,8,9,10]});
    const changeJengaRound = async (action,payload) => {
      jengaBracket = await changeJenga(action,{revision:jengaBracket.revision,...payload});
    };
    await ballotRejects(() => changeJengaRound('record_returning_team',{team:2}),/not waiting/i);
    for (const [match,winner] of [1,3,5,7,9].entries()) await changeJengaRound('record_winner',{match,winner});
    await ballotRejects(() => changeJengaRound('publish_round',{teams:[1,3,5,7,9]}),/losing teams first/i);
    await ballotRejects(() => changeJengaRound('record_returning_team',{team:3}),/teams that lost/i);
    await as(users.technical);
    await ballotRejects(() => changeJengaRound('record_returning_team',{team:2}),/event lead or judge/i);
    await as(users.lead);
    const revisionBeforeDraw = jengaBracket.revision;
    await changeJengaRound('record_returning_team',{team:2});
    assert.equal(jengaBracket.rounds[0][0].returning_team,2);
    await ballotRejects(() => changeJenga('record_returning_team',{revision:revisionBeforeDraw,team:4}),/another operator/i);
    await ballotRejects(() => changeJengaRound('record_returning_team',{team:4}),/not waiting/i);
    await changeJengaRound('record_winner',{match:0,winner:2});
    assert.equal(jengaBracket.rounds[0][0].returning_team,undefined);
    await changeJengaRound('record_returning_team',{team:1});
    await changeJengaRound('publish_round',{teams:[1,2,3,5,7,9]});
    assert.equal(jengaBracket.rounds[1].length,3);
    for (const [match,winner] of [1,3,7].entries()) await changeJengaRound('record_winner',{match,winner});
    await ballotRejects(() => changeJengaRound('record_returning_team',{team:10}),/teams that lost/i);
    await changeJengaRound('record_returning_team',{team:5});
    assert.equal(jengaBracket.rounds[1][1].returning_team,5);
    await changeJengaRound('publish_round',{teams:[1,3,5,7]});
    for (const [match,winner] of [1,5].entries()) await changeJengaRound('record_winner',{match,winner});
    await ballotRejects(() => changeJengaRound('record_returning_team',{team:3}),/not waiting/i);
    await changeJengaRound('publish_round',{teams:[1,5]});
    assert.deepEqual(jengaBracket.rounds[3],[{first:1,second:5,winner:null}]);
    await db.exec('rollback to second_chance_draw; release second_chance_draw');

    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261208221617_roots_fitness_knockout.sql',folder),'utf8'));
    await db.exec('savepoint fitness_knockout');
    const alternate = '20000000-0000-4000-8000-000000000003';
    for (const [person,team] of [[registration,1],[walkIn,2],[alternate,1]]) {
      await db.query("insert into event_ops.people(event_id,id,full_name,organisation,department,team) values($1,$2,'Fitness Volunteer','Test','Test',$3)",
        [event,person,team]);
    }
    const fitnessDraw = async station => (await db.query(
      'select public.event_ops_fitness_ballot($1,$2) as draw',[event,station])).rows[0].draw;
    const fitnessChange = async (station, operation, payload) => (await db.query(
      'select public.event_ops_change_fitness_ballot($1,$2,$3,$4) as draw',[event,station,operation,payload])).rows[0].draw;
    await as(users.lead);
    assert.deepEqual(await viewBallot(),draw);
    assert.match((await snapshot()).games.find(game => game.id === 'fitness').rules,/both nominees start together/i);
    await ballotRejects(() => fitnessDraw('sit-ups'),/select a Roots Fitness exercise/i);
    await ballotRejects(() => fitnessChange('push-ups','set_nominee',{revision:0,team:1,person:walkIn}),/from this team/i);
    let fitness = await fitnessChange('push-ups','set_nominee',{revision:0,team:1,person:registration});
    assert.equal(fitness.nominees[1],registration);
    await ballotRejects(() => fitnessChange('squats','set_nominee',{revision:0,team:1,person:registration}),/different volunteer/i);
    await fitnessChange('squats','set_nominee',{revision:0,team:1,person:alternate});
    fitness = await fitnessChange('push-ups','publish_round',{revision:fitness.revision,teams:[1,2,3,4,5,6,7,8,9,10]});
    await save('staff',{user_id:users.judge,name:'Fitness judge',role:'judge'});
    await as(users.judge);
    assert.equal((await fitnessDraw('push-ups')).nominees,undefined);
    await ballotRejects(() => fitnessChange('plank','set_nominee',{revision:0,team:2,person:walkIn}),/only an event lead/i);
    for (const [match,winner] of [1,3,5,7,9].entries()) {
      fitness = await fitnessChange('push-ups','record_winner',{revision:fitness.revision,match,winner});
    }
    await ballotRejects(() => fitnessChange('push-ups','publish_round',{revision:fitness.revision,teams:[1,2,5,7,9]}),/every eligible team once/i);
    fitness = await fitnessChange('push-ups','publish_round',{revision:fitness.revision,teams:[1,3,5,7,9]});
    assert.deepEqual(fitness.rounds[1],[{first:1,second:3,winner:null},{first:5,second:7,winner:null},{first:9,second:null,winner:9}]);
    await as(users.lead);
    await ballotRejects(() => fitnessChange('push-ups','set_nominee',{revision:fitness.revision,team:1,person:alternate}),/already competed/i);
    for (const [match,winner] of [1,5].entries()) {
      fitness = await fitnessChange('push-ups','record_winner',{revision:fitness.revision,match,winner});
    }
    fitness = await fitnessChange('push-ups','publish_round',{revision:fitness.revision,teams:[1,5,9]});
    fitness = await fitnessChange('push-ups','record_winner',{revision:fitness.revision,match:0,winner:1});
    fitness = await fitnessChange('push-ups','publish_round',{revision:fitness.revision,teams:[1,9]});
    fitness = await fitnessChange('push-ups','record_winner',{revision:fitness.revision,match:0,winner:1});
    assert.deepEqual(fitness.rounds.at(-1),[{first:1,second:9,winner:1}]);
    assert.equal((await fitnessDraw('squats')).nominees[1],alternate);
    assert.deepEqual((await fitnessDraw('squats')).rounds,[]);
    assert.deepEqual(await fitnessDraw('plank'),{revision:0,rounds:[]});
    await db.exec('rollback to fitness_knockout; release fitness_knockout');

    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261207152020_roots_automatic_game_points.sql',folder),'utf8'));
    await db.exec(await readFile(new URL('20261208132553_auto_complete_roots_activities_on_final_result.sql',folder),'utf8'));
    await as(users.lead);
    const submit = (game,team,raw) => save('submit_score',{game,team,raw:String(raw)});
    const gameScores = async game => (await snapshot()).scores.filter(score => score.game === game).sort((a,b) => a.team-b.team);
    const getActivity = async game => (await snapshot()).activities.find(row => row.game === game);
    const activity = async (game,command) => save('activity',{id:(await getActivity(game)).id,command});
    const points = async game => (await gameScores(game)).map(score => score.points);

    await submit('chants',1,8);
    await activity('chants','start');
    assert.deepEqual(await points('chants'),[null]);
    await activity('chants','complete');
    await submit('chants',2,11);
    assert.deepEqual(await points('chants'),[8,null]);
    await submit('chants',2,0);
    assert.deepEqual(await points('chants'),[8,0]);

    await save('display',{command:'leaderboard'});
    await activity('charades','start');
    for (let team=1;team<=9;team++) await submit('charades',team,`${team < 3 ? 12 : 12-team} correct`);
    assert.equal((await getActivity('charades')).status,'in_progress');
    assert.ok((await points('charades')).every(value => value === null));
    await submit('charades',10,'2 correct');
    assert.ok((await points('charades')).every(value => value === null));
    assert.equal((await getActivity('charades')).status,'in_progress');
    await submit('charades',1,'12 correct / 2');
    await submit('charades',2,'12 / 1');
    assert.deepEqual(await points('charades'),[9,10,8,7,6,5,4,3,2,1]);
    assert.equal((await getActivity('charades')).status,'completed');
    assert.equal((await snapshot()).display.leaderboard[0].points,17);

    for (const game of ['jenga','limbo','kahoot','reaction','fitness','tug']) {
      if (game === 'jenga') {
        await activity(game,'start');
        await activity(game,'pause');
        await save('display',{command:'activity',id:(await getActivity(game)).id});
      }
      for (let team=1;team<=10;team++) await submit(game,team,game === 'fitness' ? `1 + 1 + ${team}` : team);
      const finished = await getActivity(game);
      assert.equal(finished.status,'completed');
      assert.ok(finished.ended_at);
      assert.equal(finished.deadline,null);
      assert.equal(finished.paused_seconds,null);
      if (game === 'jenga') assert.equal((await snapshot()).display.activity.status,'completed');
      const expected = [1,2,3,4,5,6,7,8,9,10];
      assert.deepEqual(await points(game),['fitness','tug'].includes(game) ? expected.reverse() : expected);
    }
    assert.equal((await snapshot()).audit.filter(row => row.action === 'auto_award_points').length,9);

    await db.exec('reset role');
    const resetMigration = '20261208212135_event_score_resets.sql';
    await db.exec(await readFile(new URL(resetMigration,folder),'utf8'));
    const resetScores = payload => db.query('select public.event_ops_reset_scores($1,$2)',[event,payload]);
    const expectedScores = scores => scores.map(({game,team,updated_at}) => ({game,team,updated_at}));
    await as(users.lead);
    const drawScore = (await gameScores('jenga')).find(score => score.team === 1);
    const singleReset = {scope:'score',game:'jenga',team:1,expected:expectedScores([drawScore])};
    await as(null);
    await ballotRejects(() => resetScores(singleReset),/permission denied/);
    await as(users.judge);
    await ballotRejects(() => resetScores(singleReset),/only an event lead/i);
    await as(users.lead);
    await ballotRejects(() => resetScores({...singleReset,expected:[]}),/scores changed/i);
    await resetScores(singleReset);
    assert.equal((await gameScores('jenga')).length,9);
    assert.ok((await points('jenga')).every(value => value === null));
    assert.equal((await getActivity('jenga')).status,'completed');
    assert.equal((await snapshot()).display.activity.status,'completed');
    await submit('jenga',1,11);
    assert.deepEqual(await points('jenga'),[10,1,2,3,4,5,6,7,8,9]);

    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261208110421_charades_live_display.sql',folder),'utf8'));
    const projectionKey = '31000000-0000-4000-8000-000000000001';
    const project = async (command,sequence,payload = {}) => (await db.query(
      'select public.event_ops_project_charades($1,$2,$3,$4,$5) as accepted',[event,command,projectionKey,sequence,payload])).rows[0].accepted;
    const screen = async () => (await db.query('select snapshot from public.event_ops_display where event_id=$1',[event])).rows[0]?.snapshot;
    await as(users.lead);
    await save('staff',{user_id:users.technical,name:'Technical test',role:'technical'});
    await as(users.facilitator);
    await ballotRejects(() => project('show',0,{state:'ready'}),/event lead or technical coordinator/);
    await as(users.technical);
    assert.equal(await project('show',0,{state:'ready'}),true);
    const playing = {state:'playing',team:1,correct:0,card_id:general[0].id,deadline:new Date(Date.now()+60_000).toISOString()};
    assert.equal(await project('update',1,playing),true);
    await as(null);
    assert.deepEqual((await screen()).charades,{state:'playing',team:'Red',prompt:general[0].title,correct:0,deadline:(await screen()).charades.deadline});
    assert.ok(!JSON.stringify(await screen()).includes(projectionKey));
    await ballotRejects(() => project('hide',2),/permission denied/);
    await as(users.technical);
    await project('update',3,{...playing,correct:1,card_id:general[1].id});
    await project('update',2,playing);
    assert.equal((await screen()).charades.prompt,general[1].title);
    await project('update',4,{state:'finished',team:1,correct:2});
    assert.deepEqual((await screen()).charades,{state:'finished',team:'Red',correct:2});
    await save('display',{command:'announcement',message:'Back in five minutes'});
    assert.equal(await project('update',5,playing),false);
    assert.equal(await project('hide',6),false);
    assert.equal((await screen()).announcement,'Back in five minutes');
    await project('show',7,{state:'ready'});
    assert.equal(await project('hide',8),true);
    assert.equal((await screen()).mode,'idle');
    assert.equal((await screen()).charades,undefined);

    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261208210108_event_game_display_stages.sql',folder),'utf8'));
    await as(users.lead);
    const chantsActivity = await getActivity('chants');
    const gameSession = '31000000-0000-4000-8000-000000000002';
    const projectGame = async (sequence,frame,activity = chantsActivity.id,session = gameSession) => (await db.query(
      'select public.event_ops_project_game($1,$2,$3,$4,$5) as accepted',[event,activity,session,sequence,frame])).rows[0].accepted;
    await as(users.judge);
    await ballotRejects(() => projectGame(0,{heading:'Rules and scoring'}),/event lead or technical coordinator/);
    await as(users.technical);
    assert.equal(await projectGame(1,{heading:'Preparation'}),false);
    assert.equal(await projectGame(0,{heading:'Rules and scoring',operatorNote:'Private note'}),true);
    assert.equal(await projectGame(2,{heading:'Presentation order',lines:['1. Red']}),true);
    assert.equal(await projectGame(1,{heading:'Preparation',seconds:300}),true);
    await as(null);
    assert.deepEqual((await screen()).stage,{heading:'Presentation order',lines:['1. Red']});
    assert.ok(!JSON.stringify(await screen()).includes(gameSession));
    await ballotRejects(() => projectGame(3,{heading:'Unexpected'}),/permission denied/);
    await as(users.lead);
    assert.equal(await projectGame(3,{heading:'Unexpected'}),false);
    await save('display',{command:'activity',id:chantsActivity.id});
    await as(users.technical);
    assert.equal(await projectGame(3,{heading:'Unexpected'}),false);
    assert.equal((await screen()).stage,undefined);
    assert.equal(await projectGame(0,{heading:'Preparation',seconds:300}),true);
    await ballotRejects(() => projectGame(1,{heading:'Unsafe lines',lines:[{}]}),/Invalid display lines/);
    assert.equal(await projectGame(1,{heading:'Presentation order',wheel:{rotation:1440,drawn:[1,2]}}),true);
    assert.deepEqual((await screen()).stage.wheel.teams[0],{name:'Red',colour:'#C53B49',dimmed:true});
    assert.equal((await screen()).stage.wheel.teams[1].dimmed,false);
    assert.equal((await screen()).stage.wheel.rotation,1440);
    const charadesActivity = await getActivity('charades');
    const promptFrame = {heading:'Round finished',prompt_id:general[0].id,deadline:playing.deadline};
    await ballotRejects(() => projectGame(2,promptFrame),/Invalid Charades prompt stage/);
    assert.equal(await projectGame(0,{heading:'Rules and scoring'},charadesActivity.id),true);
    assert.equal(await projectGame(1,promptFrame,charadesActivity.id),true);
    assert.equal((await screen()).stage.prompt,general[0].title);
    assert.ok(!JSON.stringify(await screen()).includes(general[0].id));
    const expiredDeadline = (await db.query("select (now() - interval '1 second')::text as deadline")).rows[0].deadline;
    assert.equal(await projectGame(2,{...promptFrame,deadline:expiredDeadline},charadesActivity.id),true);
    assert.equal((await screen()).stage.prompt,undefined);
    assert.equal(await projectGame(3,null,charadesActivity.id),true);
    assert.equal(await screen(),undefined);
    await project('show',0,{state:'ready'});
    assert.equal(await projectGame(1,{heading:'Unexpected'}),false);
    assert.equal((await screen()).mode,'charades');

    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261208221050_allow_game_team_wheel_projection.sql',folder),'utf8'));
    await as(users.technical);
    const wheelFrame = {heading:'Draw a team',wheel:{rotation:1440,drawn:[1,2]}};
    for (const game of ['jenga','charades','kahoot','fitness','tug','reaction']) {
      const {id} = await getActivity(game);
      assert.equal(await projectGame(0,wheelFrame,id),true);
      assert.deepEqual((await screen()).stage.wheel.teams.slice(0,3).map(team => team.dimmed),[true,true,false]);
      assert.equal(await projectGame(1,{heading:'Ready to play',team:'Green'},id),true);
      assert.equal((await screen()).stage.wheel,undefined);
    }
    const limboActivity = await getActivity('limbo');
    await ballotRejects(() => projectGame(0,wheelFrame,limboActivity.id),/Invalid team wheel/);

    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261209060643_project_only_eligible_wheel_teams.sql',folder),'utf8'));
    await as(users.technical);
    const subsetFrame = {heading:'Draw a team',wheel:{rotation:1620,eligible:[4,2]}};
    const eligibleTeams = agreed.teams.filter(team => team.number === 2 || team.number === 4)
      .map(({name,colour}) => ({name,colour}));
    for (const game of ['chants','fitness','tug']) {
      const {id} = await getActivity(game);
      assert.equal(await projectGame(0,subsetFrame,id),true);
      assert.deepEqual((await screen()).stage.wheel,{rotation:1620,teams:eligibleTeams});
      await ballotRejects(() => projectGame(1,{...subsetFrame,wheel:{rotation:1620,eligible:[2,2]}},id),/distinct teams/i);
      await ballotRejects(() => projectGame(1,{...subsetFrame,wheel:{rotation:1620,eligible:[2,999]}},id),/distinct teams/i);
      assert.equal(await projectGame(1,wheelFrame,id),true);
      assert.equal((await screen()).stage.wheel.teams.length,10);
    }
    await db.exec('rollback');

    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261213131607_reusable_event_management.sql',folder),'utf8'));
    await as(null);
    await db.query(`insert into public.key_roots_registrations(id,full_name,organisation,department,phone,email,accessibility,attendance,acknowledged)
      values($1,'Ama Test','Roots Hospitality International','Rooms','0200000000','ama@example.test','Private note','Yes',true)`,[registration]);
    await assert.rejects(snapshot(), /permission denied/);
    await assert.rejects(db.exec('select * from public.key_roots_registrations'), /permission denied/);
    assert.equal((await db.query('select * from public.event_ops_display')).rows.length,0);
    await as(users.unrelated);
    await assert.rejects(snapshot(), /do not have access/i);

    await as(users.lead);
    assert.equal((await snapshot()).activities.length,21);
    assert.equal((await snapshot()).teams.length,10);
    for (const [name,role] of [['clerk','check_in'],['judge','judge'],['technical','technical'],['viewer','viewer'],['facilitator','facilitator']]) {
      await save('staff',{ user_id: users[name], name, role });
    }
    assert.equal((await snapshot()).people[0].id,registration);
    assert.equal((await snapshot()).people[0].phone,undefined);
    assert.equal((await db.query('select public.event_ops_registration_details($1,$2) as result',[event,registration])).rows[0].result.phone,'0200000000');
    await save('allocate',{assignments:[{person:registration,team:1}]});
    await save('team',{team:1,name:'Red',colour:'#C53B49',captain:registration});
    await save('create_event',{ name:'Future Corporate Event',venue:'Accra',time_zone:'Africa/Accra',points_cap:70,starts_at:'2027-02-01T16:00',closes_at:'2027-02-01T21:00'},'future-event');
    assert.equal((await snapshot('future-event')).people.length,0);

    {
      await save('item',{kind:'equipment',title:'Projector',details:'Stage',done:true},'future-event');
      const setup = {source:event,name:'Annual retreat',venue:'Tema',time_zone:'Africa/Accra',points_cap:80,starts_at:'2027-03-04T10:00',closes_at:'2027-03-04T23:00'};
      await save('create_event',setup,'retreat');
      await save('create_event',{...setup,source:'future-event'},'equipment-copy');
      const checklist = (await snapshot('equipment-copy')).items;
      assert.equal(checklist[0].title,'Projector');
      assert.equal(checklist[0].done,false);
      const copy = await snapshot('retreat');
      assert.equal(copy.activities.length,21);
      assert.ok(copy.activities.every(a => a.status==='upcoming' && !a.started_at && !a.facilitator));
      assert.equal(copy.teams.length,10);
      assert.equal(copy.teams[0].captain,null);
      assert.equal(copy.people.length+copy.scores.length+copy.staff.length,0);
      await save('create_event',{...setup,competition:false},'conference');
      const plain = await snapshot('conference');
      assert.equal(plain.event.competition,false);
      assert.equal(plain.games.length+plain.teams.length,0);
      assert.ok(plain.activities.length && plain.activities.every(a=>!a.game));
      const guest = {full_name:'Guest One',organisation:'Independent',person:walkIn};
      await save('register',guest,'conference');
      assert.equal((await snapshot('conference')).people[0].checked_at,null);
      await assert.rejects(save('register',guest,'conference'),/duplicate/i);
      await save('check_in',{person:walkIn},'conference');
      const checked = (await snapshot('conference')).people[0];
      assert.ok(checked.checked_at && !checked.walk_in);
      await as(users.viewer);
      assert.deepEqual((await db.query('select public.event_ops_list() as data')).rows[0].data.map(e=>e.id),[event]);
      await assert.rejects(save('register',guest),/access required/i);
    }
    assert.deepEqual(await snapshot(),{role:'viewer'});
    await assert.rejects(save('display',{command:'leaderboard'}), /do not have access/i);
    await as(users.clerk);
    assert.equal((await snapshot()).people[0].team,1);
    assert.equal((await snapshot()).games.length,0);
    await assert.rejects(snapshot('future-event'), /do not have access/i);
    await assert.rejects(db.query('select public.event_ops_registration_details($1,$2)',[event,registration]), /private registration details/i);
    await assert.rejects(save('assign',{person:registration,team:2}), /role cannot/i);
    await save('check_in',{person:registration});
    await assert.rejects(save('check_in',{person:registration}), /already checked in/i);
    await assert.rejects(save('walk_in',{person:walkIn,full_name:'Ama Test',organisation:'Roots Hospitality International',team:2}), /possible duplicate/i);
    await save('walk_in',{person:walkIn,full_name:'Kojo Test',organisation:'Other / Invited Guest',team:2});
    await save('walk_in',{person:walkIn,full_name:'Kojo Test',organisation:'Other / Invited Guest',team:2});
    assert.equal((await snapshot()).people.length,2);
    assert.equal((await snapshot()).people[0].checked_by,users.clerk);

    await as(users.facilitator);
    await assert.rejects(save('submit_score',{game:'jenga',team:1,raw:'12 blocks'}), /assigned to another/i);
    await as(users.lead);
    await save('game',{game:'fitness',name:'Corporate Fitness Challenge',description:'',objectives:'',rules:'',equipment:'',facilitator:users.facilitator,
      representatives:3,participation:'Volunteers only',voluntary:true,strenuous:true});
    await as(users.facilitator);
    await assert.rejects(save('representative',{game:'fitness',person:registration}), /voluntary participation/i);
    await save('representative',{game:'fitness',person:registration,opted_in:true});
    await save('submit_score',{game:'fitness',team:1,raw:'12 repetitions'});

    await as(users.judge);
    const version = async game => (await snapshot()).scores.find(score => score.team === 1 && score.game === game).updated_at;
    await save('review_score',{game:'fitness',team:1,command:'approve',points:50,updated_at:await version('fitness')});
    await save('submit_score',{game:'jenga',team:1,raw:'12 blocks'});
    const reviewVersion = await version('jenga');
    await assert.rejects(save('review_score',{game:'jenga',team:1,command:'approve',points:21,updated_at:reviewVersion}), /championship cap/i);
    await save('review_score',{game:'jenga',team:1,command:'approve',points:20,updated_at:reviewVersion});
    await assert.rejects(save('review_score',{game:'jenga',team:1,command:'approve',points:19,updated_at:reviewVersion}), /score changed/i);
    await assert.rejects(save('review_score',{game:'jenga',team:1,command:'approve',points:19,updated_at:await version('jenga')}), /reason/i);

    await as(users.lead);
    await save('display',{command:'final'});
    await as(null);
    const leaderboard = (await db.query('select snapshot from public.event_ops_display')).rows[0].snapshot;
    assert.equal(leaderboard.final,true);
    assert.equal(leaderboard.leaderboard[0].points,70);
    await as(users.lead);
    await save('undo_check_in',{person:registration});
    const opening = (await snapshot()).activities[0];
    const second = (await snapshot()).activities[1];
    await save('activity',{id:second.id,command:'up'});
    assert.equal((await snapshot()).activities[0].id,second.id);
    await save('activity',{command:'next'});
    await assert.rejects(save('activity',{id:opening.id,command:'start'}), /active activity first/i);
    await save('display',{command:'activity',id:second.id});

    await as(users.technical);
    await save('activity',{id:second.id,command:'pause'});
    await save('activity',{id:second.id,command:'extend',minutes:5});
    await assert.rejects(save('activity',{id:second.id,command:'complete'}), /timer controls/i);

    await as(null);
    const board = (await db.query('select snapshot from public.event_ops_display')).rows[0].snapshot;
    assert.equal(board.activity.status,'paused');
    assert.ok(board.activity.paused_seconds >= 1199);
    assert.equal(board.leaderboard,undefined);
    assert.ok(!JSON.stringify(board).includes('Ama Test'));
    await assert.rejects(db.exec("update public.event_ops_display set snapshot='{}'"), /permission denied/);
    await assert.rejects(db.exec('select * from event_ops.audit'), /permission denied/);

    await db.exec('reset role');
    for (const migration of ['20261207152020_roots_automatic_game_points.sql',
      '20261208132553_auto_complete_roots_activities_on_final_result.sql','20261208210013_score_sheet_manual_points.sql',resetMigration]) {
      await db.exec(await readFile(new URL(migration,folder),'utf8'));
    }
    const recordPoints = payload => db.query('select public.event_ops_record_score_points($1,$2)',[event,payload]);
    const entry = {game:'charades',team:2,points:6};
    await as(null);
    await assert.rejects(recordPoints(entry),/permission denied/i);
    await as(users.facilitator);
    await assert.rejects(recordPoints(entry),/only an event lead or judge/i);
    await as(users.lead);
    await save('display',{command:'leaderboard'});
    await as(users.judge);
    await assert.rejects(recordPoints({...entry,team:1,points:1}),/championship cap/i);
    await recordPoints(entry);
    const recorded = (await gameScores('charades'))[0];
    assert.equal(recorded.raw,'Manual points entry');
    assert.equal(recorded.status,'approved');
    assert.equal(recorded.points,6);
    assert.equal((await screen()).leaderboard.find(team => team.name==='Blue').points,6);
    await assert.rejects(recordPoints(entry),/score changed/i);
    await assert.rejects(recordPoints({...entry,points:0,updated_at:recorded.updated_at}),/reason/i);
    await recordPoints({...entry,points:0,updated_at:recorded.updated_at,note:'Score correction'});
    assert.equal((await gameScores('charades'))[0].points,0);
    assert.equal((await screen()).leaderboard.find(team => team.name==='Blue').points,0);
    await as(users.lead);
    await resetScores({scope:'game',game:'charades',expected:expectedScores(await gameScores('charades'))});
    assert.deepEqual(await gameScores('charades'),[]);
    const beforeReset = (await snapshot()).scores;
    assert.ok(beforeReset.length);
    await save('display',{command:'final'});
    await resetScores({scope:'event',expected:expectedScores(beforeReset)});
    assert.deepEqual((await snapshot()).scores,[]);
    assert.equal((await screen()).final,false);
    assert.ok((await screen()).leaderboard.every(team => team.points === 0));
    assert.equal((await snapshot()).audit.filter(row => row.action === 'reset_scores').length,2);

    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261208221304_roots_direct_game_points.sql',folder),'utf8'));
    await as(users.judge);
    await submit('charades',1,'7 correct');
    assert.deepEqual((await gameScores('charades')).map(score => [score.status,score.points]),[['approved',14]]);
    assert.equal((await screen()).leaderboard.find(team => team.name==='Red').points,14);
    assert.equal((await getActivity('charades')).status,'upcoming');
    await submit('charades',2,'7 correct');
    assert.deepEqual(await points('charades'),[14,14]);
    for (let team=3;team<=10;team++) await submit('charades',team,'0 correct');
    assert.equal((await getActivity('charades')).status,'completed');
    assert.deepEqual(await points('charades'),[14,14,0,0,0,0,0,0,0,0]);

    for (const [game,raw,expected] of [
      ['chants','9',9],['jenga','3 moves',6],['limbo','5 passes',10],
      ['kahoot','12 correct',24],['fitness','4 push-ups, 29 seconds plank, 3 squats',11],
      ['reaction','8 survival',8],
    ]) {
      await submit(game,3,raw);
      assert.deepEqual(await points(game),[expected]);
    }
    await submit('kahoot',4,'12000');
    assert.deepEqual(await points('kahoot'),[24,null]);
    await assert.rejects(submit('kahoot',5,'21 correct'),/between 0 and 20/i);
    await assert.rejects(submit('limbo',5,'-1 passes'),/whole number/i);
    await assert.rejects(submit('jenga',1,'100 moves'),/earns 200 points.*remaining/i);
    assert.equal((await gameScores('jenga')).some(score => score.team===1),false);
    await as(users.lead);
    const jenga = await gameScores('jenga');
    await submit('jenga',4,'2 moves');
    await resetScores({scope:'score',game:'jenga',team:4,expected:expectedScores((await gameScores('jenga')).filter(score=>score.team===4))});
    assert.deepEqual(await gameScores('jenga'),jenga);

    await db.exec('reset role');
    for (const migration of ['20261207123958_event_fixture_ballots.sql',
      '20261208221617_roots_fitness_knockout.sql','20261209055611_event_game_record_reset.sql']) {
      await db.exec(await readFile(new URL(migration,folder),'utf8'));
    }
    await db.exec(await readFile(new URL('20261213133342_event_game_selection.sql',folder),'utf8'));
    {
      await as(users.lead);
      const plan = (state,rows)=>({activities:state.activities,games:state.games,starts_at:state.event.starts_at,rows});
      const firstPlan = plan(await snapshot('future-event'),[
        {title:'Opening',minutes:10,gap:0},
        {title:'Charades',game:'charades',minutes:20,gap:5},
        {title:'Table Tennis',game:'table-tennis',minutes:15,gap:0},
      ]);
      await save('save_plan',firstPlan,'future-event');
      const planned = await snapshot('future-event');
      assert.deepEqual(planned.activities.map(a=>a.game),[null,'charades','table-tennis']);
      assert.equal(Date.parse(planned.activities[1].scheduled_start)-Date.parse(planned.event.starts_at),900000);
      assert.equal(planned.items.filter(i=>i.kind==='charades').length,30);
      await assert.rejects(save('save_plan',firstPlan,'future-event'),/event changed/i);
      const revised = plan(planned,[{...firstPlan.rows[1],id:planned.activities[1].id}]);
      await save('save_plan',revised,'future-event');
      const updated = await snapshot('future-event');
      assert.deepEqual(updated.games.map(g=>g.id),['charades']);
      assert.equal(updated.activities[0].id,planned.activities[1].id);
      await save('activity',{command:'start',id:updated.activities[0].id},'future-event');
      await assert.rejects(save('save_plan',plan(updated,[]),'future-event'),/live programme/i);
      await as(users.clerk);
      await assert.rejects(save('save_plan',firstPlan),/only event leads/i);
    }
    const resetGame = payload => db.query('select public.event_ops_reset_game($1,$2)',[event,payload]);
    await as(users.lead);
    await save('activity',{id:second.id,command:'complete'});
    await activity('tug','start');
    await submit('tug',1,'1');
    await save('display',{command:'activity',id:(await getActivity('tug')).id});
    const openingTugDraw = await changeBallot('publish_round',{revision:0,teams:[1,2,3,4,5,6,7,8,9,10]});
    const previousTugDraw = await changeBallot('record_winner',{revision:openingTugDraw.revision,match:0,winner:1});
    const resetTug = {game:'tug',expected:expectedScores(await gameScores('tug'))};
    await as(users.judge);
    await assert.rejects(resetGame(resetTug),/only an event lead/i);
    await as(users.lead);
    await assert.rejects(resetGame({...resetTug,expected:[]}),/scores changed/i);
    assert.deepEqual(await viewBallot(),previousTugDraw);
    await resetGame(resetTug);
    const resetDraw = await viewBallot();
    assert.deepEqual(resetDraw,{revision:previousTugDraw.revision+1,rounds:[]});
    assert.deepEqual(await gameScores('tug'),[]);
    const resetActivity = await getActivity('tug');
    assert.deepEqual([resetActivity.status,resetActivity.started_at,resetActivity.deadline],['upcoming',null,null]);
    assert.equal(await screen(),undefined);
    assert.deepEqual(await gameScores('jenga'),jenga);
    await assert.rejects(changeBallot('publish_round',{revision:previousTugDraw.revision,teams:[1,2,3,4,5,6,7,8,9,10]}),/another operator/i);
    const freshDraw = await changeBallot('publish_round',{revision:resetDraw.revision,teams:[1,2,3,4,5,6,7,8,9,10]});
    assert.equal(freshDraw.rounds.length,1);
    assert.ok(freshDraw.rounds[0].every(match => match.winner === null));

    const beforeFitnessDraw = await fitnessChange('push-ups','publish_round',{revision:0,teams:[1,2,3,4,5,6,7,8,9,10]});
    await resetGame({game:'fitness',expected:expectedScores(await gameScores('fitness'))});
    assert.equal((await fitnessDraw('push-ups')).revision,beforeFitnessDraw.revision+1);
    assert.deepEqual((await fitnessDraw('push-ups')).rounds,[]);
    assert.deepEqual(await viewBallot(),freshDraw);

    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261209061811_roots_jenga_survivor_scoring.sql',folder),'utf8'));
    const awardSurvivors = survivors =>
      db.query('select public.event_ops_award_jenga_survivors($1,$2)',[event,{survivors}]);
    const atNine = Array.from({length:10},(_,index) => ({team:index+1,remaining:index<3 ? 3 : 0}));
    await as(users.facilitator);
    await assert.rejects(awardSurvivors(atNine),/only an event lead or judge/i);
    await as(users.lead);
    await assert.rejects(awardSurvivors(atNine),/already has saved results/i);
    await resetGame({game:'jenga',expected:expectedScores(await gameScores('jenga'))});
    await assert.rejects(awardSurvivors(atNine.slice(0,-1)),/every team/i);
    await assert.rejects(awardSurvivors(atNine.map(row=>row.team===4 ? {...row,remaining:1} : row)),/fewer than 10/i);
    assert.deepEqual(await gameScores('jenga'),[]);
    await as(users.judge);
    await awardSurvivors(atNine);
    const awarded = await gameScores('jenga');
    assert.deepEqual(awarded.map(score=>[score.status,score.points,score.raw]),
      atNine.map(({remaining})=>['approved',remaining,`${remaining} remaining`]));
    assert.equal((await getActivity('jenga')).status,'upcoming');
    await assert.rejects(awardSurvivors(atNine),/already has saved results/i);

    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261209065157_roots_limbo_survivor_scoring.sql',folder),'utf8'));
    const awardLimboSurvivors = survivors =>
      db.query('select public.event_ops_award_limbo_survivors($1,$2)',[event,{survivors}]);
    const limboAtNine = atNine.map(row=>({...row,remaining:row.team===1 ? 5 : row.team===2 ? 4 : 0}));
    await as(users.lead);
    assert.match((await snapshot()).games.find(game=>game.id==='jenga').rules,/rank successful moves/i);
    await assert.rejects(awardSurvivors(atNine),/does not exist/i);
    assert.deepEqual(await gameScores('jenga'),awarded);
    const previousLimboScores = await gameScores('limbo');
    await assert.rejects(awardLimboSurvivors(limboAtNine),/already has saved results/i);
    assert.deepEqual(await gameScores('limbo'),previousLimboScores);
    await resetScores({scope:'game',game:'limbo',expected:expectedScores(previousLimboScores)});
    await assert.rejects(awardLimboSurvivors(limboAtNine.map(row=>row.team===3 ? {...row,remaining:1} : row)),/fewer than 10/i);
    await as(users.judge);
    await awardLimboSurvivors(limboAtNine);
    assert.deepEqual(await points('limbo'),[5,4,0,0,0,0,0,0,0,0]);
    assert.deepEqual(await gameScores('jenga'),awarded);
    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261209144316_roots_limbo_three_participants.sql',folder),'utf8'));
    await as(users.lead);
    const updatedLimbo = (await snapshot()).games.find(game=>game.id==='limbo');
    assert.equal(updatedLimbo.representatives,3);
    await resetScores({scope:'game',game:'limbo',expected:expectedScores(await gameScores('limbo'))});
    await assert.rejects(awardLimboSurvivors(limboAtNine),/count from 0 to 3/i);
    await awardLimboSurvivors(atNine.map(row=>({...row,remaining:row.team<=3 ? 3 : 0})));
    assert.deepEqual(await points('limbo'),[3,3,3,0,0,0,0,0,0,0]);
    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261209144925_roots_limbo_participation_pass_points.sql',folder),'utf8'));
    const recordLimbo = payload => db.query('select public.event_ops_record_limbo_points($1,$2)',[event,payload]);
    await as(users.lead);
    await resetScores({scope:'game',game:'limbo',expected:expectedScores(await gameScores('limbo'))});
    await recordLimbo({team:1,passes:0});
    assert.deepEqual(await points('limbo'),[3]);
    await assert.rejects(recordLimbo({team:1,passes:0}),/score changed/i);
    const initialLimbo = (await gameScores('limbo'))[0];
    await recordLimbo({team:1,passes:5,updated_at:initialLimbo.updated_at});
    assert.deepEqual(await points('limbo'),[8]);
    assert.equal((await gameScores('limbo'))[0].raw,'5 passes + 3 participation');
    await assert.rejects(recordLimbo({team:2,passes:-1}),/whole number/i);
    await as(users.facilitator);
    await assert.rejects(recordLimbo({team:2,passes:2}),/event lead or judge/i);
    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261209145241_jenga_two_tower_groups.sql',folder),'utf8'));
    await as(users.lead);
    await resetGame({game:'jenga',expected:expectedScores(await gameScores('jenga'))});
    let jengaGroups = (await db.query('select public.event_ops_fixture_ballot($1,$2) as data',[event,'jenga'])).rows[0].data;
    const changeGroups = async (operation,payload) => {
      const result = await db.query('select public.event_ops_change_jenga_groups($1,$2,$3) as data',
        [event,operation,{...payload,revision:jengaGroups.revision}]);
      jengaGroups=result.rows[0].data;
    };
    await assert.rejects(changeGroups('draw',{teams:[1,1,2,3,4,5,6,7,8,9]}),/ten teams once/i);
    await changeGroups('draw',{teams:[1,2,3,4,5,6,7,8,9,10]});
    assert.deepEqual(jengaGroups.rounds[0].groups,[[1,2,3,4,5],[6,7,8,9,10]]);
    await assert.rejects(changeGroups('group_winner',{group:0,team:6}),/tower group/i);
    await assert.rejects(changeGroups('final_winner',{team:1}),/both group winners/i);
    await changeGroups('group_winner',{group:0,team:2});
    await changeGroups('group_winner',{group:1,team:7});
    await changeGroups('final_winner',{team:7});
    assert.equal(jengaGroups.rounds[0].champion,7);
    assert.deepEqual(await points('jenga'),[2,5,2,2,2,2,10,2,2,2]);
    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261209152108_fitness_five_team_heats.sql',folder),'utf8'));
    await as(users.lead);
    await resetGame({game:'fitness',expected:expectedScores(await gameScores('fitness'))});
    for (const station of ['push-ups','squats','plank']) {
      let heat = (await db.query('select public.event_ops_fitness_ballot($1,$2) as data',[event,station])).rows[0].data;
      const changeHeat = async (operation,payload) => {
        heat=(await db.query('select public.event_ops_change_fitness_heats($1,$2,$3,$4) as data',
          [event,station,operation,{...payload,revision:heat.revision}])).rows[0].data;
      };
      await changeHeat('draw',{teams:[1,2,3,4,5,6,7,8,9,10]});
      assert.deepEqual(heat.rounds[0].groups,[[1,2,3,4,5],[6,7,8,9,10]]);
      await assert.rejects(changeHeat('group_winner',{group:0,team:8}),/heat/i);
      await assert.rejects(changeHeat('final_winner',{team:1}),/both group winners/i);
      await changeHeat('group_winner',{group:0,team:3});
      await changeHeat('group_winner',{group:1,team:8});
      await changeHeat('final_winner',{team:8});
      assert.equal(heat.rounds[0].champion,8);
    }
    assert.equal((await getActivity('jenga')).status,'completed');
    await assert.rejects(changeGroups('final_winner',{team:2}),/already recorded/i);
    assert.deepEqual(await points('jenga'),[2,5,2,2,2,2,10,2,2,2]);
    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261209152823_tug_win_points.sql',folder),'utf8'));
    await as(users.lead);
    await resetGame({game:'tug',expected:expectedScores(await gameScores('tug'))});
    let tugDraw=await viewBallot();
    tugDraw=await changeBallot('publish_round',{revision:tugDraw.revision,teams:[1,6,2,7,3,8,4,9,5,10]});
    tugDraw=await changeBallot('record_winner',{revision:tugDraw.revision,match:0,winner:1});
    assert.deepEqual(await points('tug'),[5,0,0,0,0,0,0,0,0,0]);
    tugDraw=await changeBallot('record_winner',{revision:tugDraw.revision,match:0,winner:1});
    assert.deepEqual(await points('tug'),[5,0,0,0,0,0,0,0,0,0]);
    tugDraw=await changeBallot('record_winner',{revision:tugDraw.revision,match:0,winner:6});
    assert.deepEqual(await points('tug'),[0,0,0,0,0,5,0,0,0,0]);
    await resetGame({game:'tug',expected:expectedScores(await gameScores('tug'))});
    assert.deepEqual(await gameScores('tug'),[]);

    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261209163927_event_team_seating_projection.sql',folder),'utf8'));
    const publishSeating = team => db.query('select public.event_ops_publish_seating($1,$2)',[event,{team}]);
    await as(users.judge);
    await assert.rejects(publishSeating(1),/only an event lead or technical coordinator/i);
    await as(users.technical);
    await assert.rejects(publishSeating(101),/select a team/i);
    await publishSeating(2);
    await as(users.lead);
    await publishSeating(1);
    await as(null);
    await assert.rejects(publishSeating(2),/permission denied/i);
    const seating = await screen();
    assert.equal(seating.mode,'seating');
    assert.deepEqual(seating.seating,{number:1,name:'Red',colour:'#C53B49'});
    assert.ok(!JSON.stringify(seating).includes('Ama Test'));
    await as(users.lead);
    await save('display',{command:'announcement',message:'Please take your seats'});
    assert.equal((await screen()).mode,'announcement');
    await db.exec('reset role');
    await db.exec(await readFile(new URL('20261209175730_event_rules_projection.sql',folder),'utf8'));
    const publishRules = rule => db.query('select public.event_ops_publish_rules($1,$2)',[event,{rule}]);
    await as(users.judge);
    await assert.rejects(publishRules('general'),/event lead or technical/i);
    await as(users.lead);
    await assert.rejects(publishRules('unknown'),/select the event rules/i);
    await publishRules('general');
    await as(null);
    assert.equal((await screen()).mode,'rules');
    assert.equal((await screen()).rules,'general');
    await assert.rejects(publishRules('jenga'),/permission denied/i);
  } finally { await db.close(); }
});
