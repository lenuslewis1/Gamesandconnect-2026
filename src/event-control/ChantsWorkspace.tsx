import { useEffect, useRef, useState } from 'react';
import { useNow } from './api';
import { ChantsWheel } from './ChantsWheel';
import { useGameStage } from './GameProjection';
import { canSubmitGameScore } from './Games';
import { duration, rootEvent, type Game, type Save, type Snapshot } from './model';
import { Field, Form, Panel, TeamName } from './ui';

const spinDuration = 3000;
const chantSessionKey = (eventId: string) => `event-control:${eventId}:chants`;
type DrawSession = { order: number[]; active: { team: number; deadline: number | null } | null };

function readSession(eventId: string): DrawSession {
  try {
    const raw = sessionStorage.getItem(chantSessionKey(eventId));
    const saved = raw ? JSON.parse(raw) as DrawSession : null;
    if (Array.isArray(saved?.order) && saved.order.every(Number.isInteger)) {
      const order = [...new Set(saved.order)];
      const active = saved.active;
      return {order,active:active && active.team === order.at(-1) && (active.deadline === null || Number.isFinite(active.deadline)) ? active : null};
    }
  } catch { /* The presenter can still use the controls without browser storage. */ }
  return {order:[],active:null};
}

export function clearChantsSession(eventId: string) {
  try { sessionStorage.removeItem(chantSessionKey(eventId)); }
  catch { /* Restart still clears the mounted controls. */ }
}

export function ChantsWorkspace({ data, game, save, userId }: { data: Snapshot; game: Game; save: Save; userId: string }) {
  const [session, setSession] = useState(() => readSession(data.event.id));
  const now = useNow();
  const teams = data.teams;
  const sector = 360 / Math.max(1,teams.length);
  const [rotation, setRotation] = useState(() => {
    const index = teams.findIndex(team => team.number === session.order.at(-1));
    return index < 0 ? 0 : (360-index*sector)%360;
  });
  const spinTimer = useRef<number | null>(null);
  const [spinning, setSpinning] = useState(false);
  const order = session.order.flatMap(number => teams.filter(team => team.number === number));
  const team = teams.find(item => item.number === session.active?.team);
  const remainingTeams = teams.filter(item => !session.order.includes(item.number));
  const roundSeconds = data.event.id === rootEvent ? 60 : Math.max(1,Math.floor(360 / Math.max(1,teams.length)));
  const deadline = session.active?.deadline ?? null;
  const remaining = deadline === null ? roundSeconds : Math.min(roundSeconds,Math.max(0,Math.ceil((deadline-now)/1000)));
  const finished = deadline !== null && remaining === 0;
  const canScore = canSubmitGameScore(data,game,userId);
  const score = data.scores.find(item => item.game === game.id && item.team === team?.number);
  const heading = finished ? 'Presentation finished' : deadline === null ? 'Ready to present' : 'Chant presentation';
  useGameStage('chants',team ? {
    heading,team:team.name,
    ...(deadline !== null && !finished ? {deadline:new Date(deadline).toISOString()} : {seconds:remaining}),
  } : {
    heading:spinning ? 'Drawing presentation order' : remainingTeams.length ? 'Presentation order' : 'Presentations complete',
    lines:order.map((team,index) => `${index+1}. ${team.name}`),
    ...(remainingTeams.length ? {wheel:{ rotation, drawn:order.map(item => item.number) }} : {}),
  });

  useEffect(() => {
    try { sessionStorage.setItem(chantSessionKey(data.event.id),JSON.stringify(session)); }
    catch { /* Browser storage is optional for this screen. */ }
  },[data.event.id,session]);
  useEffect(() => () => {
    if (spinTimer.current !== null) window.clearTimeout(spinTimer.current);
  },[]);

  function spin() {
    if (team || spinTimer.current !== null || !remainingTeams.length) return;
    const selected = remainingTeams[Math.floor(Math.random()*remainingTeams.length)];
    const index = teams.findIndex(team => team.number === selected.number);
    const stop = (360-index*sector)%360;
    setSpinning(true);
    setRotation(current => current+4*360+(stop-current%360+360)%360);
    const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 100 : spinDuration;
    spinTimer.current = window.setTimeout(() => {
      spinTimer.current = null;
      setSession(previous => ({order:[...previous.order,selected.number],active:{team:selected.number,deadline:null}}));
      setSpinning(false);
    },duration);
  }

  function changeDeadline(value: number) {
    setSession(previous => previous.active ? {...previous,active:{...previous.active,deadline:value}} : previous);
  }

  const nextLabel = remainingTeams.length ? 'Back to wheel' : 'Finish presentations';
  const nextButton = <button type="button" onClick={() => setSession(previous => ({...previous,active:null}))}>{nextLabel}</button>;

  return <Panel title="Chants presentation order" className="ecc-chants-panel" fullscreen>
      <div className="ecc-chants-stage">
        {team ? <section aria-label="Chant presentation">
          <h3><TeamName team={team} /></h3>
          <p role="status">{heading}</p>
          <strong className="ecc-timer" role="timer" aria-label="Chant presentation time remaining">{duration(remaining)}</strong>
          {deadline === null ? <button type="button" className="ecc-primary" onClick={() => changeDeadline(Date.now()+roundSeconds*1000)}>Start team timer</button>
            : !finished ? <button type="button" onClick={() => changeDeadline(now)}>End presentation</button>
            : canScore && score?.status !== 'approved' ? <Form label="Save score and continue" onSave={async values => {
              if (!await save('submit_score',{game:game.id,team:team.number,raw:values.raw})) return false;
              setSession(previous => ({...previous,active:null}));
              return true;
            }}>
              <Field label="Judges’ score out of 10"><input required type="number" name="raw" min={0} max={10} step={1} /></Field>
              {nextButton}
            </Form> : nextButton}
        </section> : <section className="ecc-chants-draw" aria-label="Presentation order">
          <h3>{teams.length && !remainingTeams.length ? 'Presentations complete' : 'Spin for presentation order'}</h3>
          {remainingTeams.length > 0 && <>
            <ChantsWheel rotation={rotation} teams={teams.map(item => ({...item,dimmed:session.order.includes(item.number)}))} />
            <p className="ecc-chants-pick" role="status">{spinning ? 'Spinning…' : `${remainingTeams.length} teams in the draw`}</p>
            <button type="button" className="ecc-primary" disabled={spinning} onClick={spin}>
              {order.length ? 'Spin for next team' : 'Spin for first team'}
            </button>
          </>}
          {!teams.length && <p>Add teams to use the wheel.</p>}
          {order.length > 0 && <ol className="ecc-chants-order" aria-label="Teams in presentation order">
            {order.map((team,index) => <li key={team.number}><span>{index+1}</span><TeamName team={team} /></li>)}
          </ol>}
        </section>}
      </div>
  </Panel>;
}
