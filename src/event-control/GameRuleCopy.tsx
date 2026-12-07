import type { rootsGameRules } from './rootsGameRules';

export function GameRuleCopy({ rules }: { rules: typeof rootsGameRules[number] }) {
  return <>
    <p>{rules.howToPlay}</p>
    <p><strong>Scoring</strong> {rules.scoring}</p>
  </>;
}
