import { useEffect, useRef, useState } from 'react';
import { GameRound } from './GameRound';
import { type Game, type Save, type Snapshot } from './model';
import { Panel, TeamName } from './ui';
import './chants.css';

const preparationTime = 5 * 60 * 1000;
const spinDuration = 3000;
const chantSessionKey = (eventId: string) => `event-control:${eventId}:chants`;
type ChantSession = { order: number[]; remaining: number; deadline: number | null };
const freshSession = (): ChantSession => ({order:[],remaining:preparationTime,deadline:null});

function readSession(eventId: string): ChantSession {
  try {
    const raw = sessionStorage.getItem(chantSessionKey(eventId));
    if (!raw) return freshSession();
    const saved = JSON.parse(raw) as ChantSession;
    if (Array.isArray(saved?.order) && saved.order.every(Number.isInteger) && Number.isFinite(saved.remaining)
      && (saved.deadline == null || Number.isFinite(saved.deadline))) {
      return {order:[...new Set(saved.order)],remaining:Math.max(0,Math.min(preparationTime,saved.remaining)),deadline:saved.deadline ?? null};
    }
  } catch { /* The presenter can still use the controls without browser storage. */ }
  return freshSession();
}

export function clearChantsSession(eventId: string) {
  try { sessionStorage.removeItem(chantSessionKey(eventId)); }
  catch { /* Restart still clears the mounted controls. */ }
}

export function ChantsWorkspace({ data, game, save, userId }: { data: Snapshot; game: Game; save: Save; userId: string }) {
  const [session, setSession] = useState(() => readSession(data.event.id));
  const [now, setNow] = useState(Date.now);
  const teams = data.teams;
  const sector = 360 / Math.max(1,teams.length);
  const [rotation, setRotation] = useState(() => {
    const index = teams.findIndex(team => team.number === session.order.at(-1));
    return index < 0 ? 0 : (360-index*sector)%360;
  });
  const spinTimer = useRef<number | null>(null);
  const [spinning, setSpinning] = useState(false);
  const order = session.order.flatMap(number => teams.filter(team => team.number === number));
  const next = order.at(-1);
  const remainingTeams = teams.filter(team => !session.order.includes(team.number));
  const remaining = session.deadline === null ? session.remaining : Math.max(0,session.deadline-now);
  const running = session.deadline !== null && remaining > 0;
  const seconds = Math.ceil(remaining/1000);
  const timer = `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
  const wheel = teams.map((team,index) => {
    const colour = session.order.includes(team.number) && team.number !== next?.number ? '#52645a' : team.colour;
    return `${colour} ${index*sector}deg ${(index+1)*sector}deg`;
  }).join(',');

  useEffect(() => {
    try { sessionStorage.setItem(chantSessionKey(data.event.id),JSON.stringify(session)); }
    catch { /* Browser storage is optional for this screen. */ }
  },[data.event.id,session]);
  useEffect(() => {
    if (!running) return;
    const timerId = window.setInterval(() => setNow(Date.now()),125);
    return () => window.clearInterval(timerId);
  },[running]);
  useEffect(() => () => {
    if (spinTimer.current !== null) window.clearTimeout(spinTimer.current);
  },[]);

  function toggleTimer() {
    const clickedAt = Date.now();
    setNow(clickedAt);
    setSession(previous => running && previous.deadline !== null
      ? {...previous,remaining:Math.max(0,previous.deadline-clickedAt),deadline:null}
      : {...previous,deadline:clickedAt+(remaining || preparationTime)});
  }

  function spin() {
    if (spinTimer.current !== null || !remainingTeams.length) return;
    const selected = remainingTeams[Math.floor(Math.random()*remainingTeams.length)];
    const index = teams.findIndex(team => team.number === selected.number);
    const stop = (360-index*sector)%360;
    setSpinning(true);
    setRotation(current => current+4*360+(stop-current%360+360)%360);
    const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 100 : spinDuration;
    spinTimer.current = window.setTimeout(() => {
      spinTimer.current = null;
      setSession(previous => ({...previous,order:[...previous.order,selected.number]}));
      setSpinning(false);
    },duration);
  }

  return <>
    <Panel title="Chants timer and team draw" className="ecc-chants-panel" fullscreen>
      <div className="ecc-chants-stage">
        <section className="ecc-chants-preparation" aria-label="Team preparation">
          <h3>Choose a team lead, name and chant</h3>
          <div className="ecc-chants-timer" role="timer" aria-label="Preparation time remaining">{timer}</div>
          {remaining === 0 && <p role="status">Preparation time is up.</p>}
          <div className="ecc-actions">
            <button type="button" className="ecc-primary" onClick={toggleTimer}>{running ? 'Pause countdown' :
              remaining > 0 && remaining < preparationTime ? 'Resume countdown' : 'Start five-minute countdown'}</button>
            <button type="button" disabled={!running && remaining === preparationTime} onClick={() =>
              setSession(previous => ({...previous,remaining:preparationTime,deadline:null}))}>Reset timer</button>
          </div>
        </section>
        <section className="ecc-chants-draw" aria-label="Presentation order">
          <h3>Spin for presentation order</h3>
          {teams.length > 0 && <div className="ecc-chants-wheel-frame" aria-hidden="true">
            <div className="ecc-chants-wheel-clip">
              <div className="ecc-chants-wheel" style={{background:teams.length === 1 ? teams[0].colour :
                `conic-gradient(from ${-sector/2}deg,${wheel})`,transform:`rotate(${rotation}deg)`}}>
                {teams.map((team,index) => <div className="ecc-chants-wheel-slot" key={team.number} style={{transform:`rotate(${index*sector}deg)`}}>
                  <span style={{transform:`translate(-50%,-50%) rotate(${-index*sector}deg)`}}>{team.name}</span>
                </div>)}
                <div className="ecc-chants-wheel-hub" />
              </div>
            </div>
            <div className="ecc-chants-wheel-pointer" />
          </div>}
          <p className="ecc-chants-pick" role="status">{spinning ? 'Spinning…' : next ? <>
            {order.length === 1 ? 'First team' : 'Up next'} <TeamName team={next} />
          </> : teams.length ? `${remainingTeams.length} teams in the draw` : 'Add teams to use the wheel.'}</p>
          <div className="ecc-actions">
            <button type="button" className="ecc-primary" disabled={spinning || !remainingTeams.length} onClick={spin}>
              {teams.length > 0 && !remainingTeams.length ? 'All teams drawn' : order.length ? 'Spin for next team' : 'Spin for first team'}
            </button>
          </div>
          {order.length > 0 && <ol className="ecc-chants-order" aria-label="Teams in presentation order">
            {order.map((team,index) => <li key={team.number}><span>{index+1}</span><TeamName team={team} /></li>)}
          </ol>}
        </section>
      </div>
    </Panel>
    <GameRound data={data} game={game} save={save} userId={userId} suggestedTeam={next?.number} />
  </>;
}
