import { useEffect, useState, type ReactNode } from 'react';
import { useConfirm } from './ConfirmDialog';
import { canSubmitGameScore } from './Games';
import { useGameStage } from './GameProjection';
import { duration, rootEvent, rootsResultHint, type Game, type Save, type Snapshot, type Team } from './model';
import { Field, Form, Panel, TeamName, TextField } from './ui';

const gameInstructions: Record<string, string> = {
  jenga: 'Choose a tower. Run a 15-second turn for each attempted move and tally successful moves.',
  limbo: 'Record each volunteer’s successful passes. Mark volunteers out when they stop competing.',
  kahoot: 'Run the quiz in Kahoot. Use the timer for the quiz and record the team’s final score here.',
  fitness: 'Run the three stations. Enter each official station rank after all teams have competed.',
  tug: 'Use the ballot to run the knockout. Enter each team’s official finishing place after the final.',
  reaction: 'Call the displayed colour. Mark players who react incorrectly as out, then record the survivors before drawing the next colour.',
};

type Round = { team: Team; result: string | null; saved: boolean };
type ReviewResult = (raw: string) => void;

export function GameRound({ data, game, save, userId, drawnTeam, onTurnFinished, nextLabel = 'Next team', showQuizTimer = true }: {
  data: Snapshot; game: Game; save: Save; userId: string; drawnTeam?: Team; onTurnFinished?: () => void; nextLabel?: string; showQuizTimer?: boolean;
}) {
  const confirm = useConfirm();
  const [teamNumber, setTeamNumber] = useState('');
  const [round, setRound] = useState<Round | null>(null);
  const team = drawnTeam ?? data.teams.find(item => String(item.number) === teamNumber);
  const canScore = canSubmitGameScore(data,game,userId);
  const scores = new Map(data.scores.filter(score => score.game === game.id).map(score => [score.team,score]));
  const existing = team && scores.get(team.number);
  const hint = rootsResultHint(data.event.id,game.id);
  const canUseTeam = team && (!canScore || existing?.status !== 'approved');
  const stageName = !round ? drawnTeam ? 'Ready to play' : 'Select team' : round.saved ? 'Result saved' : round.result !== null ? 'Review result' : 'In play';
  useGameStage('round',round ? {heading:stageName,team:round.team.name} : undefined);

  function open(result: string | null) {
    if (canUseTeam) setRound({team,result,saved:false});
  }
  function nextTeam() {
    if (onTurnFinished) return onTurnFinished();
    const next = data.teams.find(item => item.number !== team?.number && !scores.has(item.number));
    setTeamNumber(next ? String(next.number) : '');
    setRound(null);
  }

  return <Panel title={`Run ${game.name}`} fullscreen>
    <div className="ecc-game-stage">
      <header><strong>{round || drawnTeam ? <TeamName team={round?.team ?? drawnTeam} /> : game.name}</strong><span>{stageName}</span></header>
      {!round ? <>
        <p>{game.id === 'kahoot' && data.event.id === rootEvent ? 'Run the quiz in Kahoot and record each team’s correct answers.' :
          Object.hasOwn(gameInstructions,game.id) ? gameInstructions[game.id] : 'Select a team and record its result.'}</p>
        {!drawnTeam && <Field label="Playing team"><select value={teamNumber} onChange={event => setTeamNumber(event.target.value)}>
          <option value="">Choose a team</option>
          {data.teams.map(item => <option key={item.number} value={item.number} disabled={canScore && scores.get(item.number)?.status === 'approved'}>
            {item.name}{scores.get(item.number)?.status === 'approved' ? ' · Points awarded' : ''}
          </option>)}
        </select></Field>}
        {canScore && existing && <p>Saved result: {existing.raw}. {existing.status === 'approved' ? 'Points awarded.' : 'Saving again replaces the unapproved result.'}</p>}
        {!canScore && <p>Practice session. Official results can be saved by scoring staff or the assigned facilitator.</p>}
        <div className="ecc-actions">
          <button className="ecc-primary" type="button" disabled={!canUseTeam} onClick={() => open(null)}>Start {game.id === 'tug' ? 'result entry' : 'team round'}</button>
          {canScore && existing && <button type="button" disabled={!canUseTeam} onClick={() => open(existing.raw)}>Edit saved result</button>}
          {drawnTeam && !canUseTeam && <button type="button" onClick={nextTeam}>{nextLabel}</button>}
        </div>
      </> : round.saved ? <>
        <p role="status">{round.team.name}’s result is in the score sheet.</p>
        <div className="ecc-actions"><button type="button" className="ecc-primary" onClick={nextTeam}>{nextLabel}</button></div>
      </> : round.result !== null ? <>
        {canScore && scores.get(round.team.number)?.status !== 'approved' ? <Form label="Save to score sheet" onSave={async values => {
          const raw = values.raw.trim();
          if (!raw || !await save('submit_score',{game:game.id,team:round.team.number,raw})) return false;
          setRound({...round,result:raw,saved:true});
          return true;
        }}>
          <TextField label="Result for score sheet" name="raw" value={round.result} required maxLength={500} />
          {hint && <p>{hint}</p>}
        </Form> : <p role="status">{round.result}{canScore ? ' · Points already awarded' : ' · Practice result'}</p>}
        <div className="ecc-actions"><button type="button" onClick={async () => {
          if (canScore && scores.get(round.team.number)?.status !== 'approved' &&
            !await confirm({title:'Leave without saving?',description:'This team’s result has not been saved.',action:'Discard result',destructive:true})) return;
          nextTeam();
        }}>{drawnTeam ? nextLabel : 'Close result'}</button></div>
      </> : <>
        <RoundControls game={game} data={data} team={round.team} showQuizTimer={showQuizTimer} review={raw => setRound({...round,result:raw})} />
        <div className="ecc-actions"><button type="button" onClick={async () => {
          if (await confirm({title:'Discard this round?',description:'Any unsaved progress for this team will be lost.',action:'Discard round',destructive:true})) setRound(null);
        }}>Discard round</button></div>
      </>}
    </div>
  </Panel>;
}

