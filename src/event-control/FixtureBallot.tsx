import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Shuffle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useGameStage } from './GameProjection';
import { TeamWheelDraw } from './TeamWheelDraw';
import { isLead, teamFor, type Snapshot } from './model';
import { Empty, Field, Form, Panel, TeamName } from './ui';

type Pairing = { first: number; second: number | null; winner: number | null; returning_team?: number };
type Ballot = { revision: number; rounds: Pairing[][]; nominees?: Record<number, string> };
type Preview = { revision: number; teams: number[] };
type FitnessStation = { id: 'push-ups' | 'squats' | 'plank'; name: string; cue: string };
type Change = { operation: 'publish_round'; teams: number[]; revision: number }
  | { operation: 'record_winner'; match: number; winner: number; revision: number }
  | { operation: 'record_returning_team'; team: number; revision: number }
  | { operation: 'set_nominee'; team: number; person: string; revision: number };

export function FixtureBallot({ data, gameId, station }: { data: Snapshot; gameId: string; station?: FitnessStation }) {
  const ballotKey = station ? `${gameId}:${station.id}` : gameId;
  return <Panel title={station ? `${station.name} knockout` : gameId === 'jenga' ? 'Jenga matchups' : 'Team ballot'} className="ecc-fixture-panel" fullscreen>
    {data.event.id === 'roots-2026' && gameId === 'tug' &&
      <p>Record each match winner to add 5 points automatically. A loss earns 0 points. Byes and second-chance draws earn no points.</p>}
    <div className="ecc-fixture-body"><div className="ecc-fixture-viewport">
      <GameBallot key={ballotKey} data={data} gameId={gameId} station={station} />
    </div></div>
  </Panel>;
}

const roundTitle = (pairs: Pairing[], index: number) => pairs.length === 1 ? 'Final' : `Round ${index + 1}`;

