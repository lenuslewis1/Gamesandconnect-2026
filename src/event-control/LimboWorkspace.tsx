import { useGameStage } from './GameProjection';
import { isLead, type Save, type Snapshot, type Status } from './model';
import { limboPlayCue, limboPlayRules } from './rootsGameRules';
import { Field, Form, Panel, TeamName } from './ui';

export function LimboWorkspace({ data, status, save }: {
  data: Snapshot; status?: Status; save: Save;
}) {
  const playing = status === 'in_progress';
  const canScore = isLead(data.role) || data.role === 'judge';
  useGameStage('play',playing ? {heading:limboPlayCue} : undefined);

  return <Panel title="Run Limbo" fullscreen>
    <div className="ecc-game-stage">
      <h3>{playing ? limboPlayCue : 'Form one long line'}</h3>
      <p>{limboPlayRules}</p>
      {canScore && <>
        <h3>Limbo team scores</h3>
        <p>Each participating team earns 3 points, plus 1 point for each successful pass by its three participants. Enter the team’s total passes so far.</p>
        {data.teams.map(team => {
          const score = data.scores.find(item => item.game === 'limbo' && item.team === team.number);
          const passes = score?.raw.match(/^(\d+) passes \+ 3 participation$/)?.[1];
          return <Form key={`${team.number}:${score?.updated_at ?? ''}`} label={score ? 'Update team points' : 'Award team points'}
            onSave={values => save('record_limbo_points',{
              team:team.number,passes:values.passes,updated_at:score?.updated_at ?? null,
            })}>
            <h3><TeamName team={team} /></h3>
            {score && <p>Saved score · {score.points ?? 0} points{passes === undefined ? ` · ${score.raw}` : ''}</p>}
            <Field label={`${team.name} total successful passes`}>
              <input type="number" name="passes" min={0} max={999999} step={1} required defaultValue={passes ?? ''} />
            </Field>
          </Form>;
        })}
        {!data.teams.length && <p>Add teams before recording scores.</p>}
      </>}
    </div>
  </Panel>;
}
