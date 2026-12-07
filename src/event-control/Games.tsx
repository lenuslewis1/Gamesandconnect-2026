import { useState } from 'react';
import { isLead, rootEvent, rootsResultHint, standings, teamFor, type Game, type Save, type Score, type Snapshot } from './model';
import { Empty, Field, Form, NoteField, Panel, TeamName, TextField } from './ui';
import { StaffSelect } from './Programme';

export function Games({ data, save, userId }: { data: Snapshot; save: Save; userId: string }) {
  const [gameId, setGame] = useState(data.games[0]?.id ?? '');
  const game = data.games.find(row => row.id === gameId);
  const lead = isLead(data.role);
  return <>
    <Panel title="Game management" actions={lead && <details><summary>Add a game</summary><GameForm data={data} save={save} /></details>}>
      <nav className="ecc-games-nav" aria-label="Select game">
        {data.games.map(row => <button key={row.id} className={gameId === row.id ? 'ecc-primary' : ''} aria-pressed={gameId === row.id} onClick={() => setGame(row.id)}>{row.name}</button>)}
      </nav>
    </Panel>
    {game && <Panel title={game.name} key={game.id} fullscreen>
      <dl className="ecc-definition">
        <div><dt>Description</dt><dd>{game.description || 'Awaiting game brief'}</dd></div>
        <div><dt>Objectives</dt><dd>{game.objectives || 'Awaiting game brief'}</dd></div>
        <div><dt>Rules</dt><dd>{game.rules || 'Awaiting game brief'}</dd></div>
        <div><dt>Equipment</dt><dd>{game.equipment || 'Unspecified'}</dd></div>
        <div><dt>Facilitator</dt><dd>{data.staff.find(person => person.user_id === game.facilitator)?.name ?? 'Unassigned'}</dd></div>
        <div><dt>Participation</dt><dd>{game.participation || String(game.representatives)}{game.voluntary && ' · Volunteer consent required'}</dd></div>
      </dl>
      {lead && <details><summary>Edit game and representative requirements</summary><GameForm game={game} data={data} save={save} /></details>}
      <h3 className="ecc-spaced">Team captains and representatives</h3>
      <ul className="ecc-roster">{data.teams.map(team => {
        const representatives = data.representatives.filter(row => row.game === game.id && row.team === team.number);
        const editable = game.representatives > 0 && (lead || (data.role === 'facilitator' && game.facilitator === userId));
        const captain = data.people.find(person => person.id === team.captain)?.full_name;
        const members = data.people.filter(person => person.team === team.number && !representatives.some(row => row.person === person.id));
        const gameIndex = data.activities.findIndex(activity => activity.game === game.id);
        const adjacent = [data.activities[gameIndex - 1]?.game, data.activities[gameIndex + 1]?.game]
          .filter(id => id && data.games.some(row => row.id === id && row.strenuous));
        const consecutiveRisk = (id: string) => game.strenuous && gameIndex >= 0
          && data.representatives.some(row => row.person === id && adjacent.includes(row.game));
        return <li key={team.number} className="ecc-rep-row">
          <div><TeamName team={team} /><p className="ecc-muted">Captain {captain ?? 'unassigned'}</p></div>
          {game.representatives > 0 && <div><p>{representatives.length} / {game.representatives} assigned</p>
            {representatives.map(row => <p key={row.person} className="ecc-actions">
              {data.people.find(person => person.id === row.person)?.full_name ?? 'Participant'}
              {consecutiveRisk(row.person) && <span className="ecc-pill ecc-warning">Consecutive strenuous activities</span>}
              {editable && <button onClick={() => void save('representative', { game: game.id, person: row.person, command: 'remove' })}>Remove</button>}
            </p>)}
            {editable && members.length > 0 && representatives.length < game.representatives && <Form label="Assign representative" reset onSave={values => save('representative', { ...values, game: game.id })}>
              <Field label="Team member"><select name="person" required defaultValue=""><option value="" disabled>Select a member</option>
                {members.map(member => <option key={member.id} value={member.id}>{member.full_name}
                  {!data.representatives.some(row => row.person === member.id) ? ' · Has not represented' : ''}
                  {consecutiveRisk(member.id) ? ' · Strenuous activity adjacent' : ''}
                </option>)}</select></Field>
              {game.voluntary && <label className="ecc-check"><input type="checkbox" name="opted_in" value="true" required /> Volunteer confirmed their participation{game.strenuous ? ' and eligibility' : ''}</label>}
            </Form>}
          </div>}
        </li>;
      })}</ul>
    </Panel>}
  </>;
}

