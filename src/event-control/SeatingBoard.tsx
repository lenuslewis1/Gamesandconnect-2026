import { useId } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { useEventData } from './api';
import { isLead, type Role, type Snapshot, type Team } from './model';
import { Dot } from './ui';
import './seating.css';

type Table = Pick<Team, 'number' | 'name' | 'colour'>;

export function canViewSeating(role: Role) {
  return isLead(role) || role === 'facilitator' || role === 'check_in';
}

export function seatingMembers(data: Snapshot, table: number) {
  return data.people.filter(person => person.team === table && person.attendance !== 'No');
}

export function SeatingBoard({ table, members }: { table: Table; members?: Snapshot['people'] }) {
  const heading = useId();
  return <section className="ecc-seating-board" aria-labelledby={heading}>
    <p>Find your seat</p>
    <h1 id={heading}>Table {table.number}</h1>
    <h2><Dot colour={table.colour} /> {table.name}</h2>
    {members && (members.length ? <ul className="ecc-seating-names">
      {members.map(person => <li key={person.id}>{person.full_name}</li>)}
    </ul> : <p>No participants are assigned to this table yet.</p>)}
  </section>;
}

export function PublishedSeating({ eventId, table }: { eventId: string; table: Table }) {
  const { user } = useAuth();
  const { data } = useEventData(eventId, user?.id);
  const members = data && canViewSeating(data.role) ? seatingMembers(data,table.number) : undefined;
  return <SeatingBoard table={table} members={members} />;
}
