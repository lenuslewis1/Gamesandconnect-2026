import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { RotateCcw } from 'lucide-react';
import { ChantsWorkspace, clearChantsSession } from './ChantsWorkspace';
import { useConfirm } from './ConfirmDialog';
import { FitnessWorkspace } from './FitnessWorkspace';
import { FixtureBallot } from './FixtureBallot';
import { canSubmitGameScore, GameManagement } from './Games';
import { GameRuleCopy } from './GameRuleCopy';
import { GameRound } from './GameRound';
import { GameTeamDraw } from './GameTeamDraw';
import { GameProjection, useGameStage } from './GameProjection';
import { LimboWorkspace } from './LimboWorkspace';
import { JengaGroups } from './JengaGroups';
import { OperationsList } from './Operations';
import { TeamSetup } from './Programme';
import { controlPath, isLead, programme, rootEvent, rootsTeamSetupId, statusLabels, type Game, type Save, type Snapshot } from './model';
import { rootsGameRules } from './rootsGameRules';
import { Panel, TeamName } from './ui';

const gameTabLabels: Readonly<Record<string,string>> = {
  chants:'Chants', jenga:'Jenga', limbo:'Limbo', charades:'Charades', kahoot:'Kahoot', fitness:'Fitness', tug:'Tug of War', reaction:'Reaction Game',
};

