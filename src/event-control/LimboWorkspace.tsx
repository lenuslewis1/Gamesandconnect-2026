import { canSubmitGameScore } from './Games';
import { useGameStage } from './GameProjection';
import type { Game, Save, Snapshot, Status } from './model';
import { limboPlayCue, limboPlayRules } from './rootsGameRules';
import { Field, Form, Panel } from './ui';

export function LimboWorkspace({ data, game, status, save, userId }: {
  data: Snapshot; game: Game; status?: Status; save: Save; userId: string;
}) {
  const playing = status === 'in_progress';
  const recorded = new Set(data.scores.filter(score => score.game === game.id && score.status === 'approved').map(score => score.team));
  const eligibleTeams = data.teams.filter(team => !recorded.has(team.number));
  useGameStage('play',playing ? {heading:limboPlayCue} : undefined);

  return <Panel title="Run Limbo" fullscreen>
    <div className="ecc-game-stage">
      <h3>{playing ? limboPlayCue : 'Form one long line'}</h3>
      <p>{limboPlayRules}</p>
      {canSubmitGameScore(data,game,userId) && eligibleTeams.length > 0 && <Form label="Save team result" reset onSave={values => {
        const raw = values.passes + (values.tie_break ? ` / ${values.tie_break}` : '');
        return save('submit_score',{game:game.id,team:values.team,raw});
      }}>
        <div className="ecc-field-grid">
          <Field label="Team"><select name="team" required defaultValue="">
            <option value="" disabled>Choose a team</option>
            {eligibleTeams.map(team => <option key={team.number} value={team.number}>{team.name}</option>)}
          </select></Field>
          <Field label="Total successful passes"><input type="number" name="passes" min={0} max={999999999} step={1} required /></Field>
          <Field label="Tie-break order (if needed)"><input type="number" name="tie_break" min={1} max={999999} step={1} /></Field>
        </div>
        <p>For tied teams, enter 1 for the team that placed first in the tie.</p>
      </Form>}
    </div>
  </Panel>;
}
