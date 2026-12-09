import { useState } from 'react';
import { Link } from 'react-router-dom';
import { controlPath, isLead, type Game, type Save, type Snapshot } from './model';
import { Field, Form, Panel } from './ui';

export function JengaScoring({ data, game, save }: { data: Snapshot; game: Game; save: Save }) {
  const [remaining, setRemaining] = useState<Record<number, string>>({});
  const complete = data.teams.length > 0 && data.teams.every(team => remaining[team.number] !== undefined && remaining[team.number] !== '');
  const total = data.teams.reduce((sum, team) => sum + Number(remaining[team.number] || 0), 0);
  const saved = data.scores.filter(score => score.game === game.id);
  const awarded = saved.some(score => /^\d+ remaining$/.test(score.raw));

  return <Panel title="Jenga survivor scoring">
    <p>Count the participants still standing on each team. Award points when fewer than 10 remain across all teams.</p>
    {saved.length ? <p className="ecc-muted">{awarded ? 'Survivor points have been awarded.' :
      'Jenga already has saved results.'}{!awarded && isLead(data.role) && <>
        {' '}If these are test results, use <Link to={`${controlPath}/${data.event.id}/dashboard`}>Score sheet</Link> to reset Jenga’s scores.
      </>}</p> :
      data.teams.length ? <Form label="Award Jenga points" disabled={!complete || total >= 10}
        onSave={() => save('award_jenga_survivors',{
          survivors:data.teams.map(team => ({team:team.number,remaining:Number(remaining[team.number])})),
        })}>
        <div className="ecc-field-grid">
          {data.teams.map(team => <Field key={team.number} label={`${team.name} participants remaining`}>
            <input type="number" inputMode="numeric" min={0} max={game.representatives} step={1} required
              value={remaining[team.number] ?? ''}
              onChange={event => setRemaining(previous => ({...previous,[team.number]:event.target.value}))} />
          </Field>)}
        </div>
        <p role="status">{complete ? `${total} participants remaining across all teams.` : 'Enter a count for every team, including zero.'}</p>
      </Form> : <p className="ecc-muted">Add teams before recording scores.</p>}
  </Panel>;
}
