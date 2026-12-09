import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useGameStage } from './GameProjection';
import { controlPath, isLead, type Save, type Snapshot, type Status } from './model';
import { limboPlayCue, limboPlayRules } from './rootsGameRules';
import { Field, Form, Panel } from './ui';

export function LimboWorkspace({ data, status, save }: {
  data: Snapshot; status?: Status; save: Save;
}) {
  const [remaining, setRemaining] = useState<Record<number, string>>({});
  const playing = status === 'in_progress';
  const canScore = isLead(data.role) || data.role === 'judge';
  const complete = data.teams.length > 0 && data.teams.every(team => Boolean(remaining[team.number]));
  const total = data.teams.reduce((sum, team) => sum + Number(remaining[team.number] || 0), 0);
  const saved = data.scores.filter(score => score.game === 'limbo');
  const awarded = saved.some(score => /^\d+ remaining$/.test(score.raw));
  useGameStage('play',playing ? {heading:limboPlayCue} : undefined);

  return <Panel title="Run Limbo" fullscreen>
    <div className="ecc-game-stage">
      <h3>{playing ? limboPlayCue : 'Form one long line'}</h3>
      <p>{limboPlayRules}</p>
      {canScore && <>
        <h3>Limbo survivor scoring</h3>
        <p>Count the participants still standing on each team. Award one point per participant once fewer than 10 remain across all teams.</p>
        {saved.length ? <p>{awarded ? 'Survivor points have been awarded.' : 'Limbo already has saved results.'}
          {!awarded && isLead(data.role) && <> If these are test results, use <Link to={`${controlPath}/${data.event.id}/dashboard`}>Score sheet</Link> to reset Limbo’s scores.</>}
        </p> : data.teams.length ? <Form label="Award Limbo points" disabled={!complete || total >= 10}
          onSave={() => save('award_limbo_survivors',{
            survivors:data.teams.map(team => ({team:team.number,remaining:Number(remaining[team.number])})),
          })}>
          <div className="ecc-field-grid">
            {data.teams.map(team => <Field key={team.number} label={`${team.name} participants remaining`}>
              <input type="number" inputMode="numeric" min={0} max={9} step={1} required value={remaining[team.number] ?? ''}
                onChange={event => setRemaining(previous => ({...previous,[team.number]:event.target.value}))} />
            </Field>)}
          </div>
          <p role="status">{complete ? `${total} participants remaining across all teams.` : 'Enter a count for every team, including zero.'}</p>
        </Form> : <p>Add teams before recording scores.</p>}
      </>}
    </div>
  </Panel>;
}
