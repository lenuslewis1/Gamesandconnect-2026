import { useState } from 'react';
import { Link } from 'react-router-dom';
import { GameForm } from './Games';
import { eventRules } from './eventRules';
import { controlPath, gameView, rootEvent, displayPath, isLead, type Save, type Snapshot } from './model';
import { Panel } from './ui';

export function RulesContent({ rule }: { rule: typeof eventRules[number] }) {
  return <div className="ecc-rules-copy">
    <p>{rule.participation}</p>
    <ul>{rule.lines.map(line=><li key={line}>{line}</li>)}</ul>
  </div>;
}

export function RulesTab({data,save}:{data:Snapshot;save:Save}) {
  if (data.event.id === rootEvent) return <RootsRules data={data} save={save}/>;
  const order = [...new Set([...data.activities.map(a=>a.game),...data.games.map(g=>g.id)])];
  return <>
    <Panel title="Rules & scoring"><p>Review the games in programme order. Enter points in the score sheet or submit results for review. Each team can earn up to {data.event.points_cap} points across all games.</p></Panel>
    {order.map(id=>{
      const game = data.games.find(g=>g.id===id);
      if (!game) return null;
      return <Panel key={game.id} title={game.name} actions={<Link className="ecc-button" to={controlPath+'/'+data.event.id+'/'+gameView(game.id)}>Open game</Link>}>
        <p className="ecc-preline">{game.rules || game.description || 'Add rules and scoring details before the round.'}</p>
        {game.equipment && <p className="ecc-muted">Equipment · {game.equipment}</p>}
        {isLead(data.role) && <details className="ecc-add"><summary>Edit game brief</summary><GameForm data={data} save={save} game={game}/></details>}
      </Panel>;
    })}
  </>;
}

function RootsRules({data,save}:{data:Snapshot;save:Save}) {
  const [selected,setSelected]=useState<string>('general');
  const [publishing,setPublishing]=useState(false);
  const rule=eventRules.find(item=>item.id===selected)!;
  const canPublish=isLead(data.role)||data.role==='technical';
  const onDisplay=data.display?.mode==='rules' && data.display.rules===rule.id;
  async function publish() {
    setPublishing(true);
    try {await save('publish_rules',{rule:rule.id});}
    finally {setPublishing(false);}
  }
  return <>
    <div className="ecc-game-tabs" role="group" aria-label="Choose rules to display">
      {eventRules.map(item=><button type="button" key={item.id} aria-pressed={item.id===selected}
        onClick={()=>setSelected(item.id)}>{item.title}</button>)}
    </div>
    <Panel title={rule.title} fullscreen actions={<div className="ecc-actions">
      {canPublish && <button type="button" className="ecc-primary" disabled={publishing} onClick={()=>void publish()}>
        {publishing ? 'Publishing…' : 'Publish rules to display'}
      </button>}
      {onDisplay && <span className="ecc-pill ecc-pill-green">On display</span>}
      <a className="ecc-button" href={displayPath+'/'+data.event.id} target="_blank" rel="noreferrer">Open live display ↗</a>
    </div>}>
      <RulesContent rule={rule} />
    </Panel>
  </>;
}
