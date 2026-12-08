import { useEffect, useRef, useState } from 'react';
import { ChantsWheel } from './ChantsWheel';
import { useGameStage } from './GameProjection';
import type { Snapshot } from './model';
import { Panel, TeamName } from './ui';

const spinDuration = 3000;
const chantSessionKey = (eventId: string) => `event-control:${eventId}:chants`;

function readOrder(eventId: string): number[] {
  try {
    const raw = sessionStorage.getItem(chantSessionKey(eventId));
    const saved = raw ? JSON.parse(raw) : null;
    if (Array.isArray(saved?.order) && saved.order.every(Number.isInteger)) return [...new Set<number>(saved.order)];
  } catch { /* The presenter can still use the controls without browser storage. */ }
  return [];
}

export function clearChantsSession(eventId: string) {
  try { sessionStorage.removeItem(chantSessionKey(eventId)); }
  catch { /* Restart still clears the mounted controls. */ }
}

export function ChantsWorkspace({ data }: { data: Snapshot }) {
  const [drawnTeams, setDrawnTeams] = useState(() => readOrder(data.event.id));
  const teams = data.teams;
  const sector = 360 / Math.max(1,teams.length);
  const [rotation, setRotation] = useState(() => {
    const index = teams.findIndex(team => team.number === drawnTeams.at(-1));
    return index < 0 ? 0 : (360-index*sector)%360;
  });
  const spinTimer = useRef<number | null>(null);
  const [spinning, setSpinning] = useState(false);
  const order = drawnTeams.flatMap(number => teams.filter(team => team.number === number));
  const next = order.at(-1);
  const remainingTeams = teams.filter(team => !drawnTeams.includes(team.number));
  useGameStage('chants',{
    heading:spinning ? 'Drawing presentation order' : 'Presentation order',
    detail:!spinning && next ? `${order.length === 1 ? 'First team' : 'Up next'} · ${next.name}` : undefined,
    lines:order.map((team,index) => `${index+1}. ${team.name}`),
    wheel:{ rotation, drawn:order.map(team => team.number) },
  });

  useEffect(() => {
    try { sessionStorage.setItem(chantSessionKey(data.event.id),JSON.stringify({order:drawnTeams})); }
    catch { /* Browser storage is optional for this screen. */ }
  },[data.event.id,drawnTeams]);
  useEffect(() => () => {
    if (spinTimer.current !== null) window.clearTimeout(spinTimer.current);
  },[]);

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
      setDrawnTeams(previous => [...previous,selected.number]);
      setSpinning(false);
    },duration);
  }

  return <Panel title="Chants presentation order" className="ecc-chants-panel" fullscreen>
      <div className="ecc-chants-stage">
        <section className="ecc-chants-draw" aria-label="Presentation order">
          <h3>Spin for presentation order</h3>
          <ChantsWheel rotation={rotation} teams={teams.map(team => ({
            ...team,dimmed:drawnTeams.includes(team.number) && team.number !== next?.number,
          }))} />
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
  </Panel>;
}
