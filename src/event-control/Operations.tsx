import { ClipboardCheck, Gamepad2, Megaphone, MonitorUp, Play, Radio, Trophy, UserCheck, Users, UsersRound } from 'lucide-react';
import { useConfirm } from './ConfirmDialog';
import { counts, date, displayPath, downloadCsv, gameView, isLead, participantExport, programme, roleLabels, standings, time, timeInput, usesCheckIn, type ItemKind, type Role, type Save, type Snapshot } from './model';
import { Bars, Empty, Field, Form, NoteField, Panel, TextField } from './ui';
import { LiveControl } from './Programme';
import { LiveRegistrationCount } from './LiveRegistrationCount';
import { ScoreSheet } from './ScoreSheet';

export function Dashboard({ data, save, userId, go, liveRoster = false }: { data: Snapshot; save: Save; userId: string; go: (view: string) => void; liveRoster?: boolean }) {
  const lead = isLead(data.role);
  const checkInEnabled = usesCheckIn(data.event.id);
  const technical = data.role === 'technical';
  const { active, next, completed, progress } = programme(data.activities);
  const checked = data.people.filter(person => person.checked_at).length;
  const walks = data.people.filter(person => person.walk_in).length;
  const tracked = data.people.filter(person => person.team !== null).length;
  const gamesCompleted = data.activities.filter(activity => activity.game && activity.status === 'completed').length;
  const equipment = data.items.filter(item => item.kind === 'equipment');
  const ranks = standings(data.teams, data.scores);
  const leaders = ranks.filter(team => team.rank === 1);
  const stats = [
    ...(lead ? [
      ...(liveRoster ? [] : [{ label: 'Registered', value: data.people.length - walks, sub: 'Existing registrations', icon: UsersRound }]),
      ...(checkInEnabled ? [
        { label: 'Checked in', value: checked, sub: (data.people.length - checked) + ' awaiting check-in', icon: UserCheck },
        { label: 'Walk-ins', value: walks, sub: 'On-site registrations', icon: Users },
      ] : []),
    ] : []),
    { label: 'Teams', value: data.teams.length, sub: lead && data.teams.length ? (tracked / data.teams.length).toFixed(1) + ' avg. members' : 'Championship', icon: UsersRound },
    { label: 'Games completed', value: gamesCompleted, sub: data.games.length + ' listed games', icon: Gamepad2 },
    { label: 'Leading team', value: data.scores.some(score => score.status === 'approved') ? (leaders.length === 1 ? leaders[0].name : 'Tie') : '—', sub: 'Approved results', icon: Trophy },
  ];
  return <>
    <div className="ecc-stats" data-full={lead && checkInEnabled}>{lead && liveRoster && <LiveRegistrationCount />}{stats.map(({ label, value, sub, icon: Icon }) => <div className="ecc-stat" key={label}>
      <div><span>{label}</span><Icon size={18} /></div><strong>{value}</strong><small>{sub}</small>
    </div>)}</div>
    <LiveControl data={data} />
    <div className="ecc-quick-actions" aria-label="Quick actions">
      {lead && checkInEnabled && <button onClick={() => go('check-in')}><UserCheck size={17} /> Check in</button>}
      {!technical && <button onClick={() => go('scoring')}><Trophy size={17} /> Scores</button>}
      {lead && <button disabled={!!active || !next} onClick={() => next?.game ? go(gameView(next.game)) : void save('activity',{command:'next'})}>
        <Play size={17} /> {next?.game ? 'Review next game’s rules' : 'Start next activity'}</button>}
      <a className="ecc-button" href={displayPath + '/' + data.event.id} target="_blank" rel="noreferrer"><MonitorUp size={17} /> Open live display</a>
      {(lead || technical) && <button onClick={() => go('display')}><Megaphone size={17} /> Announce</button>}
    </div>
    <ScoreSheet data={data} save={save} userId={userId} />
    <div className="ecc-dashboard-grid">
      <Panel title="Programme and readiness">
        <ul className="ecc-readiness">
          <li><Radio size={19}/><div><strong>Programme progress</strong><span>{completed} of {data.activities.length} activities completed</span></div><b>{progress}%</b></li>
          <li><ClipboardCheck size={19}/><div><strong>Equipment ready</strong><span>{equipment.length} checklist items</span></div><b>{equipment.filter(item => item.done).length} / {equipment.length}</b></li>
          <li><UsersRound size={19}/><div><strong>Staff ready</strong><span>{data.staff.length} assigned staff</span></div><b>{data.staff.filter(member => member.ready).length} / {data.staff.length}</b></li>
        </ul>
      </Panel>
      <Panel title="Championship points" fullscreen><Bars values={ranks.map(team => [team.name, team.points])} total={data.event.points_cap} /></Panel>
      {lead && <>
        <Panel title={liveRoster ? 'Sample registrations by organisation' : 'Registrations by organisation'}><Bars values={counts(data.people.filter(person => !person.walk_in).map(person => person.organisation))} /></Panel>
        <Panel title={liveRoster ? 'Sample registrations by department' : checkInEnabled ? 'Attendance by department' : 'Registrations by department'}>
          <Bars values={counts(data.people.filter(person => checkInEnabled ? person.checked_at : !person.walk_in).map(person => person.department))} />
        </Panel>
        <Panel title="Team sizes"><Bars values={data.teams.map(team => [team.name, data.people.filter(person => person.team === team.number).length])} /></Panel>
        <Panel title={liveRoster ? 'Sample game preferences' : 'Game preferences'}><Bars values={counts(data.people.flatMap(person => person.game_preferences))} /></Panel>
      </>}
    </div>
  </>;
}

