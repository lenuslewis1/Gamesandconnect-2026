import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Play, MonitorUp, Clock3 } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useNow } from './api';
import { useConfirm } from './ConfirmDialog';
import { FullscreenButton } from './FullscreenButton';
import { controlPath, displayPath, duration, gameView, isLead, programme, remaining, rootEvent, rootsResultHint, rootsTeamSetupId, statusLabels, teamSetupInstructions, time, timeInput, type Activity, type Save, type Snapshot } from './model';
import { Empty, Field, Form, NoteField, Panel, TextField } from './ui';

export function Programme({ data, save }: { data: Snapshot; save: Save }) {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const selectedActivity = search.get('activity');
  const selectedRow = useRef<HTMLDetailsElement>(null);
  useEffect(()=>{
    if (!selectedRow.current) return;
    selectedRow.current.open = true;
    selectedRow.current.scrollIntoView({block:'center'});
  },[selectedActivity]);
  const confirm = useConfirm();
  const lead = isLead(data.role);
  const technical = data.role === 'technical';
  const { active } = programme(data.activities);
  const setup = data.event.id === rootEvent ? data.activities.find(activity => activity.id === rootsTeamSetupId) : undefined;
  const [first, ...rest] = data.activities;
  const reviewRules = (gameId: string) => navigate(`${controlPath}/${data.event.id}/${gameView(gameId)}`);
  return <>
    <LiveControl data={data} save={save} />
    {setup && <TeamSetup activity={setup} active={active} data={data} save={save} />}
    <Panel title="Run of show" fullscreen>
      <p className="ecc-muted">All scheduled times use {data.event.time_zone}.</p>
      {first ? <ol className="ecc-schedule">{[first, ...rest].map(activity => {
        const scheduled = activity.scheduled_start === activity.scheduled_end
          ? time(activity.scheduled_start, data.event.time_zone)
          : time(activity.scheduled_start, data.event.time_zone) + ' – ' + time(activity.scheduled_end, data.event.time_zone);
        const awaiting = ['upcoming', 'preparing', 'ready'].includes(activity.status);
        const running = activity.status === 'in_progress' || activity.status === 'paused';
        const resultHint = activity.game && rootsResultHint(data.event.id,activity.game);
        const action = (command: string) => void save('activity', { id: activity.id, command });
        const name = data.staff.find(member => member.user_id === activity.facilitator)?.name;
        return <li key={activity.id} data-active={running}><details ref={selectedActivity===activity.id ? selectedRow : undefined}>
          <summary><time>{scheduled}</time><strong>{activity.title}</strong>
            <span className={'ecc-pill' + (running ? ' ecc-pill-green' : '')}>{statusLabels[activity.status]}</span></summary>
          <div className="ecc-inset">
            <dl className="ecc-definition">
              <div><dt>Actual start</dt><dd>{activity.started_at ? time(activity.started_at,data.event.time_zone) : 'Pending'}</dd></div>
              <div><dt>Actual end</dt><dd>{activity.ended_at ? time(activity.ended_at,data.event.time_zone) : 'Pending'}</dd></div>
              <div><dt>Scheduled duration</dt><dd>{Math.round((Date.parse(activity.scheduled_end) - Date.parse(activity.scheduled_start)) / 60000)} min</dd></div>
              <div><dt>Facilitator</dt><dd>{name ?? 'Unassigned'}</dd></div>
              <div><dt>Equipment</dt><dd>{activity.equipment || 'Unspecified'}</dd></div>
              <div><dt>Instructions</dt><dd>{activity.instructions || 'Unspecified'}</dd></div>
              {activity.notes && <div><dt>Internal notes</dt><dd>{activity.notes}</dd></div>}
            </dl>
            {resultHint && (running || activity.status === 'completed') && <p className="ecc-muted">{
              activity.game === 'limbo' ? resultHint : activity.status === 'completed'
                ? 'Points are awarded when the required results and tie-breaks are recorded.'
                : 'Complete the game to award championship points from the score sheet.'}</p>}
            <div className="ecc-actions">
              {lead && awaiting && <>
                <button className="ecc-primary" disabled={!!active} onClick={() => activity.game ? reviewRules(activity.game) : action('start')}>
                  {activity.game ? 'Review game rules' : 'Start'}</button>
                <button disabled={activity.status === 'preparing'} onClick={() => action('preparing')}>Mark preparing</button>
                <button disabled={activity.status === 'ready'} onClick={() => action('ready')}>Mark ready</button>
                <button onClick={() => action('up')} aria-label={'Move ' + activity.title + ' up'}><ArrowUp size={16} /></button>
                <button onClick={() => action('down')} aria-label={'Move ' + activity.title + ' down'}><ArrowDown size={16} /></button>
              </>}
              {(lead || technical) && running && <button onClick={() => action(activity.status === 'paused' ? 'resume' : 'pause')}>{activity.status === 'paused' ? 'Resume' : 'Pause'}</button>}
              {lead && running && <button className="ecc-primary" onClick={() => action('complete')}>Complete</button>}
              {lead && (running || awaiting) && <button type="button" onClick={async () => {
                if (await confirm({title:'Skip this activity?',description:activity.title,action:'Skip activity',destructive:true})) action('skip');
              }}>Skip</button>}
              {(lead || technical) && <button onClick={() => activity.game
                ? reviewRules(activity.game)
                : void save('display', { id: activity.id, command: 'activity' })}>
                {activity.game ? 'Open game display controls' : 'Publish to display'}
              </button>}
            </div>
            {(lead || technical) && running && <details><summary>Extend timer</summary>
              <Form label="Extend" onSave={values => save('activity', { ...values, id: activity.id, command: 'extend' })}>
                <Field label="Additional minutes"><input name="minutes" type="number" min={1} max={60} required defaultValue={5} /></Field>
              </Form></details>}
            {lead && <details><summary>Edit activity</summary><ActivityForm activity={activity} data={data} save={save} /></details>}
          </div>
        </details></li>;
      })}</ol> : <Empty>Add the first programme activity.</Empty>}
      {lead && <details className="ecc-add"><summary>Add an activity</summary><ActivityForm data={data} save={save} /></details>}
    </Panel>
  </>;
}

