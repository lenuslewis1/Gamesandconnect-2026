import { useRef, useState } from 'react';
import { Download, Printer, Search, UserRoundCheck } from 'lucide-react';
import { getPrivateDetails } from './api';
import { useConfirm } from './ConfirmDialog';
import { displayPath, isClerk, isLead, participantExport, previewAllocation, standings, teamFor, time, usesCheckIn, type Person, type RegistrationDetails, type Save, type Snapshot } from './model';
import { Empty, Field, Form, Panel, TeamName, TextField } from './ui';


export function Participants({ data, save, checkIn = false }: { data: Snapshot; save: Save; checkIn?: boolean }) {
  const [term, setTerm] = useState('');
  const emptyFilters = {organisation:'',department:'',team:'',attendance:'',preference:''};
  const [filters,setFilters] = useState(emptyFilters);
  const [checking,setChecking] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const filterCount = Object.values(filters).filter(Boolean).length;
  const [walkIn, setWalkIn] = useState(false);
  const [selected, setSelected] = useState('');
  const currentWalkIn = useRef(crypto.randomUUID());
  const editable = isLead(data.role);
  const checkInEnabled = usesCheckIn(data.event.id);
  const competition = data.event.competition !== false;
  const writer = checkInEnabled && isClerk(data.role);
  const visible = data.people.filter(person => [person.full_name, person.organisation, person.department].some(value => value.toLowerCase().includes(term.trim().toLowerCase()))
    && (!filters.organisation || person.organisation === filters.organisation) && (!filters.department || person.department === filters.department)
    && (!filters.team || String(person.team ?? 'unassigned') === filters.team) && (!filters.preference || person.game_preferences.includes(filters.preference))
    && (!filters.attendance || ({ checked: Boolean(person.checked_at), waiting: !person.checked_at, walkin: person.walk_in }[filters.attendance]
      ?? person.attendance === filters.attendance)));
  const smallest = [...data.teams].sort((a, b) =>
    data.people.filter(person => person.team === a.number).length - data.people.filter(person => person.team === b.number).length || a.number - b.number)[0];
  const checkCount = data.people.filter(person => person.checked_at).length;
  const duplicates = new Map<string, number>();
  const duplicateKey = (person: Person) => [person.full_name, person.organisation].map(value => value.trim().toLowerCase()).join('|');
  for (const person of data.people) duplicates.set(duplicateKey(person), (duplicates.get(duplicateKey(person)) ?? 0) + 1);
  const filterOptions: [keyof typeof filters, string, [string, string][]][] = [
    ['organisation', 'Organisation', unique(data.people.map(person => person.organisation))],
    ['department', 'Department', unique(data.people.map(person => person.department))],
    ['team', 'Team', [['unassigned','Unassigned'], ...data.teams.map((team): [string,string] => [String(team.number),team.name])]],
    ['attendance',checkInEnabled ? 'Attendance' : 'RSVP',[
      ...(checkInEnabled ? [['checked','Checked in'],['waiting','Awaiting check-in'],['walkin','Walk-ins']] as [string,string][] : []),
      ['Yes','Confirmed'],['No','Declined'],['Yet to confirm','Yet to confirm'],
    ]],
    ['preference','Game preference',unique(data.people.flatMap(person => person.game_preferences))],
  ];
  return <>
    <Panel title={checkIn ? 'Find a participant' : 'Participant roster'} actions={<div className="ecc-actions">
      {!checkIn && editable && <><button onClick={() => participantExport(data.event, visible, data.teams)}><Download size={16} /> CSV</button>
        <button onClick={() => window.print()}><Printer size={16} /> Print</button></>}
      {writer && <button className="ecc-primary" aria-expanded={walkIn} onClick={() => setWalkIn(!walkIn)}>{walkIn?'Cancel':checkIn ? 'Register walk-in' : 'Add guest'}</button>}
    </div>}>
      <label className="ecc-search"><Search size={19} /><input type="search" ref={search} aria-label="Search participants" placeholder="Search guests" value={term} onChange={event => setTerm(event.target.value)} /></label>
      {checkIn ? <div className="ecc-actions">
        {[['','Everyone'],['waiting','Waiting'],['checked','Checked in']].map(([id,label])=>
          <button key={id} aria-pressed={filters.attendance===id} onClick={()=>setFilters({...filters,attendance:id})}>{label}</button>)}
      </div> : <details className="ecc-roster-filters"><summary>Filters{filterCount>0?' ('+filterCount+')':''}</summary>
      <div className="ecc-filters">{filterOptions.filter(([key]) => competition || !['team','preference'].includes(key)).map(([key, label, options]) => <Field key={key} label={label}>
        <select value={filters[key]} onChange={event => setFilters({ ...filters, [key]: event.target.value })}><option value="">All</option>
          {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select>
      </Field>)}</div>{filterCount>0 && <button onClick={()=>setFilters(emptyFilters)}>Clear filters</button>}</details>}
      <p className="ecc-muted ecc-result-count">{visible.length} shown{checkInEnabled && ' · ' + checkCount + ' checked in'}</p>
      {walkIn && <div className="ecc-inset"><h3>{checkIn ? 'Walk-in registration' : 'Advance registration'}</h3>
        <Form label={checkIn ? 'Register and check in' : 'Add to guest list'} onSave={async values => {
          const ok = await save(checkIn ? 'walk_in' : 'register', { ...values, organisation:values.organisation.trim() || 'Independent', person: currentWalkIn.current });
          if (ok) { currentWalkIn.current = crypto.randomUUID(); setWalkIn(false); setTerm(''); setFilters(emptyFilters); }
          return ok;
        }}>
          <div className="ecc-field-grid">
            <TextField label="Full name" name="full_name" value={term.trim()} required />
            <Field label="Organisation (optional)"><input name="organisation" list="event-organisations" maxLength={150} placeholder="Independent" />
              <datalist id="event-organisations">{unique(data.people.map(p=>p.organisation)).map(([org])=><option value={org} key={org}/>)}</datalist>
            </Field>
            <TextField label="Department" name="department" />
            {competition && data.teams.length>0 && <Field label="Team"><select name="team" defaultValue={smallest?.number ?? ''}><option value="">Unassigned</option>
              {data.teams.map(team => <option key={team.number} value={team.number}>{team.name}{team.number === smallest?.number ? ' (smallest team)' : ''}</option>)}
            </select></Field>}
          </div>
          <label className="ecc-check"><input type="checkbox" name="allow_duplicate" value="true" /> I verified that any matching entry is a different person</label>
        </Form>
      </div>}
      {visible.length === 0 ? <Empty>{data.people.length ? 'No participants match this search.' : 'No registrations have been received.'}</Empty>
        : <ul className="ecc-roster">{visible.map(person => <li key={person.id}>
          <div className="ecc-roster-row">
            <div><strong>{person.full_name}</strong><p>{person.organisation}{person.department!=='Unspecified' && ' · '+person.department}</p></div>
            {competition && <TeamName team={teamFor(data.teams, person.team)} />}
            <span className="ecc-row-state">{checkInEnabled
              ? person.checked_at ? <span className="ecc-pill ecc-pill-green">Checked in {time(person.checked_at, data.event.time_zone)}</span>
                : <span className="ecc-pill">{person.attendance === 'No' ? 'Declined' : 'Awaiting check-in'}</span>
              : <span className="ecc-pill">{person.attendance === 'Yes' ? 'RSVP confirmed' : person.attendance === 'No' ? 'Declined' : 'RSVP pending'}</span>}
              {checkInEnabled && person.walk_in && <span className="ecc-pill">Walk-in</span>}
              {(duplicates.get(duplicateKey(person)) ?? 0) > 1 && <span className="ecc-pill">Possible duplicate</span>}</span>
            {checkIn && writer && !person.checked_at && person.attendance!=='No' && duplicates.get(duplicateKey(person))===1 ?
              <button className="ecc-primary" disabled={!!checking} aria-label={'Check in '+person.full_name} onClick={async()=>{
                setChecking(person.id);
                try {
                  if(await save('check_in',{person:person.id})){setTerm('');search.current?.focus();}
                } finally {setChecking('');}
              }}>{checking===person.id?'Saving…':'Check in'}</button> :
            <button aria-expanded={selected === person.id} onClick={() => setSelected(selected === person.id ? '' : person.id)}>
              {checkIn && !person.checked_at ? 'Verify guest' : 'Details'}
            </button>}
          </div>
          {selected === person.id && <PersonDetails person={person} data={data} save={save} checkIn={checkIn} />}
        </li>)}</ul>}
    </Panel>
  </>;
}

function unique(values: string[]): [string, string][] { return [...new Set(values)].sort().map(value => [value,value]); }

function PersonDetails({ person, data, save, checkIn }: { person: Person; data: Snapshot; save: Save; checkIn: boolean }) {
  const confirm = useConfirm();
  const checkInEnabled = usesCheckIn(data.event.id);
  const [privateDetails, setPrivateDetails] = useState<RegistrationDetails | null>(null);
  const [privateError, setPrivateError] = useState('');
  const [loading, setLoading] = useState(false);
  async function loadPrivate() {
    setLoading(true);
    setPrivateError('');
    try { setPrivateDetails(await getPrivateDetails(data.event.id, person.id)); }
    catch { setPrivateError('Could not load private registration details.'); }
    finally { setLoading(false); }
  }
  return <div className="ecc-inset">
    {checkInEnabled && isClerk(data.role) && !person.checked_at && <button className="ecc-primary" onClick={() => void save('check_in', { person: person.id })}>
      <UserRoundCheck size={17} /> Confirm check-in for {person.full_name}
    </button>}
    {checkInEnabled && isLead(data.role) && person.checked_at && <button type="button" onClick={async () => {
      if (await confirm({title:`Reverse check-in for ${person.full_name}?`,action:'Reverse check-in'})) {
        void save('undo_check_in', { person: person.id });
      }
    }}>Reverse check-in</button>}
    {!checkIn && <dl className="ecc-definition">
      <div><dt>Registration RSVP</dt><dd>{person.attendance ?? 'Unrecorded'}</dd></div>
      {data.event.competition !== false && <><div><dt>Game preferences</dt><dd>{person.game_preferences.join(', ') || 'Unrecorded'}</dd></div>
      <div><dt>Activity preference</dt><dd>{person.activity_type ?? 'Unrecorded'}</dd></div>
      <div><dt>Captain interest</dt><dd>{person.captain_interest ?? 'Unrecorded'}</dd></div></>}
    </dl>}
    {!checkIn && isLead(data.role) && <>
      <details><summary>Edit participant</summary>
        <Form onSave={values => save('edit_person', { ...values, person: person.id })}><div className="ecc-field-grid">
          <TextField label="Full name" name="full_name" value={person.full_name} required />
          <TextField label="Organisation" name="organisation" value={person.organisation} required />
          <TextField label="Department" name="department" value={person.department} required />
        </div></Form>
      </details>
      {data.event.competition !== false && <Form label="Save team assignment" onSave={values => save('assign', { ...values, person: person.id })}>
        <Field label="Assigned team"><select name="team" defaultValue={person.team ?? ''}><option value="">Unassigned</option>
          {data.teams.map(team => <option key={team.number} value={team.number}>{team.name}</option>)}</select></Field>
      </Form>}
      {(!checkInEnabled || data.event.id === 'staff-day-2027-01-08') && !person.walk_in && !privateDetails && <button onClick={() => void loadPrivate()} disabled={loading}>Show private registration details</button>}
      {privateDetails && <dl className="ecc-definition"><div><dt>Phone</dt><dd>{privateDetails.phone ?? 'Unrecorded'}</dd></div>
        <div><dt>Email</dt><dd>{privateDetails.email ?? 'Unrecorded'}</dd></div>
        <div><dt>Accessibility notes</dt><dd>{privateDetails.accessibility ?? 'Unrecorded'}</dd></div>
        {data.event.id === 'staff-day-2027-01-08' && Object.entries({'Sex': privateDetails.sex, 'Attendee': privateDetails.attendee_type, 'Games availability': privateDetails.games_availability, 'Mixed team': privateDetails.mixed_team}).map(([key,value]) => <div key={key}><dt>{key}</dt><dd>{value || 'Unrecorded'}</dd></div>)}</dl>}
      {privateError && <p role="alert">{privateError}</p>}
    </>}
  </div>;
}

export function Teams({ data, save }: { data: Snapshot; save: Save }) {
  const [preview, setPreview] = useState<ReturnType<typeof previewAllocation> | null>(null);
  const [dragged, setDragged] = useState('');
  const [hoverTarget, setHoverTarget] = useState<number | null>(null);
  const editable = isLead(data.role);
  const remaining = data.people.filter(person => person.team === null && person.attendance !== 'No');
  const ranked = data.scores.some(score => score.status === 'approved') ? standings(data.teams,data.scores) : [];
  return <>
    <Panel title="Team allocation" actions={<div className="ecc-actions">
      <a className="ecc-button" href={`${displayPath}/${data.event.id}/seating`} target="_blank" rel="noreferrer">Open seating display ↗</a>
      {editable && <button onClick={() => participantExport(data.event, [...data.people].sort((a,b) => (a.team ?? 999) - (b.team ?? 999)), data.teams)}><Download size={16} /> Export teams</button>}
      <button onClick={() => window.print()}><Printer size={16} /> Print</button>
      {editable && data.teams.length>0 && remaining.length>0 && <button className="ecc-primary" onClick={() => setPreview(previewAllocation(data.teams, data.people))}>Preview allocation</button>}
    </div>}>
      <p>{remaining.length} eligible participants unassigned{data.event.allocations_published_at ? ' · Allocation published' : ''}</p>
      {preview && <div className="ecc-inset">
        <h3>Proposed assignments</h3>
        <ul className="ecc-preview-list">{data.teams.map(team => <li key={team.number}><TeamName team={team} /> <span>{preview.filter(row => row.team === team.number).length} new</span>
          <small>{preview.filter(row => row.team === team.number).map(row => data.people.find(person => person.id === row.person)?.full_name).join(', ')}</small></li>)}</ul>
        <div className="ecc-actions"><button className="ecc-primary" onClick={async () => {
          if (await save('allocate', { assignments: preview })) setPreview(null);
        }}>Publish {preview.length} assignments</button><button onClick={() => setPreview(null)}>Cancel</button></div>
      </div>}
    </Panel>
    {editable && <details className="ecc-panel" open={!data.teams.length || undefined}><summary>Add a team</summary>
      <Form key={data.teams.length} label="Add team" reset onSave={values => save('team', { ...values, team: Math.max(0, ...data.teams.map(team => team.number)) + 1 })}>
        <TextField label="Name" name="name" maxLength={80} required /><Field label="Colour"><input name="colour" type="color" defaultValue={['#166534','#2563EB','#DB2777','#D97706','#7C3AED','#0F766E'][data.teams.length%6]} /></Field>
      </Form>
    </details>}

    <div className="ecc-team-grid">{data.teams.map(team => {
      const members = data.people.filter(person => person.team === team.number);
      const standing = ranked.find(row => row.number === team.number);
      const gameScores = data.scores.filter(score => score.team === team.number && score.status === 'approved');
      const representatives = data.representatives.filter(row => row.team === team.number);
      const onDisplay = data.display?.mode === 'seating' && data.display.seating?.number === team.number;
      return <article className="ecc-team-card" key={team.number} data-drag-target={hoverTarget === team.number}
        onDragOver={event => { if (editable && dragged) { event.preventDefault(); setHoverTarget(team.number); } }}
        onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHoverTarget(null); }}
        onDrop={event => {
          event.preventDefault();
          if (editable && dragged) void save('assign', { person: dragged, team: team.number });
          setDragged(''); setHoverTarget(null);
        }}>
        <h2><TeamName team={team} /></h2><p>Table {team.number} · {members.length} assigned{usesCheckIn(data.event.id) && ' · ' + members.filter(person => person.checked_at).length + ' checked in'}</p>
        {editable && <button type="button" disabled={onDisplay} aria-label={`Publish ${team.name} to the display`}
          onClick={() => void save('publish_seating',{team:team.number})}>{onDisplay ? 'On display' : 'Publish team'}</button>}
        <p className="ecc-muted">{unique(members.map(person => person.organisation)).map(([org]) => org + ' ' + members.filter(person => person.organisation === org).length).join(' · ')}</p>
        <p className="ecc-muted">Captain {members.find(person => person.id === team.captain)?.full_name ?? 'unassigned'} · Deputy {members.find(person => person.id === team.deputy)?.full_name ?? 'unassigned'}</p>
        {standing && <p><strong>{standing.points} pts</strong> · Rank {standing.rank}</p>}
        <details><summary>Team members</summary>
          {members.length ? <ul className="ecc-member-list">{members.map(person => <li key={person.id} draggable={editable}
            onDragStart={event => { setDragged(person.id); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', 'Move team member'); }}
            onDragEnd={() => { setDragged(''); setHoverTarget(null); }}>
            {person.full_name}
          </li>)}</ul> : <Empty>No participants assigned.</Empty>}
        </details>
        {(gameScores.length > 0 || representatives.length > 0) && <details><summary>Game scores and representatives</summary>
          <dl className="ecc-definition">{data.games.filter(game => gameScores.some(score => score.game === game.id)
            || representatives.some(row => row.game === game.id)).map(game => <div key={game.id}>
            <dt>{game.name}</dt><dd>{gameScores.find(score => score.game === game.id)?.points ?? 'Awaiting approval'}{gameScores.some(score => score.game === game.id) && ' pts'}</dd>
            <dd>{representatives.filter(row => row.game === game.id).map(row => members.find(person => person.id === row.person)?.full_name).filter(Boolean).join(', ')}</dd>
          </div>)}</dl>
        </details>}
        <ul className="ecc-member-list ecc-print-only">{members.map(person => <li key={person.id}>{person.full_name}</li>)}</ul>
        {editable && <details><summary>Edit team</summary><Form onSave={values => save('team', { ...values, team: team.number })}>
          <TextField label="Team name" name="name" value={team.name} required maxLength={80} />
          <Field label="Team colour"><input name="colour" type="color" defaultValue={team.colour} /></Field>
          {(['captain', 'deputy'] as const).map(key => <Field key={key} label={key === 'captain' ? 'Captain' : 'Deputy captain'}>
            <select name={key} defaultValue={team[key] ?? ''}><option value="">Unassigned</option>
              {members.map(member => <option key={member.id} value={member.id}>{member.full_name}</option>)}</select>
          </Field>)}
        </Form></details>}
      </article>;
    })}</div>
  </>;
}
