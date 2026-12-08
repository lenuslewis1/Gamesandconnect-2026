import { useEffect, useRef, useState } from 'react';
import { useConfirm } from './ConfirmDialog';
import { canSubmitGameScore, ScoreReview } from './Games';
import { isLead, rootEvent, rootsResultHint, standings, teamFor, type Save, type Score, type Snapshot } from './model';
import { Empty, Field, Form, NoteField, Panel, TeamName, TextField } from './ui';

type Cell = { gameId: string; teamNumber: number };
const cellKey = (game: string, team: number) => game + ':' + team;

function scoreLabel(score: Score | undefined) {
  if (!score) return '—';
  if (score.status === 'approved') return String(score.points);
  return score.status === 'submitted' ? 'Pending' : 'Rejected';
}

export function ScoreSheet({ data, save, userId }: { data: Snapshot; save: Save; userId: string }) {
  const confirm = useConfirm();
  const [selected, setSelected] = useState<Cell | null>(null);
  const editor = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const lead = isLead(data.role);
  const review = lead || data.role === 'judge';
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

  async function resetScores(scope: 'score' | 'game' | 'event', gameId?: string, teamNumber?: number) {
    const affected = data.scores.filter(score =>
      (!gameId || score.game === gameId) && (teamNumber === undefined || score.team === teamNumber));
    if (!affected.length) return false;
    const gameName = games.find(item => item.id === gameId)?.name;
    const teamName = teamNumber === undefined ? undefined : teamFor(data.teams,teamNumber)?.name;
    const target = teamName ? `${teamName}’s result for ${gameName}` :
      gameName ? `all results for ${gameName}` : 'all results for this event';
    const ranking = scope === 'score' && gameId && gameId !== 'chants' && rootsResultHint(data.event.id,gameId)
      ? ' Automatic points for that game will recalculate once replacement results are saved.' : '';
    if (!await confirm({title:`Reset ${target}?`,description:`This removes saved results and championship points.${ranking}`,
      action:'Reset scores',destructive:true})) return false;
    const expected = affected.map(({game,team,updated_at}) => ({game,team,updated_at}));
    const saved = await save('reset_scores',{scope,game:gameId,team:teamNumber,expected});
    if (saved && (!gameId || selected?.gameId === gameId)) {
      setSelected(null);
      if (scope === 'score') trigger.current?.focus();
    }
    return saved;
  }

  return <Panel title="Score sheet" fullscreen actions={lead && data.scores.length > 0 &&
    <details><summary>Reset scores</summary>
      <Form label="Reset selected scores" onSave={values => values.target === 'event'
        ? resetScores('event')
        : resetScores('game',values.target.slice('game:'.length))}>
        <Field label="Scores to reset"><select name="target" required defaultValue="">
          <option value="" disabled>Choose a game or the entire event</option>
          {games.filter(item => data.scores.some(score => score.game === item.id))
            .map(item => <option key={item.id} value={`game:${item.id}`}>{item.name}</option>)}
          <option value="event">Entire event</option>
        </select></Field>
      </Form>
    </details>}>
    <p className="ecc-muted">Approved championship points · {data.event.points_cap} maximum per team{review && ' · Select a team’s game cell to enter points'}</p>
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
                {editable ? <button type="button" aria-label={row.name + ', ' + item.name + ': ' + (score ? cellLabel : review ? 'enter points' : 'enter result')}
                  aria-expanded={selected?.gameId === item.id && selected.teamNumber === row.number}
                  onClick={event => { trigger.current = event.currentTarget; setSelected({ gameId: item.id, teamNumber: row.number }); }}>
                  {!score && review ? 'Enter points' : cellLabel}
                </button> : cellLabel}
              </td>;
            })}
            <td className="ecc-score-total">{totals.get(row.number) ?? 0}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {game && team && canSubmitGameScore(data,game,userId) && <section key={cellKey(game.id,team.number)}
        className="ecc-score-editor" ref={editor} tabIndex={-1} aria-label="Edit team game score">
        <header><h3>{team.name} · {game.name}</h3><div className="ecc-actions">
          {lead && result && <button type="button" onClick={() => void resetScores('score',game.id,team.number)}>Reset this score</button>}
          <button onClick={() => { setSelected(null); trigger.current?.focus(); }}>Close score editor</button>
        </div></header>
        {result && <p><strong>Raw result</strong> · {result.raw}</p>}
        {result?.note && <p className="ecc-muted">{result.note}</p>}
        {review && <Form key={`points:${result?.updated_at ?? ''}`} label="Save points" onSave={values => save('record_score_points', {
          ...values, game: game.id, team: team.number, updated_at: result?.updated_at ?? null,
        })}>
          <Field label="Championship points"><input name="points" type="number" min={0} max={data.event.points_cap} step={1} required defaultValue={result?.points ?? ''} /></Field>
          {!result && <>
            <TextField label="Raw result (optional)" name="raw" maxLength={500} />
            {resultHint && <p className="ecc-muted">Include the raw result if the game should still rank the other teams automatically. {resultHint}</p>}
          </>}
          <NoteField label={result?.status === 'approved' ? 'Reason for adjustment' : 'Note (optional)'} name="note" required={result?.status === 'approved'} maxLength={500} />
        </Form>}
        {result?.status !== 'approved' && <details open={!review}><summary>Record a raw result</summary><Form key={result?.updated_at} label={resultHint ? 'Save result' : 'Submit for review'}
          onSave={values => save('submit_score', { game: game.id, team: team.number, raw: values.raw })}>
          {resultHint && <p className="ecc-muted">{resultHint}</p>}
          <NoteField label="Raw result" name="raw" value={result?.raw} required maxLength={500} />
        </Form></details>}
        {result && review && <details><summary>Review or reject result</summary><ScoreReview score={result} save={save} pointsCap={data.event.points_cap} /></details>}
      </section>}
    </>}
  </Panel>;
}
