import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowUp, Check, Plus, X } from 'lucide-react';
import { gameLibrary, outlineItems } from './gameLibrary';
import { controlPath, date, time, type Save, type Snapshot } from './model';
import { useConfirm } from './ConfirmDialog';
import { Field, Panel } from './ui';

type Row = {
  key:string; id?:string; title:string; game:string|null; minutes:number; gap:number;
  equipment?:string; rules?:string; representatives?:number; strenuous?:boolean;
};
const categories = ['All',...new Set(gameLibrary.map(g=>g.category))];
const minute = 60000;
function initialRows(data:Snapshot):Row[] {
  let end = Date.parse(data.event.starts_at);
  const rows:Row[] = data.activities.map(a=>{
    const start = Date.parse(a.scheduled_start);
    const gap = Math.round((start-end)/minute);
    end = Date.parse(a.scheduled_end);
    return {key:a.id,id:a.id,title:a.title,game:a.game,minutes:Math.round((end-start)/minute),gap};
  });
  for (const g of data.games) {
    if (!rows.some(row=>row.game===g.id)) rows.push({key:g.id,title:g.name,game:g.id,minutes:15,gap:0,equipment:g.equipment});
  }
  return rows;
}

export function EventPlanner({data,save}:{data:Snapshot;save:Save}) {
  const [original,setOriginal] = useState(data);
  const [rows,setRows] = useState(()=>initialRows(data));
  const [revision,setRevision] = useState(0);
  const [gaps,setGaps] = useState(rows.some(r=>r.gap!==0));
  const [category,setCategory] = useState('All');
  const [term,setTerm] = useState('');
  const [saving,setSaving] = useState(false);
  const navigate = useNavigate();
  const confirm = useConfirm();
  const {event} = original;
  const base = controlPath+'/'+event.id;
  const selected = new Set(rows.flatMap(r=>r.game?[r.game]:[]));
  const matches = gameLibrary.filter(g=>(category==='All'||category===g.category) &&
    (g.name+' '+g.category+' '+g.equipment).toLowerCase().includes(term.trim().toLowerCase()));
  const changed = data.event.starts_at!==event.starts_at || JSON.stringify(data.activities)!==JSON.stringify(original.activities)
    || JSON.stringify(data.games)!==JSON.stringify(original.games);
  let end = Date.parse(event.starts_at);
  const times = rows.map(r=>{
    const start = end+r.gap*minute;
    end = start+r.minutes*minute;
    return {start,end};
  });
  const zone = event.time_zone;
  const clock = (ms:number)=>Number.isFinite(ms) && Math.abs(ms)<8.64e15 ? time(new Date(ms).toISOString(),zone) : '—';
  const over = Math.ceil((end-Date.parse(event.closes_at))/minute);
  function add(title:string, game?:typeof gameLibrary[number], custom=false) {
    const existing = original.games.find(g=>g.id===game?.id);
    const previous = original.activities.find(a=>game && a.game===game.id);
    const key = crypto.randomUUID();
    const insert = rows.at(-1)?.title==='Closing remarks' ? rows.length-1 : rows.length;
    setRows([...rows.slice(0,insert),{key,id:previous?.id,title:existing?.name??title,game:game?.id??(custom?key:null),
      minutes:game?.minutes??10,gap:0,equipment:existing?.equipment??game?.equipment,rules:game?.rules,
      representatives:game?.representatives,strenuous:game?.strenuous},...rows.slice(insert)]);
  }
  function starter() {
    setRows(['Registration','Welcome','Closing remarks'].map((title,i)=>({
      key:crypto.randomUUID(),title,game:null,minutes:i===0?20:10,gap:0
    })));
  }
  function update(index:number, values:Partial<Row>) {
    setRows(rows.map((row,i)=>i===index?{...row,...values}:row));
  }
  function move(index:number,by:number) {
    const copy = [...rows];
    copy.splice(index+by,0,...copy.splice(index,1));
    setRows(copy);
  }
  async function apply() {
    const removed = original.activities.filter(a=>!rows.some(r=>r.id===a.id)).map(a=>a.title);
    removed.push(...original.games.filter(g=>!selected.has(g.id)&&!original.activities.some(a=>a.game===g.id)).map(g=>g.name));
    if (removed.length && !await confirm({title:'Remove items from this event?',description:removed.join(', ')+'. Their event-specific details will be deleted. The shared library stays available.',action:'Remove and save',destructive:true})) return;
    setSaving(true);
    try {
      if (await save('save_plan',{activities:original.activities,games:original.games,starts_at:event.starts_at,rows})) navigate(base+'/dashboard');
    } finally {setSaving(false);}
  }
  if (data.activities.some(a=>!['upcoming','preparing','ready'].includes(a.status))) return <Panel title="Programme underway">
    <p>Use the live controls to manage activities and timers. The original game selection is locked during play.</p>
    <Link className="ecc-button" to={base+'/programme'}>Programme &amp; Timers</Link>
  </Panel>;
  return <form onKeyDown={e=>{if(e.key==='Enter' && e.target instanceof HTMLInputElement)e.preventDefault();}} onSubmit={e=>{e.preventDefault();void apply();}}>
    <fieldset className={'ecc-planner'+(gaps?' ecc-with-gaps':'')} disabled={saving}>
      <Panel title={'Game library · '+gameLibrary.length}>
        <div className="ecc-plan-search">
          <Field label="Find a game"><input type="search" placeholder="Search games or equipment" value={term} onChange={e=>setTerm(e.target.value)}/></Field>
          <Field label="Category"><select value={category} onChange={e=>setCategory(e.target.value)}>{categories.map(c=><option key={c}>{c}</option>)}</select></Field>
        </div>
        <div className="ecc-library">
          {matches.map(g=><button type="button" key={g.id} aria-pressed={selected.has(g.id)} onClick={()=>selected.has(g.id)?setRows(rows.filter(r=>r.game!==g.id)):add(g.name,g)}>
            <span><strong>{g.name}</strong><small>{g.minutes} min · {g.representatives?g.representatives+' per team':'Group'}</small></span>
            {selected.has(g.id)?<Check size={18}/>:<Plus size={18}/>}
          </button>)}
          {!matches.length && <p>No matching games.</p>}
        </div>
        <button type="button" onClick={()=>add('',undefined,true)}>+ Custom game</button>
      </Panel>
      <Panel title={'Programme outline · '+selected.size+' games'}>
        <p>Pick games and activities in order. Adjust the minutes to update every start time.</p>
        {!rows.length && <button type="button" className="ecc-spaced" onClick={starter}>Add registration, welcome &amp; closing</button>}
        <div className="ecc-actions ecc-plan-add">
          {[...outlineItems,'Other activity'].map(title=><button type="button" key={title} onClick={()=>add(title==='Other activity'?'':title)}>+ {title}</button>)}
        </div>
        <p className="ecc-muted">{clock(Date.parse(event.starts_at))} – {clock(end)} · {zone} · {rows.length} activities</p>
        {times.length>0 && Math.abs(end)<8.64e15 && date(event.starts_at,zone)!==date(new Date(end).toISOString(),zone) && <p>Ends {date(new Date(end).toISOString(),zone)}</p>}
        {over>0 && <p role="alert" className="ecc-feedback ecc-feedback-error">The outline ends {over} minutes after the scheduled close.</p>}
        {rows.some(r=>r.gap<0) && <p role="alert">Negative gaps mean activities overlap or start before the event.</p>}
        {!event.competition && selected.size>0 && <p>Saving enables teams and scoring for this event.</p>}
        {!rows.length && <p className="ecc-empty">Add your first activity or game to begin.</p>}
        {rows.length>0 && <label className="ecc-check ecc-gap-option"><input type="checkbox" checked={gaps} onChange={e=>setGaps(e.target.checked)}/> Show gaps between activities</label>}
        <ol key={revision} className="ecc-plan-rows">{rows.map((r,i)=><li key={r.key}>
          <div className="ecc-plan-line">
            <strong>{clock(times[i].start)}<small>{r.game?'Game':'Activity'}</small></strong>
            <input aria-label={'Title '+(i+1)} value={r.title} required pattern=".*\S.*" maxLength={150} placeholder={r.game?'Game name':'Activity title'} onChange={e=>update(i,{title:e.target.value})}/>
            <Field label="Minutes"><input type="number" required min={0} max={1440} defaultValue={r.minutes} onChange={e=>update(i,{minutes:Number(e.target.value)})}/></Field>
            <Field label="Gap before"><input type="number" required min={-525600} max={525600} defaultValue={r.gap} onChange={e=>update(i,{gap:Number(e.target.value)})}/></Field>
          </div>
          <div className="ecc-actions">
            <button type="button" aria-label={'Move '+r.title+' up'} disabled={!i} onClick={()=>move(i,-1)}><ArrowUp size={15}/></button>
            <button type="button" aria-label={'Move '+r.title+' down'} disabled={i===rows.length-1} onClick={()=>move(i,1)}><ArrowDown size={15}/></button>
            <button type="button" aria-label={'Remove '+r.title} onClick={()=>setRows(rows.filter(item=>item.key!==r.key))}><X size={15}/> Remove</button>
          </div>
        </li>)}</ol>
        {changed && <div role="alert">The saved plan changed. <button type="button" onClick={()=>{setOriginal(data);setRows(initialRows(data));setGaps(initialRows(data).some(r=>r.gap!==0));setRevision(revision+1);}}>Reload saved plan</button></div>}
        <div className="ecc-actions ecc-plan-save">
          <button className="ecc-primary" type="submit" disabled={changed||saving||(!rows.length&&!original.activities.length&&!original.games.length)}>{saving?'Saving…':'Save event plan'}</button>
          <Link className="ecc-button" to={base+'/dashboard'}>{original.activities.length?'Cancel':'Plan later'}</Link>
        </div>
      </Panel>
    </fieldset>
  </form>;
}
