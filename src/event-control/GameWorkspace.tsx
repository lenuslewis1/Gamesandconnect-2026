import { Link, useSearchParams } from 'react-router-dom';
import { CharadesPlayer } from './CharadesPlayer';
import { FixtureBallot } from './FixtureBallot';
import { GameManagement } from './Games';
import { GameRound } from './GameRound';
import { controlPath, isLead, programme, statusLabels, type Save, type Snapshot } from './model';
import { Panel, TeamName } from './ui';

const gameTabLabels: Readonly<Record<string,string>> = {
  chants:'Chants', jenga:'Jenga', limbo:'Limbo', charades:'Charades', kahoot:'Kahoot', fitness:'Fitness', tug:'Tug of War', reaction:'Reaction',
};

export function GameWorkspace({ data, save, userId, onSelect }: {
  data: Snapshot; save: Save; userId: string; onSelect: () => void;
}) {
  const [search] = useSearchParams();
  const gameOrder = [...new Set(data.activities.flatMap(slot => slot.game ? [slot.game] : []))];
  const position = new Map(gameOrder.map((id,index) => [id,index]));
  const order = (id: string) => position.get(id) ?? gameOrder.length;
  const games = [...data.games].sort((a,b) => order(a.id) - order(b.id) || a.name.localeCompare(b.name));
  const game = games.find(item => item.id === search.get('game')) ?? games[0];
  const scores = data.scores.filter(score => score.game === game?.id);
  const base = `${controlPath}/${data.event.id}`;
  const { active } = programme(data.activities);
  const slot = game && (active?.game === game.id ? active : data.activities.find(item => item.game === game.id));
  const lead = isLead(data.role);
  const canComplete = slot?.status === 'in_progress' || slot?.status === 'paused';
  const canStart = slot && !active && ['upcoming','preparing','ready'].includes(slot.status);

  return <>
    {game && <>
      <nav className="ecc-game-tabs" aria-label="Game tabs">
        {games.map(item => <Link key={item.id} to={{search:'?game=' + encodeURIComponent(item.id)}} onClick={onSelect}
          aria-label={item.name} title={item.name} aria-current={item.id === game.id ? 'page' : undefined}>
          {Object.hasOwn(gameTabLabels,item.id) ? gameTabLabels[item.id] : item.name}
        </Link>)}
      </nav>
      <div className="ecc-sections" key={game.id}>
        {game.id === 'tug' && <FixtureBallot data={data} fixedGame={game.id} />}
        {game.id === 'charades' ? <CharadesPlayer data={data} save={save} userId={userId} /> :
          <GameRound data={data} game={game} save={save} userId={userId} />}
        <Panel title="Team results" actions={<div className="ecc-actions">
          {lead && slot && (canStart || canComplete) && <button type="button" className="ecc-primary"
            onClick={() => void save('activity',{id:slot.id,command:canComplete ? 'complete' : 'start'})}>{canComplete ? 'Complete game' : 'Start game'}</button>}
          <Link className="ecc-button" to={`${base}/programme`}>Programme &amp; Timers</Link>
        </div>}>
          {slot && <p className="ecc-muted">{statusLabels[slot.status]}{(lead || data.role === 'judge') && ` · ${scores.length} of ${data.teams.length} team results recorded`}</p>}
          {data.teams.length ? <ul className="ecc-roster ecc-game-results">{data.teams.map(team => {
            const score = scores.find(item => item.team === team.number);
            return <li key={team.number}>
              <TeamName team={team} />
              {score && <span>{score.raw}</span>}
              <small className="ecc-muted">{score?.status === 'approved' ? `${score.points} championship pts` :
                score?.status === 'submitted' ? 'Awaiting points' : score?.status === 'rejected' ? 'Needs correction' : '—'}</small>
            </li>;
          })}</ul> : <p className="ecc-muted">Add teams before recording results.</p>}
        </Panel>
      </div>
    </>}
    <GameManagement key={game?.id} game={game} data={data} save={save} userId={userId} />
  </>;
}
