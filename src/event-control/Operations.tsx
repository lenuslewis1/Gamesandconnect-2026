import { useEffect, useRef, useState } from 'react';
import { Download, Printer, CalendarDays, Check, ChevronRight, ClipboardCheck, Clock3, Gamepad2, MapPin, Pencil, ShieldCheck, Trophy, UsersRound, UserRoundCheck } from 'lucide-react';
import {Link} from 'react-router-dom';
import { useConfirm } from './ConfirmDialog';
import { controlPath, counts, date, displayPath, downloadCsv, gameView, isLead, participantExport, programme, statusLabels, roleLabels, standings, time, timeInput, usesCheckIn, type ItemKind, type Role, type Save, type Snapshot } from './model';
import { Bars, Empty, Field, Form, NoteField, Panel, TextField } from './ui';
import { LiveControl } from './Programme';
import { LiveRegistrationCount } from './LiveRegistrationCount';
import { ScoreSheet } from './ScoreSheet';

export function Dashboard({ data, save, userId, go, liveRoster = false }: { data: Snapshot; save: Save; userId: string; go: (view: string) => void; liveRoster?: boolean }) {
  const lead = isLead(data.role);
  const checkInEnabled = usesCheckIn(data.event.id);
  const { active, next, completed } = programme(data.activities);
  const flow = useRef<HTMLOListElement>(null);
  useEffect(()=>{
    const list = flow.current;
    const current = list?.querySelector<HTMLElement>('[data-current=true]');
    if (list && current) list.scrollTop = Math.max(0,list.scrollTop+current.getBoundingClientRect().top-list.getBoundingClientRect().top-65);
  },[active?.id,next?.id]);
  const checked = data.people.filter(person => person.checked_at).length;
  const equipment = data.items.filter(item=>item.kind==='equipment');
  const games = data.event.competition && data.games.length>0;
  const canPlan = lead && checkInEnabled && data.activities.every(a=>['preparing','ready','upcoming'].includes(a.status));
  const sorted = standings(data.teams,data.scores);
  const leaders = sorted.filter(t=>t.rank===1);
  const statusLinks = [
    ...(lead ? [
      {key:'participants',label:checkInEnabled?'Checked in':'Registered',value:checkInEnabled?checked+' / '+data.people.length:data.people.length,icon:UserRoundCheck},
      ...(data.event.competition?[{key:'teams',label:'Teams',value:data.teams.length||'Add teams',icon:ShieldCheck}]:[]),
      {key:'facilitators',label:'Staff ready',value:data.staff.length?data.staff.filter(s=>s.ready).length+' / '+data.staff.length:'Add staff',icon:UsersRound},
      {key:'equipment',label:'Equipment ready',value:equipment.length?equipment.filter(i=>i.done).length+' / '+equipment.length:'Set up',icon:ClipboardCheck},
    ] : []),
    ...(games ? [
      {key:'games',label:'Games',value:data.games.length,icon:Gamepad2},
      {key:'leaderboard',label:'Leading team',value:!data.scores.some(score=>score.status==='approved')?'Standings':leaders.length>1?'Tie':leaders[0]?.name,icon:Trophy},
    ] : []),
  ];
  return <>
    <LiveControl data={data} save={save} />
    {liveRoster && lead && <LiveRegistrationCount/>}
    <div className="ec-overview" data-split={!!statusLinks.length}>
      <Panel title="Programme" className="ec-programme" actions={<div className="ecc-actions">
        {canPlan && <button onClick={()=>go('plan')}><Pencil size={14}/>Edit plan</button>}
        <button onClick={()=>go('programme')}>Full programme<ChevronRight size={15}/></button>
      </div>}>
        {data.activities.length ? <>
          <div className="ec-track-label">{completed} of {data.activities.length} activities completed</div>
          <ol className="ec-timeline" ref={flow}>{data.activities.map(a=><li key={a.id}>
            <button data-current={a===active || (!active && a===next)} data-status={a.status} onClick={()=>go(a.game?gameView(a.game):'programme?activity='+a.id)}>
              <time>{time(a.scheduled_start,data.event.time_zone)}</time>
              <span className="ec-stop">{a.status==='completed' && <Check size={10}/>}</span>
              <span className="ec-slot"><strong>{a.title}</strong><small>{a.game?'Game':'Activity'} · {Math.round((Date.parse(a.scheduled_end)-Date.parse(a.scheduled_start))/60000)} min</small></span>
              <span className="ec-state">{a===next?'Up next':statusLabels[a.status]}</span>
              <ChevronRight size={15}/>
            </button>
          </li>)}</ol>
        </> : <Empty>{canPlan?'Select Edit plan to add games or activities.':'No activities scheduled yet.'}</Empty>}
      </Panel>
      {statusLinks.length>0 && <Panel title="Event status" className="ec-status">
        {statusLinks.map(({key,label,value,icon:Icon})=><button key={key} onClick={()=>go(key)}>
          <Icon size={17}/><span>{label}</span><strong>{value}</strong><ChevronRight size={14}/>
        </button>)}
      </Panel>}
    </div>
    {games && data.teams.length>0 && <details className="ecc-panel"><summary>Score sheet</summary><ScoreSheet data={data} save={save} userId={userId}/></details>}
  </>;
}