function RoundControls({ game, data, team, review, showQuizTimer }: { game: Game; data: Snapshot; team: Team; review: ReviewResult; showQuizTimer: boolean }) {
  const reps = data.representatives.filter(item => item.game === game.id && item.team === team.number);
  const names = (count: number, label: string) => Array.from({length:count},(_,i) => {
    return data.people.find(item => item.id === reps[i]?.person)?.full_name ?? `${label} ${i+1}`;
  });
  switch (game.id) {
    case 'jenga': return <JengaRound review={review} />;
    case 'limbo': return <LimboRound players={names(3,'Volunteer')} review={review} />;
    case 'reaction': return <ReactionRound players={names(5,'Player')} review={review} />;
    case 'fitness': return <FitnessRound teamCount={data.teams.length} review={review} />;
    case 'kahoot': return <>{showQuizTimer && <RoundClock seconds={14*60} label="Quiz clock" />}
      {data.event.id === rootEvent ?
        <NumberResult label="Correct answers" min={0} max={20} review={value => review(`${value} correct`)} /> :
        <NumberResult label="Final Kahoot score" min={0} max={999999999} review={review} />}</>;
    case 'tug': return <NumberResult label="Official finishing place" min={1} max={data.teams.length} review={review} />;
    default: return <Form label="Review result" onSave={async values => { review(values.raw.trim()); return true; }}>
      <TextField label="Raw result" name="raw" required maxLength={500} />
    </Form>;
  }
}

function NumberResult({ label, min, max, review }: { label: string; min: number; max: number; review: ReviewResult }) {
  return <Form label="Review result" onSave={async values => { review(values.raw); return true; }}>
    <Field label={label}><input required type="number" name="raw" inputMode="numeric" min={min} max={max} /></Field>
  </Form>;
}

