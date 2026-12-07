import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Shuffle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { isLead, teamFor, type Snapshot } from './model';
import { Empty, Field, Panel, TeamName } from './ui';

type Pairing = { first: number; second: number | null; winner: number | null };
type Ballot = { revision: number; rounds: Pairing[][] };
type Preview = { revision: number; teams: number[] };
type Change = { operation: 'publish_round'; teams: number[]; revision: number }
  | { operation: 'record_winner'; match: number; winner: number; revision: number };

export function FixtureBallot({ data }: { data: Snapshot }) {
  const [gameId, setGame] = useState(() => data.games.find(game => game.id === 'tug')?.id ?? data.games[0]?.id ?? '');
  return <Panel title="Team ballot" fullscreen>
    {data.games.length ? <>
      <Field label="Game"><select value={gameId} onChange={event => setGame(event.target.value)}>
        {data.games.map(game => <option value={game.id} key={game.id}>{game.name}</option>)}
      </select></Field>
      {gameId && <GameBallot key={gameId} data={data} gameId={gameId} />}
    </> : <Empty>Add a game before drawing matchups.</Empty>}
  </Panel>;
}

function GameBallot({ data, gameId }: { data: Snapshot; gameId: string }) {
  const client = useQueryClient();
  const key = ['event-fixture-ballot', data.event.id, gameId];
  const [preview, setPreview] = useState<Preview | null>(null);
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
  if (ballot.isPending) return <p role="status">Loading fixtures…</p>;
  if (!ballot.data) return <div className="ecc-actions"><p role="alert">Couldn’t load the fixture draw.</p>
    <button onClick={() => void ballot.refetch()}>Try again</button></div>;

  const { rounds, revision } = ballot.data;
  const latest = rounds.at(-1);
  const eligible = latest
    ? latest.flatMap(pair => pair.winner === null ? [] : [pair.winner])
    : data.teams.map(team => team.number);
  const waiting = latest?.some(pair => pair.winner === null);
  const champion = latest?.length === 1 ? latest[0].winner : null;
  const currentPreview = preview?.revision === revision ? preview : null;

  function draw() {
    const shuffled = [...eligible];
    for (let position = shuffled.length - 1; position > 0; position--) {
      const swap = Math.floor(Math.random() * (position + 1));
      [shuffled[position], shuffled[swap]] = [shuffled[swap], shuffled[position]];
    }
    setPreview({ revision, teams: shuffled });
    change.reset();
  }

  return <div className="ecc-ballot">
    {champion != null && <p className="ecc-ballot-champion">Winner: <TeamName team={teamFor(data.teams, champion)} /></p>}
    {rounds.map((pairs, index) => {
      const active = index === rounds.length - 1;
      const title = pairs.length === 1 ? 'Final' : 'Round ' + (index + 1);
      return <section key={index} className="ecc-ballot-round">
        <h3>{title}</h3>
        <Pairings pairs={pairs} data={data} selectWinner={active && canDraw ? (match, winner) => {
          if (!change.isPending) change.mutate({ operation: 'record_winner', revision, match, winner });
        } : undefined} disabled={change.isPending} />
      </section>;
    })}
    {canDraw && !waiting && eligible.length >= 2 && <div className="ecc-actions">
      <button className="ecc-primary" disabled={change.isPending} onClick={draw}><Shuffle size={17} />
        {currentPreview ? 'Redraw preview' : !latest ? 'Draw opening matchups' : eligible.length === 2 ? 'Draw final' : 'Draw next round'}
      </button>
    </div>}
    {canDraw && waiting && <p className="ecc-muted">Record a winner for every match to draw the next round.</p>}
    {!rounds.length && (!canDraw || eligible.length < 2) &&
      <Empty>{eligible.length < 2 ? 'Add at least two teams to draw matchups.' : 'The opening matchups haven’t been drawn yet.'}</Empty>}
    {currentPreview && <section className="ecc-ballot-round" aria-label="Draw preview">
      <h3>Draw preview</h3>
      <Pairings data={data} pairs={currentPreview.teams.flatMap((first, index, order) => index % 2 ? [] : [{
        first, second: order[index + 1] ?? null, winner: null,
      }])} />
      <div className="ecc-actions">
        <button className="ecc-primary" disabled={change.isPending} onClick={() =>
          change.mutate({ operation: 'publish_round', revision, teams: currentPreview.teams })}>Save matchups</button>
        <button disabled={change.isPending} onClick={() => setPreview(null)}>Discard preview</button>
      </div>
    </section>}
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
          {selectWinner && <div className="ecc-actions" aria-label={'Record winner for match ' + (index + 1)}>
            <button disabled={disabled || pair.winner === pair.first} onClick={() => selectWinner(index, pair.first)}>{first?.name} wins</button>
            <button disabled={disabled || pair.winner === second.number} onClick={() => selectWinner(index, second.number)}>{second.name} wins</button>
          </div>}
        </>}
      </li>;
    })}
  </ol>;
}