const itemConfig: Record<ItemKind, { title: string; singular: string; details: string; status: string }> = {
  equipment: { title: 'Equipment checklist', singular: 'Item', details: 'Location or setup notes', status: 'Ready' },
  charades: { title: 'Industry Charades prompts', singular: 'Prompt', details: 'Category and facilitator notes', status: 'Used' },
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
    {editable && <details className="ecc-add"><summary>Add {config.singular.toLowerCase()}</summary>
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
      {lead && <details className="ecc-add"><summary>Grant or update event access</summary>
        <Form label="Save staff access" reset onSave={values => save('staff', values)}>
          <p className="ecc-muted">Use the account ID the staff member sees after signing in.</p>
          <TextField label="Staff account ID" name="user_id" required maxLength={36} />
          <TextField label="Staff name" name="name" maxLength={120} required />
          <Field label="Role"><select name="role" required>{staffRoles.filter(role => role !== 'check_in' || usesCheckIn(data.event.id))
            .map(role => <option key={role} value={role}>{roleLabels[role]}</option>)}</select></Field>
        </Form>
      </details>}
    </Panel>
    <OperationsList data={data} save={save} kind="incidents" />
  </>;
}

export function Reports({ data }: { data: Snapshot }) {
  const zone = data.event.time_zone;
  return <>
    <Panel title="Event exports">
      <div className="ecc-actions">
        <button onClick={() => participantExport(data.event, data.people, data.teams)}>Participant and team CSV</button>
        <button onClick={() => downloadCsv(data.event.id + '-scores.csv', [
          ['Rank', 'Team', 'Approved points'],
          ...standings(data.teams, data.scores).map(team => [team.rank, team.name, team.points]),
        ])}>Championship results CSV</button>
        <button onClick={() => downloadCsv(data.event.id + '-programme.csv', [
          ['Activity', 'Scheduled start', 'Scheduled end', 'Actual start', 'Actual end', 'Status'],
          ...data.activities.map(activity => [activity.title, time(activity.scheduled_start, zone), time(activity.scheduled_end, zone),
            activity.started_at ? time(activity.started_at, zone) : '', activity.ended_at ? time(activity.ended_at, zone) : '', activity.status]),
        ])}>Programme CSV</button>
        <button onClick={() => window.print()}>Print</button>
      </div>
    </Panel>
    <Panel title="Recent operator activity">
      {data.audit.length ? <ol className="ecc-roster">{data.audit.map(row => <li key={row.id} className="ecc-item">
        <span>{row.action.replaceAll('_',' ')}</span><span>{data.staff.find(member => member.user_id === row.actor)?.name ?? row.actor ?? 'Former user'}</span>
        <time dateTime={row.occurred_at}>{date(row.occurred_at, zone)} · {time(row.occurred_at, zone)}</time>
      </li>)}</ol> : <Empty>No changes recorded.</Empty>}
    </Panel>
  </>;
}

export function Settings({ data, save, create }: { data: Snapshot; save: Save; create: (eventKey: string, values: Record<string,string>) => Promise<boolean> }) {
  const event = data.event;
  return <>
    <Panel title="Event settings">
      <Form label="Save event settings" onSave={values => save('settings', values)}><EventFields event={event} /></Form>
    </Panel>
    {data.role === 'super_admin' && <Panel title="Create another event">
      <Form label="Create event" reset onSave={values => create(values.event_key, values)}>
        <Field label="Event URL slug"><input name="event_key" required pattern="[a-z0-9][a-z0-9\-]{0,79}" maxLength={80} placeholder="company-games-day" /></Field>
        <EventFields />
      </Form>
    </Panel>}
  </>;
}
function EventFields({ event }: { event?: Snapshot['event'] }) {
  return <div className="ecc-field-grid">
    <TextField label="Event name" name="name" value={event?.name} required />
    <TextField label="Venue" name="venue" value={event?.venue} required />
    <TextField label="Time zone (IANA)" name="time_zone" value={event?.time_zone ?? 'Africa/Accra'} required />
    <Field label="Start in local event time"><input required type="datetime-local" name="starts_at" defaultValue={event && timeInput(event.starts_at,event.time_zone)} /></Field>
    <Field label="Close in local event time"><input required type="datetime-local" name="closes_at" defaultValue={event && timeInput(event.closes_at,event.time_zone)} /></Field>
    <Field label="Championship points cap"><input required type="number" name="points_cap" min={1} max={100000} defaultValue={event?.points_cap ?? 70} /></Field>
  </div>;
}