function RoundClock({ seconds, label, detail, onRecordElapsed, children }: {
  seconds: number; label: string; detail?: string; onRecordElapsed?: (seconds: number) => void; children?: ReactNode;
}) {
  const [deadline, setDeadline] = useState(0);
  const [remaining, setRemaining] = useState(seconds);
  const tick = () => Math.max(0,Math.ceil((deadline - Date.now())/1000));
  const started = deadline > 0;
  useGameStage('clock',{
    heading:label,detail,...(started ? {deadline:new Date(deadline).toISOString()} : {seconds:remaining}),
  });
  useEffect(() => {
    if (!deadline) return;
    const interval = window.setInterval(() => {
      const left = Math.max(0,Math.ceil((deadline - Date.now())/1000));
      setRemaining(left);
      if (!left) window.clearInterval(interval);
    },100);
    return () => window.clearInterval(interval);
  },[deadline]);
  return <div className="ecc-game-clock">
    <div><span>{label}</span><b role="timer" aria-label={label}>{duration(remaining)}</b></div>
    <div className="ecc-actions">
      <button type="button" onClick={() => { setRemaining(seconds); setDeadline(Date.now()+seconds*1000); }}>{started ? 'Restart clock' : 'Start clock'}</button>
      {onRecordElapsed && started && <button type="button" onClick={() => {
        const left = tick();
        onRecordElapsed(seconds-left);
        setDeadline(0);
        setRemaining(left);
      }}>Record elapsed time</button>}
      {children}
    </div>
  </div>;
}

export function JengaTurnTimer() {
  const [open, setOpen] = useState(false);
  return <Panel title="Jenga turn timer">
    <details onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Open turn timer</summary>
      {open && <JengaRound />}
    </details>
  </Panel>;
}

function JengaRound({ review }: { review?: ReviewResult }) {
  const [tower, setTower] = useState('1');
  const [moves, setMoves] = useState(0);
  const [turn, nextTurn] = useState(1);
  const finish = () => review?.(`${moves} ${moves === 1 ? 'move' : 'moves'}`);
  return <>
    <Field label="Tower"><select value={tower} onChange={event => setTower(event.target.value)}>
      <option value="1">Tower 1</option><option value="2">Tower 2</option>
    </select></Field>
    <div className="ecc-game-metric"><strong>{moves}</strong> successful moves</div>
    <RoundClock key={turn} seconds={15} label={`Turn ${turn}`} detail={`Tower ${tower} · ${moves} successful moves`}>
      <button type="button" className="ecc-primary" onClick={() => { setMoves(moves+1); nextTurn(turn+1); }}>Successful move</button>
      <button type="button" onClick={() => nextTurn(turn+1)}>End turn without a move</button>
    </RoundClock>
    <div className="ecc-actions">
      <button type="button" onClick={() => setMoves(Math.max(0,moves-1))} disabled={!moves}>Undo move</button>
      {review && <>
        <button type="button" onClick={finish}>Tower collapsed</button>
        <button type="button" onClick={finish}>Review result</button>
      </>}
    </div>
  </>;
}

function PlayerRows({ players, values, out, setOut, action }: {
  players: string[]; values?: number[]; out: boolean[]; setOut: (index: number) => void; action?: (index: number) => void;
}) {
  return <ul className="ecc-game-players">{players.map((name,i) => <li key={i}>
    <strong>{name}</strong>
    <span>{out[i] ? 'Out' : 'In play'}{values && ` · ${values[i]} passes`}</span>
    <div className="ecc-actions">
      {action && <button type="button" className="ecc-primary" disabled={out[i]} aria-label={`Count pass for ${name}`} onClick={() => action(i)}>Pass +1</button>}
      <button type="button" aria-label={out[i] ? `Restore ${name}` : `Mark ${name} out`} onClick={() => setOut(i)}>{out[i] ? 'Restore' : 'Mark out'}</button>
    </div>
  </li>)}</ul>;
}

const swapStatus = (statuses: boolean[], index: number) => statuses.map((out,i) => i === index ? !out : out);

function LimboRound({ players, review }: { players: string[]; review: ReviewResult }) {
  const [passes, setPasses] = useState(players.map(() => 0));
  const [out, setOut] = useState(players.map(() => false));
  const [lastPasses, setLastPasses] = useState<number[]>([]);
  const total = passes.reduce((sum,value) => sum+value,0);
  useGameStage('play',{heading:'In play',detail:`${total} successful passes`});
  const addPass = (index: number, amount: number) => setPasses(values => values.map((value,i) => i === index ? value+amount : value));
  return <>
    <div className="ecc-game-metric"><strong>{total}</strong> successful passes</div>
    <PlayerRows players={players} values={passes} out={out} setOut={index => setOut(swapStatus(out,index))}
      action={index => { addPass(index,1); setLastPasses([...lastPasses,index]); }} />
    <div className="ecc-actions">
      <button type="button" disabled={!lastPasses.length} onClick={() => {
        addPass(lastPasses[lastPasses.length-1],-1);
        setLastPasses(lastPasses.slice(0,-1));
      }}>Undo last pass</button>
      <button type="button" onClick={() => review(`${total} passes`)}>Review result</button>
    </div>
  </>;
}