const itemConfig: Record<ItemKind, { title: string; singular: string; details: string; status: string }> = {
  equipment: { title: 'Equipment checklist', singular: 'Item', details: 'Location or setup notes', status: 'Ready' },
  charades: { title: 'Charades prompts', singular: 'Prompt', details: 'Category and facilitator notes', status: 'Used' },
  quiz: { title: 'Quiz question bank', singular: 'Question', details: 'Answers, correct option or Kahoot link', status: 'Ready' },
  fixtures: { title: 'Fixture planning notes', singular: 'Fixture note', details: 'Teams, round, timing and match result', status: 'Complete' },
  awards: { title: 'Awards', singular: 'Award', details: 'Recipient, citation and presentation notes', status: 'Presented' },
  incidents: { title: 'Incident reports', singular: 'Incident', details: 'What happened and action taken', status: 'Resolved' },
};
export function OperationsList({ data, save, kind }: { data: Snapshot; save: Save; kind: ItemKind }) {
  const config = itemConfig[kind];
  const editable = isLead(data.role)
    || (data.role === 'facilitator' && ['equipment','incidents'].includes(kind))
    || (data.role === 'technical' && ['equipment','quiz'].includes(kind))
    || (data.role === 'judge' && kind === 'fixtures');
  const items = data.items.filter(item => item.kind === kind);
  return <Panel title={config.title} fullscreen={kind === 'quiz' || kind === 'awards'}>
    {kind==='equipment' && usesCheckIn(data.event.id) && data.games.some(g=>g.equipment) && <details className="ecc-add" open>
      <summary>Equipment for selected games</summary>
      <ul className="ecc-roster">{data.games.filter(g=>g.equipment).map(g=><li key={g.id} className="ecc-item">
        <div><strong>{g.name}</strong><p>{g.equipment}</p></div>
        {editable && !items.some(i=>i.title===g.name && i.details===g.equipment) &&
          <button onClick={()=>void save('item',{kind,title:g.name,details:g.equipment})}>Add to checklist</button>}
      </li>)}</ul>
    </details>}
    {items.length ? <ul className="ecc-roster">{items.map(item => <li key={item.id} className="ecc-item">
      {editable && <input type="checkbox" aria-label={config.status + ' · ' + item.title} checked={item.done} onChange={event =>
        void save('item', { ...item, done: event.target.checked })} />}
      <div><h3>{item.title}</h3>{item.details && <p className="ecc-preline">{item.details}</p>}
        {editable && <details><summary>Edit {config.singular.toLowerCase()}</summary>
          <Form onSave={values => save('item', { ...item, ...values })}>
            <TextField label={config.singular} name="title" value={item.title} required />
            <NoteField label={config.details} name="details" value={item.details} />
          </Form>
        </details>}
      </div>
      {item.done && <span className="ecc-pill ecc-pill-green">{config.status}</span>}
    </li>)}</ul> : <Empty>No entries yet.</Empty>}
    {editable && <details className="ecc-add" open={!items.length || undefined}><summary>Add {config.singular.toLowerCase()}</summary>
      <Form label="Add" reset onSave={values => save('item', { ...values, kind })}>
        <TextField label={config.singular} name="title" required />
        <NoteField label={config.details} name="details" />
      </Form>
    </details>}
  </Panel>;
}