export function TeamSetup({ activity, active, data, save }: { activity: Activity; active?: Activity; data: Snapshot; save: Save }) {
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const lead = isLead(data.role);
  const canPublish = lead || data.role === 'technical';
  const awaiting = ['upcoming','preparing','ready'].includes(activity.status);
  const running = activity.status === 'in_progress' || activity.status === 'paused';
  const finished = activity.status === 'completed' || activity.status === 'skipped';
  const seconds = running ? remaining(activity,now) : Math.round((Date.parse(activity.scheduled_end)-Date.parse(activity.scheduled_start))/1000);
  const onDisplay = data.display?.mode === 'activity' && data.display.activity?.id === activity.id;
  const action = (command: string) => save('activity',{id:activity.id,command});
  const publish = () => save('display',{id:activity.id,command:'activity'});

  async function start() {
    setBusy(true);
    try {
      if (finished) await save('restart_team_setup',{});
      else if (await action('start') && !onDisplay) await publish();
    }
    finally { setBusy(false); }
  }

  return <Panel title="Team Setup" fullscreen actions={<span className="ecc-pill">{statusLabels[activity.status]}</span>}>
    <p>All teams prepare together before the games. {teamSetupInstructions}</p>
    <strong className="ecc-timer ecc-team-setup-timer" role="timer" aria-label="Team setup time remaining">{duration(seconds)}</strong>
    {running && seconds === 0 && <p role="status">Team setup time is up.</p>}
    {lead && active && active.id !== activity.id && <p className="ecc-muted">Complete {active.title} before starting Team Setup.</p>}
    <div className="ecc-actions">
      {lead && (awaiting || finished) && <button type="button" className="ecc-primary" disabled={busy || !!active} onClick={() => void start()}>
        {finished ? 'Restart five-minute timer' : 'Start five-minute timer'}
      </button>}
      {canPublish && running && <button type="button" disabled={busy} onClick={() => void action(activity.status === 'paused' ? 'resume' : 'pause')}>{activity.status === 'paused' ? 'Resume timer' : 'Pause timer'}</button>}
      {lead && running && <button type="button" disabled={busy} onClick={() => void action('complete')}>Complete setup</button>}
      {canPublish && <button type="button" disabled={busy} onClick={() => void publish()}>Publish setup to display</button>}
      {onDisplay && <span className="ecc-pill ecc-pill-green">On display</span>}
      <a className="ecc-button" href={`${displayPath}/${data.event.id}`} target="_blank" rel="noreferrer">Open live display ↗</a>
    </div>
  </Panel>;
}

