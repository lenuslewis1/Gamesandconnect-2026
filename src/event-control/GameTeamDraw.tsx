import { useState } from 'react';
import { CharadesPlayer } from './CharadesPlayer';
import { useGameStage } from './GameProjection';
import { GameRound } from './GameRound';
import { TeamWheelDraw } from './TeamWheelDraw';
import { type Game, type Save, type Snapshot } from './model';
import { Empty, Panel, TeamName } from './ui';

export function GameTeamDraw({ data, game, save, userId }: { data: Snapshot; game: Game; save: Save; userId: string }) {
  const [drawn, setDrawn] = useState<number[]>([]);
  const [pair, setPair] = useState<number[]>([]);
  const [index, setIndex] = useState(0);
  const teams = data.teams;
  const paired = game.id === 'jenga';
  const remaining = teams.filter(team => !drawn.includes(team.number));
  const first = teams.find(team => team.number === pair[0]);
  const second = teams.find(team => team.number === pair[1]);
  const current = teams.find(team => team.number === pair[index]);
  const waitingForSecond = paired && pair.length === 1 && remaining.length > 0;
  const playing = current && !waitingForSecond;
  const heading = second && first ? `${first.name} vs ${second.name}` : 'Selected team';

  useGameStage('fixtures',playing ? {heading,team:current.name} : remaining.length ? undefined : {heading:'Team order complete'});

  function advance() {
    if (index+1 < pair.length) setIndex(index+1);
    else {
      setPair([]);
      setIndex(0);
    }
  }

  if (playing) return <>
    <Panel title={paired ? 'Jenga matchup' : 'Team drawn'}>
      <p><TeamName team={first} />{second && <> vs <TeamName team={second} /></>}</p>
      {second && <p>Up now · <TeamName team={current} /></p>}
      {paired && !second && <p>This team plays on its own.</p>}
      {game.id === 'kahoot' && <p>All teams take the quiz together. Use the wheel to choose whose result to enter next.</p>}
    </Panel>
    {game.id === 'charades' ? <CharadesPlayer key={current.number} data={data} save={save} userId={userId} drawnTeam={current} onTurnFinished={advance} /> :
      <GameRound key={current.number} data={data} game={game} save={save} userId={userId} drawnTeam={current} onTurnFinished={advance}
        nextLabel={index+1 < pair.length ? 'Next team in this pair' : remaining.length ? 'Back to wheel' : 'Finish team turns'}
        showQuizTimer={drawn.length === 1} />}
  </>;

  return <Panel title={paired ? 'Draw a Jenga pair' : 'Spin for team order'} fullscreen>
    {remaining.length ? <TeamWheelDraw teams={teams} eligible={remaining.map(team => team.number)}
      title={waitingForSecond ? 'Draw the second team' : paired ? 'Draw the first team' : 'Draw the next team'}
      label={waitingForSecond ? 'Spin for second team' : paired ? 'Spin for first team' : drawn.length ? 'Spin for next team' : 'Spin for first team'}
      first={waitingForSecond ? first : undefined} onDraw={number => {
        setDrawn(previous => [...previous,number]);
        setPair(previous => [...previous,number]);
      }} /> : <Empty>{teams.length ? 'All team turns are complete.' : 'Add teams to use the wheel.'}</Empty>}
  </Panel>;
}