const staffRoles = (Object.keys(roleLabels) as Role[]).filter(role => role !== 'super_admin');
export function Facilitators({ data, save, userId }: { data: Snapshot; save: Save; userId: string }) {
  const confirm = useConfirm();
  const mine = data.staff.find(member => member.user_id === userId);
  const lead = isLead(data.role);
  return <>
    <Panel title="Event staff" actions={mine && <button className="ecc-primary" onClick={() => void save('ready', { ready: !mine.ready })}>{mine.ready ? 'Mark myself unavailable' : 'Mark myself ready'}</button>}>
      <ul className="ecc-roster">{data.staff.map(member => <li className="ecc-item" key={member.user_id}>
        <div><h3>{member.name}</h3><p className="ecc-muted">{roleLabels[member.role]}</p>
          <p>{data.games.filter(game => game.facilitator === member.user_id).map(game => game.name).join(' · ') || 'No games assigned'}</p>
          <p>{data.activities.filter(activity => activity.facilitator === member.user_id).map(activity => activity.title).join(' · ')}</p>
        </div>
        <span className={'ecc-pill' + (member.ready ? ' ecc-pill-green' : '')}>{member.ready ? 'Ready' : 'Pending'}</span>
        {lead && <button type="button" onClick={async () => {
          if (await confirm({title:`Remove access for ${member.name}?`,description:'This also clears their event assignments.',
            action:'Remove access',destructive:true})) void save('remove_staff', { user_id: member.user_id });
        }}>Remove access</button>}
      </li>)}</ul>
      {!data.staff.length && <Empty>No event staff assigned.</Empty>}
      {lead && <details className="ecc-add" open={!data.staff.length || undefined}><summary>Add staff or change access</summary>
        <Form label="Save staff access" reset onSave={values => save('staff', values)}>
          <p className="ecc-muted">Ask the staff member for the ID shown in All events after sign-in.</p>
          <TextField label="Staff account ID" name="user_id" required maxLength={36} />
          <TextField label="Staff name" name="name" maxLength={120} required />
          <Field label="Role"><select name="role" required defaultValue=""><option value="" disabled>Choose access level</option>{staffRoles.filter(role => role !== 'check_in' || usesCheckIn(data.event.id))
            .map(role => <option key={role} value={role}>{roleLabels[role]}</option>)}</select></Field>
        </Form>
      </details>}
    </Panel>
    <OperationsList data={data} save={save} kind="incidents" />
  </>;
}

export function Reports({ data }: { data: Snapshot }) {
  const zone = data.event.time_zone;
  const checkInEnabled = usesCheckIn(data.event.id);
  const competition = data.event.competition && data.games.length>0;
  const liveRoster = !checkInEnabled && import.meta.env.VITE_EVENT_REHEARSAL==='true';
  return <>
    <Panel title="Event exports" actions={<button onClick={()=>window.print()}><Printer size={15}/>Print</button>}>
      <div className="ec-exports">
        <button onClick={() => participantExport(data.event, data.people, data.teams)}><UsersRound size={20}/><span>Guest list<small>{data.people.length} {data.people.length===1?'participant':'participants'} · CSV</small></span><Download size={16}/></button>
        {competition && <button onClick={() => downloadCsv(data.event.id + '-scores.csv', [
          ['Rank', 'Team', 'Approved points'],
          ...standings(data.teams, data.scores).map(team => [team.rank, team.name, team.points]),
        ])}><Trophy size={20}/><span>Results<small>{data.teams.length} {data.teams.length===1?'team':'teams'} · CSV</small></span><Download size={16}/></button>}
        <button onClick={() => downloadCsv(data.event.id + '-programme.csv', [
          ['Activity', 'Scheduled start', 'Scheduled end', 'Actual start', 'Actual end', 'Status'],
          ...data.activities.map(activity => [activity.title, time(activity.scheduled_start, zone), time(activity.scheduled_end, zone),
            activity.started_at ? time(activity.started_at, zone) : '', activity.ended_at ? time(activity.ended_at, zone) : '', activity.status]),
        ])}><CalendarDays size={20}/><span>Programme<small>{data.activities.length} {data.activities.length===1?'activity':'activities'} · CSV</small></span><Download size={16}/></button>
      </div>
    </Panel>
    <div className="ecc-dashboard-grid">
      {competition && <Panel title="Championship points"><Bars values={standings(data.teams,data.scores).map(team=>[team.name,team.points])} total={data.event.points_cap}/></Panel>}
        <Panel title={liveRoster ? 'Sample registrations by organisation' : 'Registrations by organisation'}><Bars values={counts(data.people.filter(person => !person.walk_in).map(person => person.organisation))} /></Panel>
        <Panel title={liveRoster ? 'Sample registrations by department' : checkInEnabled ? 'Attendance by department' : 'Registrations by department'}>
          <Bars values={counts(data.people.filter(person => checkInEnabled ? person.checked_at : !person.walk_in).map(person => person.department))} />
        </Panel>
        {competition && <>
        <Panel title="Team sizes"><Bars values={data.teams.map(team => [team.name, data.people.filter(person => person.team === team.number).length])} /></Panel>
        {data.people.some(p=>p.game_preferences.length>0) && <Panel title={liveRoster ? 'Sample game preferences' : 'Game preferences'}><Bars values={counts(data.people.flatMap(person => person.game_preferences))} /></Panel>}</>}
    </div>
    <Panel title="Recent operator activity">
      {data.audit.length ? <ol className="ecc-roster">{data.audit.map(row => <li key={row.id} className="ecc-item">
        <span>{row.action.replaceAll('_',' ')}</span><span>{data.staff.find(member => member.user_id === row.actor)?.name ?? row.actor ?? 'Former user'}</span>
        <time dateTime={row.occurred_at}>{date(row.occurred_at, zone)} · {time(row.occurred_at, zone)}</time>
      </li>)}</ol> : <Empty>No changes recorded.</Empty>}
    </Panel>
  </>;
}