function GameForm({ game, data, save }: { game?: Game; data: Snapshot; save: Save }) {
  return <Form label={game ? 'Save game' : 'Add game'} reset={!game} onSave={values => save('game', { ...values, game: game?.id ?? crypto.randomUUID() })}>
    <div className="ecc-field-grid">
      <TextField label="Game name" name="name" value={game?.name} required />
      <Field label="Facilitator"><StaffSelect staff={data.staff} value={game?.facilitator} /></Field>
      <NoteField label="Description" name="description" value={game?.description} />
      <NoteField label="Objectives" name="objectives" value={game?.objectives} />
      <NoteField label="Rules" name="rules" value={game?.rules} />
      <NoteField label="Equipment" name="equipment" value={game?.equipment} />
      <Field label="Representatives per team"><input type="number" name="representatives" min={0} max={100} required defaultValue={game?.representatives ?? 0} /></Field>
      <TextField label="Participation instructions" name="participation" maxLength={500} value={game?.participation} />
    </div>
    <label className="ecc-check"><input type="checkbox" name="voluntary" value="true" defaultChecked={game?.voluntary} /> Voluntary participation</label>
    <label className="ecc-check"><input type="checkbox" name="strenuous" value="true" defaultChecked={game?.strenuous} /> Strenuous physical activity</label>
  </Form>;
}

export function Scoring({ data, save, userId }: { data: Snapshot; save: Save; userId: string }) {
  const reviewer = isLead(data.role) || data.role === 'judge';
  const allowedGames = data.games.filter(game => canSubmitGameScore(data, game, userId));
  const [gameId, setGameId] = useState('');
  const resultHint = rootsResultHint(data.event.id,gameId);
  return <>
    {allowedGames.length > 0 && <Panel title="Submit raw result" fullscreen>
      <Form label={resultHint ? 'Save result' : 'Submit for review'} reset onSave={async values => {
        const saved = await save('submit_score', values);
        if (saved) setGameId('');
        return saved;
      }}><div className="ecc-field-grid">
        <Field label="Game"><select name="game" required value={gameId} onChange={event => setGameId(event.target.value)}><option value="" disabled>Select game</option>
          {allowedGames.map(game => <option key={game.id} value={game.id}>{game.name}</option>)}</select></Field>
        <Field label="Team"><select name="team" required defaultValue=""><option value="" disabled>Select team</option>
          {data.teams.map(team => <option key={team.number} value={team.number}>{team.name}</option>)}</select></Field>
        <NoteField label="Raw result" name="raw" maxLength={500} required />
      </div></Form>
      {resultHint && <p className="ecc-muted">{resultHint}</p>}
    </Panel>}
    <Panel title="Score review" fullscreen>
      <p className="ecc-muted">Championship cap · {data.event.points_cap} points per team</p>
      {data.event.id === rootEvent && <p className="ecc-muted">Completing a game awards points from the recorded results. Resolve missing results or ties in the score sheet.</p>}
      {data.scores.length ? <ul className="ecc-roster">{data.scores.map(score => <li className="ecc-score-row" key={score.game + ':' + score.team}>
        <div><h3>{data.games.find(game => game.id === score.game)?.name ?? score.game}</h3>
          <TeamName team={teamFor(data.teams, score.team)} /><p>{score.raw}</p>{score.note && <p className="ecc-muted">{score.note}</p>}</div>
        <span className={'ecc-pill' + (score.status === 'approved' ? ' ecc-pill-green' : '')}>{score.status}{score.points === null ? '' : ' · ' + score.points + ' pts'}</span>
        {reviewer && <details><summary>{score.status === 'approved' ? 'Adjust' : 'Review'}</summary>
          <ScoreReview score={score} save={save} pointsCap={data.event.points_cap} />
        </details>}
      </li>)}</ul> : <Empty>No results submitted.</Empty>}
    </Panel>
  </>;
}

export function canSubmitGameScore(data: Snapshot, game: Game, userId: string) {
  return isLead(data.role) || data.role === 'judge' || (data.role === 'facilitator' && game.facilitator === userId);
}

export function ScoreReview({ score, save, pointsCap }: { score: Score; save: Save; pointsCap: number }) {
  return <Form key={score.updated_at} label="Record decision" onSave={values =>
    save('review_score', { ...values, game: score.game, team: score.team, updated_at: score.updated_at })}>
    <Field label="Decision"><select name="command" defaultValue="approve"><option value="approve">Approve</option><option value="reject">Reject</option></select></Field>
    <Field label="Championship points"><input name="points" type="number" min={0} max={pointsCap} defaultValue={score.points ?? 0} /></Field>
    <NoteField label="Reason for rejection or adjustment" name="note" maxLength={500} />
  </Form>;
}

export function Leaderboard({ data, save }: { data: Snapshot; save: Save }) {
  const hasScores = data.scores.some(score => score.status === 'approved');
  return <Panel title="Championship standings" fullscreen actions={(isLead(data.role) || data.role === 'technical') &&
    <button className="ecc-primary" onClick={() => void save('display', { command: 'leaderboard' })}>Publish to display</button>}>
    <p className="ecc-muted">Approved scores · {data.event.points_cap} points maximum</p>
    <ol className="ecc-ranking">{standings(data.teams, data.scores).map(team => <li key={team.number}>
      <span className="ecc-rank">{hasScores ? team.rank : '—'}</span><TeamName team={team} />
      <progress aria-label={team.name + ' points'} value={team.points} max={data.event.points_cap} /><strong>{team.points} pts</strong>
    </li>)}</ol>
    {!data.teams.length && <Empty>No teams yet.</Empty>}
  </Panel>;
}
