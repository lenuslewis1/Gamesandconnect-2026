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
      {canSubmitGameScore(data,game,userId) && eligibleTeams.length > 0 && <Form label="Save team result" reset
        onSave={values => save('submit_score',{game:game.id,team:values.team,raw:`${values.passes} passes`})}>
        <div className="ecc-field-grid">
          <Field label="Team"><select name="team" required defaultValue="">
            <option value="" disabled>Choose a team</option>
            {eligibleTeams.map(team => <option key={team.number} value={team.number}>{team.name}</option>)}
          </select></Field>
          <Field label="Total successful passes"><input type="number" name="passes" min={0} max={999999999} step={1} required /></Field>
        </div>
      </Form>}
    </div>
  </Panel>;
}