function ActivityForm({ activity, data, save }: { activity?: Activity; data: Snapshot; save: Save }) {
  return <Form label={activity ? 'Save activity' : 'Add activity'} reset={!activity}
    onSave={values => save('activity_details', { ...values, id: activity?.id })}>
    <div className="ecc-field-grid">
      <TextField label="Activity title" name="title" value={activity?.title} required />
      {data.event.competition !== false && <Field label="Game"><select name="game" defaultValue={activity?.game ?? ''}><option value="">None</option>
        {data.games.map(game => <option key={game.id} value={game.id}>{game.name}</option>)}</select></Field>}
      <Field label="Scheduled start"><input name="scheduled_start" type="datetime-local" required defaultValue={timeInput(activity?.scheduled_start ?? data.event.starts_at, data.event.time_zone)} /></Field>
      <Field label="Scheduled end"><input name="scheduled_end" type="datetime-local" required defaultValue={timeInput(activity?.scheduled_end ?? data.event.starts_at, data.event.time_zone)} /></Field>
      <Field label="Facilitator"><StaffSelect staff={data.staff} value={activity?.facilitator} /></Field>
      <TextField label="Equipment" name="equipment" value={activity?.equipment} maxLength={4000} />
      <NoteField label="Instructions" name="instructions" value={activity?.instructions} />
      <NoteField label="Internal notes" name="notes" value={activity?.notes} />
    </div>
  </Form>;
}
export function StaffSelect({ staff, value }: { staff: Snapshot['staff']; value?: string | null }) {
  return <select name="facilitator" defaultValue={value ?? ''}><option value="">Unassigned</option>
    {staff.map(member => <option key={member.user_id} value={member.user_id}>{member.name}</option>)}</select>;
}

export function LiveControl({ data, save }: { data: Snapshot; save: Save }) {
  const target = useRef<HTMLElement>(null);
  const now = useNow();
  const { active, next, progress } = programme(data.activities);
  const zone = data.event.time_zone;
  const navigate = useNavigate();
  const go = (view:string)=>navigate(controlPath+'/'+data.event.id+'/'+view);
  const lead = isLead(data.role);
  const technical = data.role==='technical';
  const canOperate = lead||technical;
  const canPlan = lead && data.event.id!==rootEvent;
  const games = data.event.competition && data.games.length>0;
  const pending = data.scores.filter(s=>s.status==='submitted').length;
  const finished = progress===100 && !active;
  const upcoming = !active && !!next;
  const later = data.activities.find(a=>a!==next && ['ready','preparing','upcoming'].includes(a.status));
  const following = active ? next : later;
  const startDelay = active?.started_at ? Date.parse(active.started_at) - Date.parse(active.scheduled_start) : 0;
  const nextDelay = next ? now - Date.parse(next.scheduled_start) : 0;
  const minutesLate = Math.floor(Math.max(startDelay, nextDelay) / 60000);
  const closingSeconds = Math.max(0, Math.ceil((Date.parse(data.event.closes_at) - now) / 1000));
  const facilitator = data.staff.find(member => member.user_id === (active?.facilitator ?? next?.facilitator))?.name;
  return <section className="ecc-live ecc-activity-fullscreen" aria-label="Live event control" ref={target}>
    <div className="ecc-live-top"><h2><Clock3 size={17} /> Live event control</h2><div className="ecc-actions">
      <span className="ecc-live-state">{active ? statusLabels[active.status] : upcoming ? 'Ready to start' : progress===100 ? 'Finished' : 'Planning'}</span>
      <FullscreenButton target={target} name="Live event control" />
    </div></div>
    <div className="ec-stage">
      <div className="ec-dial" aria-label={'Programme progress '+progress+'%'}>
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="56" pathLength="120" strokeDasharray="0.55 1.45" strokeWidth="4" stroke="#ffffff56"/>
          <circle cx="60" cy="60" r="47" stroke="#ffffff24" strokeWidth="6"/>
          <circle className="ec-arc" cx="60" cy="60" r="47" stroke="var(--ecc-lime)" strokeWidth="6" strokeLinecap="round" pathLength="100" strokeDasharray="100" strokeDashoffset={100-progress} transform="rotate(-90 60 60)"/>
        </svg>
        <div><strong>{progress}%</strong><small>Progress</small></div>
      </div>
    <div className="ecc-live-body">
      <div><span className="ecc-live-label">{active?'Current activity':upcoming?'Up next':'Event status'}</span>
        <h3>{active?.title ?? next?.title ?? (progress===100?'Programme complete':'Build your programme')}</h3>
        {(active||next) && <p>{time((active??next)!.scheduled_start,zone)} – {time((active??next)!.scheduled_end,zone)}{facilitator && ' · '+facilitator}</p>}
      </div>
      {active && <div><span className="ecc-live-label">Time remaining</span><strong className="ecc-timer">{duration(remaining(active,now))}</strong></div>}
    </div>
      <div className="ecc-actions ecc-run-actions">
        {!data.activities.length && canPlan && <button className="ecc-primary" onClick={()=>go('plan')}>Choose games &amp; activities</button>}
        {active?.game && <button className="ecc-primary" onClick={()=>go(gameView(active.game!))}>Open game</button>}
        {next && !active && (next.game || lead) && <button className="ecc-primary" onClick={()=>next.game?go(gameView(next.game)):void save('activity',{command:'start',id:next.id})}>
          <Play size={16}/>{next.game?'Review & start game':'Start activity'}</button>}
        {active && canOperate && <>
          <button onClick={()=>void save('activity',{id:active.id,command:active.status==='paused'?'resume':'pause'})}>{active.status==='paused'?'Resume':'Pause'}</button>
          {!active.game && <button onClick={()=>void save('display',{id:active.id,command:'activity'})}>Show on screen</button>}
          {lead && <button onClick={()=>void save('activity',{id:active.id,command:'complete'})}>Complete activity</button>}
        </>}
        {finished && lead && <button className="ecc-primary" onClick={()=>go('reports')}>View reports &amp; exports</button>}
        {games && data.teams.length>0 && !technical && <button onClick={()=>go('scoring')}>{pending?'Review scores ('+pending+')':'Enter scores'}</button>}
        {canOperate && <button onClick={()=>go('display')}><MonitorUp size={16}/>Manage display</button>}
      </div>
    </div>
    <div className="ecc-live-meta">
      <div><span className="ecc-live-label">Following activity</span><strong>{following?.title ?? (active||next?'End of event':'—')}</strong></div>
      {active?.started_at && <div><span className="ecc-live-label">Started at</span><strong>{time(active.started_at,zone)}</strong></div>}
      <div><span className="ecc-live-label">Scheduled close</span><strong>{time(data.event.closes_at,zone)}{closingSeconds>0 && closingSeconds<=86400?' · '+duration(closingSeconds)+' left':''}</strong></div>
      {minutesLate>0 && <div className="ecc-delay">{minutesLate} min behind</div>}
    </div>
  </section>;
}

