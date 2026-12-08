import { useEffect, useRef, useState } from 'react';
import { ChantsWheel } from './ChantsWheel';
import { useGameStage } from './GameProjection';
import { type Team } from './model';
import { TeamName } from './ui';

export function TeamWheelDraw({ teams, eligible, title, label, first, disabled = false, spinningTitle = 'Drawing a team', onDraw }: {
  teams: Team[]; eligible: number[]; title: string; label: string; first?: Team; disabled?: boolean;
  spinningTitle?: string; onDraw: (team: number) => void;
}) {
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const timer = useRef<number | null>(null);
  const available = teams.filter(team => eligible.includes(team.number));
  const dimmed = teams.filter(team => !eligible.includes(team.number)).map(team => team.number);

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  },[]);

  useGameStage('draw',{
    heading:spinning ? spinningTitle : title,
    detail:first ? `First team · ${first.name}` : undefined,
    ...(available.length ? {wheel:{rotation,drawn:dimmed}} : {}),
  });

  function spin() {
    if (disabled || timer.current !== null || !available.length) return;
    const drawn = available[Math.floor(Math.random()*available.length)];
    const sector = 360 / teams.length;
    const stop = (360 - teams.findIndex(team => team.number === drawn.number)*sector)%360;
    setRotation(current => current + 4*360 + (stop - current%360 + 360)%360);
    setSpinning(true);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setSpinning(false);
      onDraw(drawn.number);
    },window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 100 : 3000);
  }

  return <div className="ecc-chants-stage"><section aria-label={title}>
    <h3>{title}</h3>
    {first && <p role="status">First team · <TeamName team={first} /></p>}
    {available.length > 0 && <>
      <ChantsWheel rotation={rotation} teams={teams.map(team => ({...team,dimmed:dimmed.includes(team.number)}))} />
      <button type="button" className="ecc-primary" disabled={spinning || disabled} onClick={spin}>{spinning ? 'Spinning…' : label}</button>
    </>}
  </section></div>;
}
