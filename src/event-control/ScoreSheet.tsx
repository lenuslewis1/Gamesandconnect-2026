import { useEffect, useRef, useState } from 'react';
import { canSubmitGameScore, ScoreReview } from './Games';
import { isLead, rootEvent, rootsResultHint, standings, teamFor, type Save, type Score, type Snapshot } from './model';
import { Empty, Form, NoteField, Panel, TeamName } from './ui';

type Cell = { gameId: string; teamNumber: number };
const cellKey = (game: string, team: number) => game + ':' + team;

function scoreLabel(score: Score | undefined) {
  if (!score) return '—';
  if (score.status === 'approved') return String(score.points);
  return score.status === 'submitted' ? 'Pending' : 'Rejected';
}

export function ScoreSheet({ data, save, userId }: { data: Snapshot; save: Save; userId: string }) {
  const [selected, setSelected] = useState<Cell | null>(null);
  const editor = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const review = isLead(data.role) || data.role === 'judge';
  const byGameAndTeam = new Map(data.scores.map(score => [cellKey(score.game, score.team), score]));
  const totals = new Map(standings(data.teams, data.scores).map(team => [team.number, team.points]));
  const gameOrder = data.activities.flatMap(activity => activity.game ? [activity.game] : []);
  const orderOf = (id: string) => {
    const index = gameOrder.indexOf(id);
    return index === -1 ? gameOrder.length : index;
  };
  const games = [...data.games].sort((a, b) => orderOf(a.id) - orderOf(b.id) || a.name.localeCompare(b.name));
  const game = games.find(item => item.id === selected?.gameId);
  const team = selected ? teamFor(data.teams, selected.teamNumber) : undefined;
  const result = game && team ? byGameAndTeam.get(cellKey(game.id,team.number)) : undefined;
  const resultHint = game ? rootsResultHint(data.event.id,game.id) : null;

  useEffect(() => {
    if (!selected) return;
    editor.current?.focus();
  }, [selected]);

  return <Panel title="Score sheet" fullscreen>
    <p className="ecc-muted">Approved championship points · {data.event.points_cap} maximum per team</p>
    {data.event.id === rootEvent && <p className="ecc-muted">Championship points are awarded automatically once every team’s valid result is saved and any ties are resolved. If an activity has already been marked complete, saving the remaining results also awards points.</p>}
    {!games.length || !data.teams.length ? <Empty>Add games and teams to start scoring.</Empty> : <>
      <div className="ecc-score-grid" role="region" aria-label="Team scores by game" tabIndex={0}>
        <table>
          <thead><tr><th scope="col">Team</th>{games.map(item => <th scope="col" key={item.id}>{item.name}</th>)}<th scope="col">Total</th></tr></thead>
          <tbody>{data.teams.map(row => <tr key={row.number}>
            <th scope="row"><TeamName team={row} /></th>
            {games.map(item => {
              const score = byGameAndTeam.get(cellKey(item.id,row.number));
              const editable = canSubmitGameScore(data,item,userId) && (score?.status !== 'approved' || review);
              const label = scoreLabel(score);
              const correct = item.id === 'charades' && score?.status === 'submitted' && /^\d+ correct$/.test(score.raw) ? score.raw : null;
              const cellLabel = correct ? `${correct} · ${label}` : label;
              return <td key={item.id} data-status={score?.status}>
                {editable ? <button type="button" aria-label={row.name + ', ' + item.name + ': ' + (score ? cellLabel : 'enter result')}
                  aria-expanded={selected?.gameId === item.id && selected.teamNumber === row.number}
                  onClick={event => { trigger.current = event.currentTarget; setSelected({ gameId: item.id, teamNumber: row.number }); }}>{cellLabel}</button> : cellLabel}
              </td>;
            })}
            <td className="ecc-score-total">{totals.get(row.number) ?? 0}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {game && team && canSubmitGameScore(data,game,userId) && <section key={cellKey(game.id,team.number)}
        className="ecc-score-editor" ref={editor} tabIndex={-1} aria-label="Edit team game score">
        <header><h3>{team.name} · {game.name}</h3><button onClick={() => { setSelected(null); trigger.current?.focus(); }}>Close score editor</button></header>
        {result && <p><strong>Raw result</strong> · {result.raw}</p>}
        {result?.note && <p className="ecc-muted">{result.note}</p>}
        {result?.status !== 'approved' && <Form key={result?.updated_at} label={resultHint ? 'Save result' : 'Submit for review'}
          onSave={values => save('submit_score', { game: game.id, team: team.number, raw: values.raw })}>
          {resultHint && <p className="ecc-muted">{resultHint}</p>}
          <NoteField label="Raw result" name="raw" value={result?.raw} required maxLength={500} />
        </Form>}
        {result && review && <ScoreReview score={result} save={save} pointsCap={data.event.points_cap} />}
      </section>}
    </>}
  </Panel>;
}
