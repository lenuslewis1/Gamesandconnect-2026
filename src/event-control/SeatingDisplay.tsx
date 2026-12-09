import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { useEventData } from './api';
import { controlPath, displayPath, isLead, rootEvent } from './model';
import { Dot, EventBrand } from './ui';
import './event-control.css';
import './seating.css';

export default function SeatingDisplay() {
  const { eventKey = rootEvent } = useParams();
  const [search, setSearch] = useSearchParams();
  const { user, loading } = useAuth();
  const { data, isError, isPending } = useEventData(eventKey, user?.id);
  const allowed = data && (isLead(data.role) || data.role === 'facilitator' || data.role === 'check_in');
  const teams = allowed ? data.teams : [];
  const index = Math.max(0, teams.findIndex(team => String(team.number) === search.get('table')));
  const table = teams[index];
  const members = allowed && table
    ? data.people.filter(person => person.team === table.number && person.attendance !== 'No')
    : [];
  const teamsPath = `${controlPath}/${eventKey}/teams`;

  function showTable(number: number) {
    setSearch({table:String(number)},{replace:true});
  }

  return <main className="ecc ecc-seating">
    <Helmet><title>Team seating | Games &amp; Connect</title><meta name="robots" content="noindex, nofollow" /></Helmet>
    <header className="ecc-seating-header">
      <EventBrand />
      {allowed && <span>{data.event.name}</span>}
    </header>
    {table ? <>
      <section className="ecc-seating-board" aria-labelledby="seating-table">
        <p>Find your seat</p>
        <h1 id="seating-table">Table {table.number}</h1>
        <h2><Dot colour={table.colour} /> {table.name}</h2>
        {members.length ? <ul className="ecc-seating-names">
          {members.map(person => <li key={person.id}>{person.full_name}</li>)}
        </ul> : <p>No participants are assigned to this table yet.</p>}
      </section>
      <nav className="ecc-seating-controls" aria-label="Choose a table">
        <button type="button" disabled={index === 0} onClick={() => showTable(teams[index-1].number)}>
          <ChevronLeft size={18} aria-hidden="true" /> Previous table
        </button>
        <label><span className="sr-only">Table</span><select value={table.number} onChange={event => showTable(Number(event.target.value))}>
          {teams.map(team => <option key={team.number} value={team.number}>Table {team.number} · {team.name}</option>)}
        </select></label>
        <button type="button" disabled={index === teams.length-1} onClick={() => showTable(teams[index+1].number)}>
          Next table <ChevronRight size={18} aria-hidden="true" />
        </button>
        <Link className="ecc-button" to={`${displayPath}/${eventKey}`}>Return to live display</Link>
      </nav>
    </> : <section className="ecc-seating-board" aria-label="Team seating">
      <h1>Team seating</h1>
      {loading || (user && isPending) ? <p role="status">Loading seating…</p> :
        allowed ? <p>No teams have been set up for this event.</p> : <>
          <p>{!user ? 'Sign in to Event Control to open the seating display.' :
            isError ? 'The seating display is unavailable for this account.' : 'This account does not have access to team seating.'}</p>
          <Link className="ecc-button" to={teamsPath}>Open Event Control</Link>
        </>}
    </section>}
  </main>;
}