export function Settings({ data, save }: { data: Snapshot; save: Save }) {
  const {event}=data;
  const {progress}=programme(data.activities);
  return <div className="ec-settings">
    <Panel title="Event information">
      <Form label="Save event settings" onSave={values => save('settings', values)}>
        <EventFields event={event} />
      </Form>
    </Panel>
    <aside className="ec-summary">
      <header><span>Saved event</span><h2>{event.name}</h2></header>
      <div>
        <p><CalendarDays size={17}/>{date(event.starts_at,event.time_zone)}</p>
        <p><Clock3 size={17}/>{time(event.starts_at,event.time_zone)} – {time(event.closes_at,event.time_zone)} · {event.time_zone}</p>
        <p><MapPin size={17}/>{event.venue}</p>
      </div>
      <div>
        <span>Programme <strong>{progress}%</strong></span>
        <progress max={100} value={progress} aria-label="Programme progress"/>
        <Link to={controlPath+'/'+event.id+'/programme'}>{data.activities.length} {data.activities.length===1?'activity':'activities'} · {data.games.length} {data.games.length===1?'game':'games'} <ChevronRight size={16}/></Link>
      </div>
    </aside>
  </div>;
}
export function EventFields({ event, template }: { event?: Snapshot['event']; template?: Snapshot['event'] }) {
  const defaults = event ?? template;
  const close = useRef<HTMLInputElement>(null);
  const suggested = useRef('');
  function suggestEnd(start:string) {
    if(event || !close.current || !start || (close.current.value && close.current.value!==suggested.current)) return;
    const date = new Date(start+'Z');
    if(!Number.isFinite(date.getTime())) return;
    date.setUTCHours(date.getUTCHours()+4);
    suggested.current = date.toISOString().slice(0,16);
    close.current.value = suggested.current;
  }
  const [competition,setCompetition] = useState(defaults?.competition !== false);
  return <div className="ecc-field-grid ec-fields">
    <TextField label="Event name" name="name" value={event?.name} required />
    {(!event || usesCheckIn(event.id)) && <Field label="Event format">
      <select name="competition" value={String(competition)} onChange={e=>setCompetition(e.target.value==='true')}>
        <option value="true">Team competition</option>
        <option value="false">Programme only</option>
      </select>
    </Field>}
    <TextField label="Venue" name="venue" value={defaults?.venue} required />
    <h3>Schedule</h3>
    <Field label="Starts"><input onChange={e=>suggestEnd(e.target.value)} required type="datetime-local" name="starts_at" defaultValue={event && timeInput(event.starts_at,event.time_zone)} /></Field>
    <Field label="Ends"><input ref={close} required type="datetime-local" name="closes_at" defaultValue={event && timeInput(event.closes_at,event.time_zone)} /></Field>
    <details className="ecc-event-options" open={!!event || undefined}><summary>Time zone{competition?' & points limit':''}</summary>
    <div className="ec-advanced"><TextField label="Time zone" name="time_zone" value={defaults?.time_zone ?? 'Africa/Accra'} required />
    {competition ? <Field label="Championship points cap"><input required type="number" name="points_cap" min={1} max={100000} defaultValue={defaults?.points_cap ?? 70} /></Field> : <input type="hidden" name="points_cap" value={defaults?.points_cap ?? 70} />}</div>
    </details>
  </div>;
}