export function GameWorkspace({ data, save, userId, onSelect, refresh }: {
  data: Snapshot; save: Save; userId: string; onSelect: () => void; refresh: () => Promise<unknown>;
}) {
  const [search, setSearch] = useSearchParams();
  const confirm = useConfirm();
  const [roundVersion, setRoundVersion] = useState(0);
  const [resetVersion, setResetVersion] = useState(0);
  const [resetting, setResetting] = useState(false);
  const gameOrder = [...new Set(data.activities.flatMap(slot => slot.game ? [slot.game] : []))];
  const position = new Map(gameOrder.map((id,index) => [id,index]));
  const order = (id: string) => position.get(id) ?? gameOrder.length;
  const games = [...data.games].sort((a,b) => order(a.id) - order(b.id) || a.name.localeCompare(b.name));
  const setup = data.event.id === rootEvent ? data.activities.find(activity => activity.id === rootsTeamSetupId) : undefined;
  const showSetup = Boolean(setup && search.get('activity') === 'team-setup');
  const {active,next} = programme(data.activities);
  const focus = search.get('game') ?? (data.event.id===rootEvent ? null : active?.game ?? next?.game ?? games[0]?.id);
  const game = showSetup ? undefined : games.find(item => item.id === focus);
  const rules = data.event.id === rootEvent ? rootsGameRules.find(item => item.id === game?.id) : undefined;
  const scores = data.scores.filter(score => score.game === game?.id);
  const base = `${controlPath}/${data.event.id}`;

  const slot = game && (active?.game === game.id ? active : data.activities.find(item => item.game === game.id && !['completed','skipped'].includes(item.status)) ?? data.activities.find(item=>item.game===game.id));
  const lead = isLead(data.role);
  const fitnessKnockout = data.event.id === rootEvent && game?.id === 'fitness';
  const limboTeamScoring = data.event.id === rootEvent && game?.id === 'limbo';
  const canPublish = lead || data.role === 'technical';
  const canComplete = slot?.status === 'in_progress' || slot?.status === 'paused';
  const canStart = slot && !active && ['upcoming','preparing','ready'].includes(slot.status);
  const recordedCount = scores.filter(score => score.status === 'submitted' || score.status === 'approved').length;

  function selectTab(kind: 'activity' | 'game', id: string) {
    if (search.get(kind) === id && (kind === 'activity' ? showSetup : !showSetup)) return;
    const selection = new URLSearchParams(search);
    selection.delete(kind === 'game' ? 'activity' : 'game');
    selection.set(kind,id);
    onSelect();
    setSearch(selection);
  }

  async function resetGame(game: Game) {
    const expected = scores.map(({game,team,updated_at}) => ({game,team,updated_at}));
    if (!await confirm({
      title: `Reset saved records for ${game.name}?`,
      description: 'This clears saved matchups, winners and scores for this game and returns it to Upcoming. It keeps team setup and nominees.',
      action: 'Reset game records',
      destructive: true,
    })) return;
    setResetting(true);
    try {
      if (!await save('reset_game',{game:game.id,expected})) return;
      if (game.id === 'chants') clearChantsSession(data.event.id);
      setResetVersion(version => version+1);
    } finally {
      setResetting(false);
    }
  }

  return <>
    {(setup || games.length > 0) && <div className="ecc-game-tabs" role="group" aria-label={setup ? 'Choose team setup or a game' : 'Choose a game'}>
      {setup && <button type="button" className="ecc-team-setup-tab" disabled={resetting}
        aria-pressed={showSetup} aria-controls={showSetup ? 'ecc-selected-team-setup' : undefined}
        onClick={() => selectTab('activity','team-setup')}>Team Allocation · 5 min</button>}
      {games.map(item => <button key={item.id} type="button" aria-label={item.name} title={item.name} disabled={resetting}
        aria-pressed={item.id === game?.id} aria-controls={game?.id === item.id ? 'ecc-selected-game' : undefined}
        onClick={() => selectTab('game',item.id)}>
        {Object.hasOwn(gameTabLabels,item.id) ? gameTabLabels[item.id] : item.name}
      </button>)}
    </div>}
    {setup && showSetup && <div id="ecc-selected-team-setup" className="ecc-sections">
      <TeamSetup activity={setup} active={active} data={data} save={save} />
      {(lead || data.role === 'facilitator') && <div className="ecc-actions">
        <Link className="ecc-button" to={`${base}/teams`}>Manage team allocation</Link>
      </div>}
    </div>}
    {game && <GameProjection key={`${game.id}:${slot?.id ?? ''}:${resetVersion}`} eventId={data.event.id} activityId={slot?.id}
      canPublish={canPublish}
      rules={rules ? `${rules.howToPlay}\n\nScoring: ${rules.scoring}` : game.rules || game.description}>
      {publish => <>
      <div className="ecc-actions">
        {publish}
        <button type="button" disabled={resetting} onClick={async () => {
          if (!await confirm({title:'Return to game rules?',description:'This clears the current unsaved round and team draw.',action:'Return to rules'})) return;
          onSelect();
          if (game.id === 'chants') clearChantsSession(data.event.id);
          setRoundVersion(version => version+1);
          void refresh();
        }}><RotateCcw size={17} aria-hidden="true" /> Review rules</button>
        {lead && <details><summary>Game options</summary>
          <button type="button" disabled={resetting} onClick={() => void resetGame(game)}>
            {resetting ? 'Resetting game…' : 'Reset game records'}
          </button>
        </details>}
      </div>
      <GameRulesStep key={`${game.id}:${roundVersion}`} game={game} rules={rules}
        start={lead && slot && canStart ? ()=>save('activity',{id:slot.id,command:'start'}) : undefined}>
        {lead && slot && canStart && <div className="ecc-actions"><button type="button" className="ecc-primary"
          onClick={() => void save('activity',{id:slot.id,command:'start'})}>Start game</button></div>}
        {lead && slot && active && active.id !== slot.id && <p className="ecc-muted">
          Complete {active.title} in Programme &amp; Timers to start this game.
        </p>}
        {game.id === 'chants' && <ChantsWorkspace data={data} game={game} save={save} userId={userId} />}
        {game.id === 'jenga' && data.event.id === rootEvent ? <JengaGroups data={data} /> :
          ['jenga','tug'].includes(game.id) && <FixtureBallot data={data} gameId={game.id} />}
        {game.id === 'limbo' && (limboTeamScoring
          ? <LimboWorkspace data={data} status={slot?.status} save={save} />
          : <GameRound data={data} game={game} save={save} userId={userId} />)}
        {(['jenga','tug'].includes(game.id) && data.event.id !== rootEvent) &&
          <GameRound data={data} game={game} save={save} userId={userId} />}
        {fitnessKnockout && <FitnessWorkspace data={data} />}
        {!fitnessKnockout && !['chants','jenga','limbo','tug'].includes(game.id) && <GameTeamDraw data={data} game={game} save={save} userId={userId} />}
        <Panel title="Team results" actions={<div className="ecc-actions">
          {game.id === 'chants' && canSubmitGameScore(data,game,userId) &&
            <Link className="ecc-button" to={`${base}/scoring`}>Enter judges’ scores</Link>}
          {fitnessKnockout && canSubmitGameScore(data,game,userId) &&
            <Link className="ecc-button" to={`${base}/scoring`}>Enter fitness scores</Link>}
          {lead && slot && canComplete && <button type="button" className="ecc-primary"
            onClick={() => void save('activity',{id:slot.id,command:'complete'})}>Complete game</button>}
          <Link className="ecc-button" to={`${base}/programme`}>Programme &amp; Timers</Link>
        </div>}>
          {slot && <p className="ecc-muted">{statusLabels[slot.status]}{(lead || data.role === 'judge') && ` · ${recordedCount} of ${data.teams.length} team results recorded`}</p>}
          {data.event.id === rootEvent && !limboTeamScoring && slot && !['completed','skipped'].includes(slot.status) && data.teams.length > 0 &&
            <p className="ecc-muted">The game completes when every team’s score is recorded.</p>}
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
        {game.id === 'charades' && lead && <OperationsList data={data} save={save} kind="charades" />}
        {game.id === 'kahoot' && (lead || data.role === 'technical') && <OperationsList data={data} save={save} kind="quiz" />}
        {game.id === 'tug' && data.role !== 'technical' && <OperationsList data={data} save={save} kind="fixtures" />}
        <GameManagement game={game} data={data} save={save} userId={userId} />
      </GameRulesStep>
      </>}
    </GameProjection>}
    {!game && !showSetup && lead && <GameManagement data={data} save={save} userId={userId} />}
    {!games.length && !lead && <p className="ecc-muted">No games are scheduled for this event.</p>}
  </>;
}

function GameRulesStep({ game, rules, children, start }: {
  game: Game; rules?: typeof rootsGameRules[number]; children: ReactNode; start?:()=>Promise<boolean>;
}) {
  const [ready, setReady] = useState(false);
  useGameStage('ready',ready ? {heading:'Ready to play'} : undefined);
  const playArea = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (ready) playArea.current?.focus();
  },[ready]);

  return <div id="ecc-selected-game" className="ecc-sections" ref={playArea} tabIndex={ready ? -1 : undefined}>
    {ready ? children : <Panel title={`${game.name} rules and scoring`} className="ecc-game-rules" fullscreen>
      {rules ? <GameRuleCopy rules={rules} /> :
        <p>{game.rules || game.description || 'Review the game with the facilitator before continuing.'}</p>}
      <div className="ecc-actions ecc-spaced">
        {start && <button type="button" className="ecc-primary" onClick={async()=>{if(await start())setReady(true);}}>Start game</button>}
        <button type="button" className={start?'':'ecc-primary'} onClick={() => setReady(true)}>{start?'Preview controls':'Continue to game'}</button>
      </div>
    </Panel>}
  </div>;
}