export function DisplayControl({ data, save }: { data: Snapshot; save: Save }) {
  const confirm = useConfirm();
  const canPublish = isLead(data.role) || data.role === 'technical';
  const {active,next} = programme(data.activities);
  const seating = data.display?.mode === 'seating' ? data.display.seating : undefined;
  return <div className="ec-display" data-editable={canPublish}>
    <Panel title="Audience preview" actions={<div className="ecc-actions">
    {data.event.competition !== false && (isLead(data.role) || data.role === 'facilitator') && <a className="ecc-button"
      href={`${displayPath}/${data.event.id}/seating`} target="_blank" rel="noreferrer">Open seating display ↗</a>}
    <a className="ecc-button ecc-primary" href={displayPath + '/' + data.event.id} target="_blank" rel="noreferrer">Open live display ↗</a>
  </div>}>
    <div className="ec-projector"><iframe src={displayPath+'/'+data.event.id} title="Audience display preview" tabIndex={-1}/></div>
    <p className="ecc-muted">On screen · {seating ? `Table ${seating.number} · ${seating.name}` :
      data.display && data.display.mode !== 'idle' ? data.display.mode : 'Standing by'}</p>
    </Panel>
    {canPublish && <Panel title="Display controls">
      <div className="ecc-actions">
        {data.event.competition !== false && data.teams.length>0 && data.games.length>0 && <><button onClick={() => void save('display', { command: 'leaderboard' })}>Publish approved leaderboard</button>
        {isLead(data.role) && <button type="button" onClick={async () => {
          if (await confirm({title:'Publish final results?',description:'The audience display will show the current approved scores as final.',action:'Publish final results'})) {
            void save('display', { command: 'final' });
          }
        }}>Publish final results</button>}</>}
        {data.display && <button onClick={() => void save('display', { command: 'clear' })}>Clear display</button>}
      </div>
      {data.teams.length > 0 && data.event.competition && <details className="ecc-add"><summary>Show team seating</summary><Form label="Publish team" onSave={values => save('publish_seating',values)}>
        <Field label="Team for the display"><select name="team" required defaultValue={seating?.number ?? ''}>
          <option value="" disabled>Select a team</option>
          {data.teams.map(team => <option key={team.number} value={team.number}>Table {team.number} · {team.name}</option>)}
        </select></Field>
      </Form></details>}
      {data.activities.length>0 && <Form key={active?.id ?? next?.id} label="Show activity" onSave={values => save('display', { ...values, command: 'activity' })}>
        <Field label="Activity for the display"><select name="id" required defaultValue={active?.id ?? next?.id ?? ''}><option value="" disabled>Select an activity</option>
          {data.activities.map(activity => <option key={activity.id} value={activity.id}>{activity.title}</option>)}</select></Field>
      </Form>}
      <Form label="Publish announcement" reset onSave={values => save('display', { ...values, command: 'announcement' })}>
        <NoteField label="Announcement" name="message" maxLength={300} required />
      </Form>
    </Panel>}
  </div>;
}
