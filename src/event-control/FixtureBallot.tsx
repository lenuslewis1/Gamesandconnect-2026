import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Shuffle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useGameStage } from './GameProjection';
import { TeamWheelDraw } from './TeamWheelDraw';
import { isLead, teamFor, type Snapshot } from './model';
import { Empty, Panel, TeamName } from './ui';

type Pairing = { first: number; second: number | null; winner: number | null; returning_team?: number };
type Ballot = { revision: number; rounds: Pairing[][] };
type Preview = { revision: number; teams: number[] };
type Change = { operation: 'publish_round'; teams: number[]; revision: number }
  | { operation: 'record_winner'; match: number; winner: number; revision: number }
  | { operation: 'record_returning_team'; team: number; revision: number };

export function FixtureBallot({ data, gameId }: { data: Snapshot; gameId: string }) {
  return <Panel title={gameId === 'jenga' ? 'Jenga matchups' : 'Team ballot'} className="ecc-fixture-panel" fullscreen>
    <div className="ecc-fixture-body"><div className="ecc-fixture-viewport">
      <GameBallot key={gameId} data={data} gameId={gameId} />
    </div></div>
  </Panel>;
}

const roundTitle = (pairs: Pairing[], index: number) => pairs.length === 1 ? 'Final' : `Round ${index + 1}`;

function GameBallot({ data, gameId }: { data: Snapshot; gameId: string }) {
  const client = useQueryClient();
  const key = ['event-fixture-ballot', data.event.id, gameId];
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pastRound, setPastRound] = useState<number | null>(null);
  const canDraw = isLead(data.role) || data.role === 'judge';
  const event_key = data.event.id;
  const game_key = gameId;
  const ballot = useQuery({
    queryKey: key, refetchInterval: 5000, gcTime: 0, retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase.rpc('event_ops_fixture_ballot', { event_key, game_key }).abortSignal(signal);
      if (result.error) throw result.error;
      return result.data as Ballot;
    },
  });
  const change = useMutation({
    mutationFn: async ({ operation, ...payload }: Change) => {
      const result = await supabase.rpc('event_ops_change_fixture_ballot', { event_key, game_key, operation, payload });
      if (result.error) throw result.error;
      return result.data as Ballot;
    },
    onSuccess: async next => {
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, next);
      setPreview(null);
    },
    onError: () => void ballot.refetch(),
  });
  const currentPreview = preview?.revision === ballot.data?.revision ? preview : null;

  const latestRound = ballot.data?.rounds.at(-1);
  const returningTeam = latestRound?.find(pair => pair.returning_team !== undefined)?.returning_team;
  const winner = latestRound?.length === 1 ? teamFor(data.teams,latestRound[0].winner) : undefined;
  useGameStage('fixtures',currentPreview && currentPreview.teams.length > 0 ? {
    heading:'Matchups drawn',
    lines:currentPreview.teams.flatMap((number,index,order) => index%2 ? [] : [
      order[index+1] === undefined ? `${teamFor(data.teams,number)?.name} · Bye` :
        `${teamFor(data.teams,number)?.name} vs ${teamFor(data.teams,order[index+1])?.name}`,
    ]),
  } : latestRound ? {
    heading:winner ? 'Winner' : roundTitle(latestRound,ballot.data!.rounds.length-1),
    team:winner?.name,
    lines:latestRound.map(pair => {
      const first = teamFor(data.teams,pair.first)?.name;
      const second = teamFor(data.teams,pair.second)?.name;
      const winner = teamFor(data.teams,pair.winner)?.name;
      const returning = teamFor(data.teams,pair.returning_team ?? null)?.name;
      return second ? `${first} vs ${second}${winner ? ` · ${winner} wins` : ''}${returning ? ` · ${returning} returns` : ''}` : `${first} · Bye`;
    }),
  } : undefined);

  if (ballot.isPending) return <p role="status">Loading fixtures…</p>;
  if (!ballot.data) return <div className="ecc-actions"><p role="alert">Couldn’t load the fixture draw.</p>
    <button onClick={() => void ballot.refetch()}>Try again</button></div>;

  const { rounds, revision } = ballot.data;
  const latestIndex = rounds.length - 1;
  const roundIndex = pastRound ?? latestIndex;
  const active = roundIndex === latestIndex;
  const latest = rounds[latestIndex];
  const visibleRound = rounds[roundIndex];
  const winners = latest
    ? latest.flatMap(pair => pair.winner === null ? [] : [pair.winner])
    : data.teams.map(team => team.number);
  const waiting = latest?.some(pair => pair.winner === null);
  const needsReturningTeam = !!latest && !waiting && returningTeam === undefined && (winners.length === 5 || winners.length === 3);
  const losingTeams = latest?.flatMap(pair => pair.second === null || pair.winner === null ? [] :
    [pair.winner === pair.first ? pair.second : pair.first]) ?? [];
  const eligible = returningTeam === undefined ? winners : [...winners,returningTeam];
  const champion = latest?.length === 1 ? latest[0].winner : null;
  const drawTitle = eligible.length === 2 ? 'Final' : `Round ${rounds.length + 1}`;
  const undrawn = currentPreview ? eligible.filter(number => !currentPreview.teams.includes(number)) : [];
  const ready = currentPreview !== null && undrawn.length === 0;
  const first = currentPreview && currentPreview.teams.length%2 ? teamFor(data.teams,currentPreview.teams.at(-1)) : undefined;
  const previewPairs = currentPreview?.teams.flatMap((number,index,order) => index%2 || (!ready && order[index+1] === undefined) ? [] : [{
    first:number,second:order[index+1] ?? null,winner:null,
  }]) ?? [];

  function draw() {
    setPreview({revision,teams:[]});
    change.reset();
  }

  return <div className="ecc-ballot">
    {currentPreview && <section className="ecc-ballot-round ecc-ballot-reveal" aria-label="Draw preview">
      <h3>{drawTitle} draw preview</h3>
      {!ready && <TeamWheelDraw key={revision} teams={data.teams} eligible={undrawn} first={first} disabled={change.isPending}
        title={first ? 'Draw the opponent' : 'Draw the first team'}
        label={first ? 'Spin for opponent' : 'Spin for first team'} onDraw={number => {
          const order = [...currentPreview.teams,number];
          const left = undrawn.filter(team => team !== number);
          if (order.length%2 === 0 && left.length === 1) order.push(left[0]);
          setPreview({revision,teams:order});
        }} />}
      {previewPairs.length > 0 && <Pairings data={data} pairs={previewPairs} />}
      <div className="ecc-actions">
        {ready && <button className="ecc-primary" disabled={change.isPending} onClick={() =>
          change.mutate({ operation: 'publish_round', revision, teams: currentPreview.teams })}>{change.isPending ? 'Saving…' : 'Save matchups'}</button>}
        <button disabled={change.isPending} onClick={() => setPreview(null)}>Discard preview</button>
      </div>
    </section>}
    {!currentPreview && <>
      {active && champion != null && <p className="ecc-ballot-champion">Winner: <TeamName team={teamFor(data.teams, champion)} /></p>}
      {visibleRound && <section key={roundIndex} className="ecc-ballot-round ecc-ballot-reveal" aria-label={roundTitle(visibleRound, roundIndex)}>
        <h3>{roundTitle(visibleRound, roundIndex)}</h3>
        <Pairings pairs={visibleRound} data={data} selectWinner={active && canDraw ? (match, winner) => {
          if (!change.isPending) change.mutate({ operation: 'record_winner', revision, match, winner });
        } : undefined} disabled={change.isPending} />
      </section>}
      {active && needsReturningTeam && <section className="ecc-ballot-round" aria-label="Second-chance draw">
        <p>Draw one team that lost in this round to join the {winners.length} winners.</p>
        {canDraw && <TeamWheelDraw key={`return:${revision}`} teams={data.teams} eligible={losingTeams} disabled={change.isPending}
          title="Second-chance draw" label="Spin for returning team"
          onDraw={team => change.mutate({operation:'record_returning_team',revision,team})} />}
      </section>}
      {active && returningTeam !== undefined && <p role="status"><TeamName team={teamFor(data.teams,returningTeam)} /> returns for the next round. {eligible.length} teams advance.</p>}
      {active && canDraw && !waiting && !needsReturningTeam && eligible.length >= 2 && <div className="ecc-actions ecc-ballot-draw">
        <button className="ecc-primary" disabled={change.isPending} onClick={draw}><Shuffle size={17} />
          {!latest ? 'Draw opening matchups' : eligible.length === 2 ? 'Draw final' : 'Draw next round'}
        </button>
      </div>}
      {active && canDraw && waiting && <p className="ecc-muted ecc-ballot-guidance">Record a winner for every match to draw the next round.</p>}
      {!rounds.length && (!canDraw || eligible.length < 2) &&
        <Empty>{eligible.length < 2 ? 'Add at least two teams to draw matchups.' : 'The opening matchups haven’t been drawn yet.'}</Empty>}
      {rounds.length > 1 && <nav className="ecc-ballot-navigation" aria-label="Fixture rounds">
        <button disabled={roundIndex <= 0 || change.isPending} onClick={() => setPastRound(roundIndex - 1)}><ChevronLeft size={17} /> Previous round</button>
        <span className="ecc-muted" aria-live="polite">{roundIndex + 1} of {rounds.length}</span>
        <button disabled={active || change.isPending} onClick={() => setPastRound(roundIndex + 1 === latestIndex ? null : roundIndex + 1)}>Next round <ChevronRight size={17} /></button>
      </nav>}
    </>}
    {change.isError && <p className="ecc-feedback ecc-feedback-error" role="alert">{
      'message' in change.error ? change.error.message : 'Couldn’t save the fixtures.'
    }</p>}
  </div>;
}

