import type { ChantsWheelTeam } from './model';
import './chants.css';

export function nextWheelRotation(rotation: number, index: number, teamCount: number) {
  const stop = (360 - index * 360 / teamCount) % 360;
  return rotation + 4 * 360 + (stop - rotation % 360 + 360) % 360;
}

export function ChantsWheel({ teams, rotation }: { teams: ChantsWheelTeam[]; rotation: number }) {
  if (!teams.length) return null;
  const sector = 360 / teams.length;
  const gradient = teams.map((team,index) => {
    const colour = team.dimmed ? '#52645a' : team.colour;
    return `${colour} ${index*sector}deg ${(index+1)*sector}deg`;
  }).join(',');
  const background = teams.length === 1 ? teams[0].colour : `conic-gradient(from ${-sector/2}deg,${gradient})`;
  const lineup = JSON.stringify(teams.map(({name,colour}) => [name,colour]));

  return <div className="ecc-chants-wheel-frame" aria-hidden="true">
    <div className="ecc-chants-wheel-clip">
      <div key={lineup} className="ecc-chants-wheel" style={{background,transform:`rotate(${rotation}deg)`}}>
        {teams.map((team,index) => <div className="ecc-chants-wheel-slot" key={index} style={{transform:`rotate(${index*sector}deg)`}}>
          <span style={{transform:`translate(-50%,-50%) rotate(${-index*sector}deg)`}}>{team.name}</span>
        </div>)}
        <div className="ecc-chants-wheel-hub" />
      </div>
    </div>
    <div className="ecc-chants-wheel-pointer" />
  </div>;
}