function GameBallot({ data, gameId, station }: { data: Snapshot; gameId: string; station?: FitnessStation }) {
  const client = useQueryClient();
  const key = ['event-fixture-ballot', data.event.id, gameId, station?.id];
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pastRound, setPastRound] = useState<number | null>(null);
  const canDraw = isLead(data.role) || data.role === 'judge';
  const event_key = data.event.id;
  const game_key = gameId;
  const ballot = useQuery({
    queryKey: key, refetchInterval: 5000, gcTime: 0, retry: false,
    queryFn: async ({ signal }) => {
      const query = station ? supabase.rpc('event_ops_fitness_ballot', { event_key, station_key:station.id }) :
        supabase.rpc('event_ops_fixture_ballot', { event_key, game_key });
      const result = await query.abortSignal(signal);
      if (result.error) throw result.error;
      return result.data as Ballot;
    },
  });
  const change = useMutation({
    mutationFn: async ({ operation, ...payload }: Change) => {
      const result = await (station ?
        supabase.rpc('event_ops_change_fitness_ballot', { event_key, station_key:station.id, operation, payload }) :
        supabase.rpc('event_ops_change_fixture_ballot', { event_key, game_key, operation, payload }));
      if (result.error) throw result.error;
      return result.data as Ballot;
    },
    onSuccess: async next => {
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, next);
      void client.invalidateQueries({queryKey:['event-control',data.event.id]});
      setPreview(null);
    },
    onError: () => void ballot.refetch(),
  });
  const currentPreview = preview?.revision === ballot.data?.revision ? preview : null;

  const latestRound = ballot.data?.rounds.at(-1);
  const returningTeam = latestRound?.find(pair => pair.returning_team !== undefined)?.returning_team;
  const winner = latestRound?.length === 1 ? teamFor(data.teams,latestRound[0].winner) : undefined;
  const stageTitle = (title: string) => station ? `${station.name} · ${title}` : title;
  useGameStage('fixtures',currentPreview && currentPreview.teams.length > 0 ? {
    heading:stageTitle('Matchups drawn'),
    lines:currentPreview.teams.flatMap((number,index,order) => index%2 ? [] : [
      order[index+1] === undefined ? `${teamFor(data.teams,number)?.name} · Bye` :
        `${teamFor(data.teams,number)?.name} vs ${teamFor(data.teams,order[index+1])?.name}`,
    ]),
  } : latestRound ? {
    heading:stageTitle(winner ? 'Winner' : roundTitle(latestRound,ballot.data!.rounds.length-1)),
    detail:station?.cue,
    team:winner?.name,
    lines:latestRound.map(pair => {
      const first = teamFor(data.teams,pair.first)?.name;
      const second = teamFor(data.teams,pair.second)?.name;
      const winner = teamFor(data.teams,pair.winner)?.name;
      const returning = teamFor(data.teams,pair.returning_team ?? null)?.name;
      return second ? `${first} vs ${second}${winner ? ` · ${winner} wins` : ''}${returning ? ` · ${returning} returns` : ''}` : `${first} · Bye`;
    }),
  } : station ? { heading:stageTitle('Knockout'), detail:station.cue } : undefined);

  if (ballot.isPending) return <p role="status">Loading fixtures…</p>;
  if (!ballot.data) return <div className="ecc-actions"><p role="alert">Couldn’t load the fixture draw.</p>
    <button onClick={() => void ballot.refetch()}>Try again</button></div>;

  const { rounds, revision, nominees } = ballot.data;
  const latestIndex = rounds.length - 1;
  const roundIndex = pastRound ?? latestIndex;
  const active = roundIndex === latestIndex;
  const latest = rounds[latestIndex];
  const visibleRound = rounds[roundIndex];
  const winners = latest
    ? latest.flatMap(pair => pair.winner === null ? [] : [pair.winner])
    : data.teams.map(team => team.number);
  const waiting = latest?.some(pair => pair.winner === null);
  const needsReturningTeam = !station && !!latest && !waiting && returningTeam === undefined && (winners.length === 5 || winners.length === 3);
  const losingTeams = latest?.flatMap(pair => pair.second === null || pair.winner === null ? [] :
    [pair.winner === pair.first ? pair.second : pair.first]) ?? [];
  const eligible = returningTeam === undefined ? winners : [...winners,returningTeam];
  const champion = latest?.length === 1 ? latest[0].winner : null;
  const drawTitle = eligible.length === 2 ? 'Final' : `Round ${rounds.length + 1}`;
  const undrawn = currentPreview ? eligible.filter(number => !currentPreview.teams.includes(number)) : [];
  const ready = currentPreview !== null && undrawn.length === 0;
  const first = currentPreview && currentPreview.teams.length%2 ? teamFor(data.teams,currentPreview.teams.at(-1) ?? null) : undefined;
  const previewPairs = currentPreview?.teams.flatMap((number,index,order) => index%2 || (!ready && order[index+1] === undefined) ? [] : [{
    first:number,second:order[index+1] ?? null,winner:null,
  }]) ?? [];

  function draw() {
    setPreview({revision,teams:[]});
    change.reset();
  }

  return <div className="ecc-ballot">
    {station && <p>{station.cue} Only the winner of each match advances.</p>}
    {station && !currentPreview && isLead(data.role) && <FitnessNominees data={data} ballot={ballot.data}
      onSave={async (team, person) => {
        try {
          await change.mutateAsync({operation:'set_nominee',revision,team,person});
          return true;
        } catch {
          return false;
        }
      }} disabled={change.isPending} />}
    {currentPreview && <section className="ecc-ballot-round ecc-ballot-reveal" aria-label="Draw preview">
      <h3>{drawTitle} draw preview</h3>
      {!ready && <TeamWheelDraw key={revision} teams={data.teams} eligible={undrawn} first={first} disabled={change.isPending}
        title={stageTitle(first ? 'Draw the opponent' : 'Draw the first team')} spinningTitle={stageTitle('Drawing a team')}
        label={first ? 'Spin for opponent' : 'Spin for first team'} onDraw={number => {
          const order = [...currentPreview.teams,number];
          const left = undrawn.filter(team => team !== number);
          if (order.length%2 === 0 && left.length === 1) order.push(left[0]);
          setPreview({revision,teams:order});
        }} />}
      {previewPairs.length > 0 && <Pairings data={data} pairs={previewPairs} nominees={nominees} />}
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
        <Pairings pairs={visibleRound} data={data} nominees={nominees} selectWinner={active && canDraw ? (match, winner) => {
          if (!change.isPending) change.mutate({ operation: 'record_winner', revision, match, winner });
        } : undefined} disabled={change.isPending} />
      </section>}
      {active && needsReturningTeam && <section className="ecc-ballot-round" aria-label="Second-chance draw">
        <p>Draw one team that lost in this round to join the {winners.length} winners.</p>
        {canDraw && <TeamWheelDraw key={`return:${revision}`} teams={data.teams} eligible={losingTeams} disabled={change.isPending}
          title={stageTitle('Second-chance draw')} spinningTitle={stageTitle('Drawing a team')} label="Spin for returning team"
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

export function FitnessNominees({ data, ballot, onSave, disabled }: {
  data: Snapshot; ballot: Ballot; onSave: (team: number, person: string) => Promise<boolean>; disabled: boolean;
}) {
  const [selectedTeam, setSelectedTeam] = useState('');
  const team = data.teams.find(item => String(item.number) === selectedTeam);
  const nominee = team && ballot.nominees?.[team.number];
  const members = team ? data.people.filter(person => person.team === team.number && person.attendance !== 'No') : [];
  const locked = nominee && team && ballot.rounds.some(round => round.some(pair =>
    pair.second !== null && pair.winner !== null && (pair.first === team.number || pair.second === team.number)));
  return <details>
    <summary>Team nominees</summary>
    <Field label="Team for this exercise"><select value={selectedTeam} disabled={disabled} onChange={event => setSelectedTeam(event.target.value)}>
      <option value="">Choose a team</option>
      {data.teams.map(item => <option key={item.number} value={item.number}>{item.name}{ballot.nominees?.[item.number] ? ' · nominated' : ''}</option>)}
    </select></Field>
    {team && (locked ? <p>{members.find(person => person.id === nominee)?.full_name ?? 'Nominee recorded'} has already competed in this exercise.</p> :
      members.length ? <Form key={`${team.number}:${nominee ?? ''}`} label="Save nominee"
        onSave={values => disabled ? Promise.resolve(false) : onSave(team.number,values.nominee)}>
        <Field label="Nominee"><select name="nominee" required defaultValue={nominee ?? ''} disabled={disabled}>
          <option value="">Choose a volunteer</option>
          {members.map(person => <option key={person.id} value={person.id}>{person.full_name}</option>)}
        </select></Field>
      </Form> : <p>No participants are assigned to this team yet.</p>)}
  </details>;
}

function Pairings({ pairs, data, nominees, selectWinner, disabled }: {
  pairs: Pairing[]; data: Snapshot; nominees?: Ballot['nominees']; selectWinner?: (match: number, winner: number) => void; disabled?: boolean;
}) {
  const nomineeFor = (team: number) => data.people.find(person => person.id === nominees?.[team])?.full_name;
  return <ol className="ecc-ballot-matches">
    {pairs.map((pair, index) => {
      const first = teamFor(data.teams, pair.first);
      const second = teamFor(data.teams, pair.second);
      const winner = teamFor(data.teams, pair.winner);
      return <li key={pair.first}>
        <div className="ecc-ballot-pair">
          <div><TeamName team={first} />{nomineeFor(pair.first) && <p>{nomineeFor(pair.first)}</p>}</div>
          {second ? <><span className="ecc-muted">vs</span>
            <div><TeamName team={second} />{nomineeFor(second.number) && <p>{nomineeFor(second.number)}</p>}</div></> :
            <span className="ecc-pill">Bye · advances</span>}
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
