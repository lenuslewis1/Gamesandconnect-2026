import { useRef } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { useDisplay, useEventData } from './api';
import { FullscreenButton } from './FullscreenButton';
import { controlPath, displayPath, rootEvent } from './model';
import { canViewSeating, SeatingBoard, seatingMembers } from './SeatingBoard';
import { EventBrand } from './ui';
import './event-control.css';

export default function SeatingDisplay() {
  const screen = useRef<HTMLElement>(null);
  const { eventKey = rootEvent } = useParams();
  const [search, setSearch] = useSearchParams();
  const { user, loading } = useAuth();
  const { data, isError, isPending } = useEventData(eventKey, user?.id);
  const { data: display } = useDisplay(eventKey);
  const allowed = data && canViewSeating(data.role);
  const teams = allowed ? data.teams : [];
  const publishedTable = display?.mode === 'seating' ? display.seating?.number : undefined;
  const selectedTable = publishedTable === undefined ? search.get('table') : String(publishedTable);
  const index = Math.max(0, teams.findIndex(team => String(team.number) === selectedTable));
  const table = teams[index];
  const members = allowed && table ? seatingMembers(data,table.number) : [];
  const teamsPath = `${controlPath}/${eventKey}/teams`;

  function showTable(number: number) {
    setSearch({table:String(number)},{replace:true});
  }

  return <main className="ecc ecc-seating ecc-projection" ref={screen}>
    <Helmet><title>Team seating | Games &amp; Connect</title><meta name="robots" content="noindex, nofollow" /></Helmet>
    <header className="ecc-seating-header">
      <EventBrand />
      {allowed && <span>{data.event.name}</span>}
      <FullscreenButton target={screen} name="Seating display" projection />
    </header>
    {table ? <>
      <SeatingBoard table={table} members={members} />
      <nav className="ecc-seating-controls" aria-label="Choose a table">
        {publishedTable === undefined ? <>
        <button type="button" disabled={index === 0} onClick={() => showTable(teams[index-1].number)}>
          <ChevronLeft size={18} aria-hidden="true" /> Previous table
        </button>
        <label><span className="sr-only">Table</span><select value={table.number} onChange={event => showTable(Number(event.target.value))}>
          {teams.map(team => <option key={team.number} value={team.number}>Table {team.number} · {team.name}</option>)}
        </select></label>
        <button type="button" disabled={index === teams.length-1} onClick={() => showTable(teams[index+1].number)}>
          Next table <ChevronRight size={18} aria-hidden="true" />
        </button>
        </> : <span>Following the published team</span>}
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
