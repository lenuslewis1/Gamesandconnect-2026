import { useState } from 'react';
import { CharadesPlayer } from './CharadesPlayer';
import { canSubmitGameScore } from './Games';
import { useGameStage } from './GameProjection';
import { GameRound } from './GameRound';
import { TeamWheelDraw } from './TeamWheelDraw';
import { type Game, type Save, type Snapshot } from './model';
import { Empty, Panel, TeamName } from './ui';

export function GameTeamDraw({ data, game, save, userId }: { data: Snapshot; game: Game; save: Save; userId: string }) {
  const [drawn, setDrawn] = useState<number[]>([]);
  const [teamNumber, setTeamNumber] = useState<number>();
  const teams = data.teams;
  const scored = new Set(data.scores.filter(score => score.game === game.id && score.status === 'approved').map(score => score.team));
  const remaining = teams.filter(team => !drawn.includes(team.number) &&
    (!canSubmitGameScore(data,game,userId) || !scored.has(team.number)));
  const current = teams.find(team => team.number === teamNumber);

  useGameStage('fixtures',current ? {heading:'Selected team',team:current.name} : remaining.length ? undefined : {heading:'Team order complete'});

  function advance() {
    setTeamNumber(undefined);
  }

  if (current) return <>
    <Panel title="Team drawn">
      <p><TeamName team={current} /></p>
      {game.id === 'kahoot' && <p>All teams take the quiz together. Use the wheel to choose whose result to enter next.</p>}
    </Panel>
    {game.id === 'charades' ? <CharadesPlayer key={current.number} data={data} save={save} userId={userId} drawnTeam={current} onTurnFinished={advance} /> :
      <GameRound key={current.number} data={data} game={game} save={save} userId={userId} drawnTeam={current} onTurnFinished={advance}
        nextLabel={remaining.length ? 'Back to wheel' : 'Finish team turns'}
        showQuizTimer={drawn.length === 1} />}
  </>;

  return <Panel title="Spin for team order" fullscreen>
    {remaining.length ? <TeamWheelDraw teams={teams} eligible={remaining.map(team => team.number)}
      title="Draw the next team" label={drawn.length ? 'Spin for next team' : 'Spin for first team'} onDraw={number => {
        setDrawn(previous => [...previous,number]);
        setTeamNumber(number);
      }} /> : <Empty>{teams.length ? 'All team turns are complete.' : 'Add teams to use the wheel.'}</Empty>}
  </Panel>;
}