function Pairings({ pairs, data, selectWinner, disabled }: {
  pairs: Pairing[]; data: Snapshot; selectWinner?: (match: number, winner: number) => void; disabled?: boolean;
}) {
  return <ol className="ecc-ballot-matches">
    {pairs.map((pair, index) => {
      const first = teamFor(data.teams, pair.first);
      const second = teamFor(data.teams, pair.second);
      const winner = teamFor(data.teams, pair.winner);
      return <li key={pair.first}>
        <div className="ecc-ballot-pair"><TeamName team={first} />
          {second ? <><span className="ecc-muted">vs</span><TeamName team={second} /></> : <span className="ecc-pill">Bye · advances</span>}
        </div>
        {second && <>
          {winner && <p className="ecc-muted">Winner: {winner.name}</p>}
          {pair.returning_team !== undefined && <p className="ecc-muted">Returns through the draw · <TeamName team={teamFor(data.teams,pair.returning_team)} /></p>}
          {selectWinner && <div className="ecc-actions" aria-label={'Record winner for match ' + (index + 1)}>
            <button disabled={disabled || pair.winner === pair.first} onClick={() => selectWinner(index, pair.first)}>{first?.name} wins</button>
            <button disabled={disabled || pair.winner === second.number} onClick={() => selectWinner(index, second.number)}>{second.name} wins</button>
          </div>}
        </>}
      </li>;
    })}
  </ol>;
}