const reactionColours = ['Blue','Red','Yellow'] as const;

function ReactionRound({ players, review }: { players: string[]; review: ReviewResult }) {
  const [command, setCommand] = useState<typeof reactionColours[number] | null>(null);
  const [out, setOut] = useState(players.map(() => false));
  const [totals, setTotals] = useState<number[]>([]);
  const active = out.filter(value => !value).length;
  const total = totals.reduce((sum,value) => sum+value,0);
  useGameStage('play',{heading:command ?? 'Ready for the next call',detail:`${active} still in · ${totals.length} calls recorded`});
  return <>
    <div className="ecc-game-metric ecc-reaction-command"><strong className={command ? 'ecc-colour-call' : undefined} data-colour={command}>{command ?? 'Ready'}</strong>
      <span>{active} still in · {total} combined survival · {totals.length} calls recorded</span></div>
    <PlayerRows players={players} out={out} setOut={index => setOut(swapStatus(out,index))} />
    <div className="ecc-actions">
      {command ? <button type="button" className="ecc-primary" onClick={() => { setTotals([...totals,active]); setCommand(null); }}>Record survivors</button> :
        <button type="button" className="ecc-primary" disabled={!active} onClick={() =>
          setCommand(reactionColours[Math.floor(Math.random()*reactionColours.length)])}>Draw next colour</button>}
      <button type="button" onClick={() => setTotals(totals.slice(0,-1))} disabled={Boolean(command) || !totals.length}>Undo last call</button>
      <button type="button" disabled={Boolean(command)} onClick={() => review(`${total} survival`)}>Review result</button>
    </div>
  </>;
}

const stations = [
  {name:'Push-ups', seconds:30, unit:'repetitions'},
  {name:'Plank', seconds:60, unit:'seconds'},
  {name:'Squats', seconds:30, unit:'repetitions'},
] as const;

function FitnessRound({ teamCount, review }: { teamCount: number; review: ReviewResult }) {
  const [selected, setSelected] = useState(0);
  const [results, setResults] = useState([0,0,0]);
  const station = stations[selected];
  const updateResult = (value: number) => setResults(previous => previous.map((score,index) => index === selected ? value : score));
  return <>
    <div className="ecc-actions" aria-label="Fitness stations">{stations.map((item,index) =>
      <button type="button" key={item.name} aria-pressed={selected===index} className={selected===index?'ecc-primary':''}
        onClick={() => setSelected(index)}>{item.name} · {results[index]} {item.unit}</button>)}</div>
    <RoundClock key={station.name} seconds={station.seconds} label={station.name + ' timer'} detail={`${results[selected]} ${station.unit}`}
      onRecordElapsed={station.unit === 'seconds' ? updateResult : undefined}>
      {station.unit === 'repetitions' && <>
        <button type="button" onClick={() => updateResult(results[selected]+1)}>Count rep +1</button>
        <button type="button" onClick={() => updateResult(results[selected]-1)} disabled={!results[selected]}>Undo rep</button>
      </>}
    </RoundClock>
    <div className="ecc-actions"><button type="button" onClick={() => review(`${results[0]} push-ups, ${results[1]} seconds plank, ${results[2]} squats`)}>Review station measurements</button></div>
    <Form label="Review official ranks" onSave={async values => { review(stations.map((_,index) => values[`rank-${index}`]).join(' + ')); return true; }}>
      <div className="ecc-field-grid">{stations.map((item,index) => <Field key={item.name} label={`${item.name} rank`}>
        <input required name={`rank-${index}`} type="number" inputMode="numeric" min={1} max={teamCount} />
      </Field>)}</div>
    </Form>
  </>;
}
