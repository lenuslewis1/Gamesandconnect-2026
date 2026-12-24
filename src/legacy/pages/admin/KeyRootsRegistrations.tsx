import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/lib/supabase';

type Attendance = 'Yes' | 'No' | 'Yet to confirm';

type Registration = {
  id: string;
  created_at: string;
  full_name: string;
  organisation: string;
  department: string;
  sex: string | null;
  phone: string | null;
  email: string | null;
  game_preferences: string[];
  activity_type: string | null;
  accessibility: string | null;
  attendance: Attendance | null;
  attendee_type: string | null;
  games_availability: string | null;
  mixed_team: string | null;
  acknowledged: boolean;
};

const attendanceStyles: Record<Attendance | 'Not recorded', { label: string; style: string }> = {
  Yes: { label: 'Attending', style: 'bg-[#e5f5df] text-[#285633]' },
  No: { label: 'Declined', style: 'bg-[#faebe8] text-[#813a32]' },
  'Yet to confirm': { label: 'Yet to confirm', style: 'bg-[#fbf2dc] text-[#68521c]' },
  'Not recorded': { label: 'Not recorded', style: 'bg-[#edf2ee] text-[#576b60]' },
};

const ghanaDate = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Accra',
});

async function fetchRegistrations(signal: AbortSignal) {
  const rows: Registration[] = [];
  const batchSize = 500;
  for (let offset = 0; ; offset += batchSize) {
    const { data, error } = await supabase.from('key_roots_registrations')
      .select('id, created_at, full_name, organisation, department, sex, phone, email, game_preferences, activity_type, accessibility, attendance, attendee_type, games_availability, mixed_team, acknowledged')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + batchSize - 1)
      .abortSignal(signal);
    if (error) throw error;
    rows.push(...data);
    if (data.length < batchSize) return rows;
  }
}

function ResponseField({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0">
    <dt className="text-xs font-medium text-[#597064]">{label}</dt>
    <dd className="mt-1 break-words text-sm text-[#10291d]">{children || 'Not provided'}</dd>
  </div>;
}

function RegistrationRow({ row }: { row: Registration }) {
  const attendance = attendanceStyles[row.attendance ?? 'Not recorded'];
  const received = ghanaDate.format(new Date(row.created_at));

  return <details className="group">
    <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-3 gap-y-1 px-4 py-4 hover:bg-[#f5f9f4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#43855c] sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_8rem_9rem_1rem] [&::-webkit-details-marker]:hidden">
      <span className="order-1 break-words font-semibold">{row.full_name}</span>
      <span className="order-4 col-span-3 min-w-0 break-words text-sm text-[#40594a] lg:order-2 lg:col-span-1">
        {row.organisation}<span className="block text-xs text-[#597064]">{row.department}</span>
      </span>
      <span className={`order-2 justify-self-start rounded-full px-2.5 py-1 text-xs font-semibold lg:order-3 ${attendance.style}`}>{attendance.label}</span>
      <time dateTime={row.created_at} className="order-4 hidden text-xs text-[#597064] lg:block">{received}</time>
      <ChevronDown aria-hidden="true" className="order-3 h-4 w-4 text-[#597064] transition-transform group-open:rotate-180 motion-reduce:transition-none lg:order-5" />
    </summary>
    <div className="grid gap-6 border-t border-[#e2ebe2] bg-[#f8fbf7] px-4 py-5 sm:px-6 xl:grid-cols-2">
      <div>
        <h3 className="mb-3 !font-sans text-sm !font-semibold">Participant details</h3>
        <dl className="grid grid-cols-2 gap-4">
          <ResponseField label="Attending as">{row.attendee_type}</ResponseField>
          <ResponseField label="Sex">{row.sex}</ResponseField>
          <ResponseField label="Phone / WhatsApp">{row.phone}</ResponseField>
          <ResponseField label="Email">{row.email}</ResponseField>
          <ResponseField label="Acknowledgement">{row.acknowledged ? 'Acknowledged' : 'Not recorded'}</ResponseField>
          <ResponseField label="Received (Ghana time)"><time dateTime={row.created_at}>{received}</time></ResponseField>
        </dl>
      </div>
      <div>
        <h3 className="mb-3 !font-sans text-sm !font-semibold">Games and participation</h3>
        <dl className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><ResponseField label="Games of interest">
            {row.game_preferences.length > 0 && <ul className="flex flex-wrap gap-1.5">
              {row.game_preferences.map(game => <li key={game} className="rounded-md bg-[#e7f0e5] px-2 py-1 text-xs text-[#345742]">{game}</li>)}
            </ul>}
          </ResponseField></div>
          <ResponseField label="Preferred activities">{row.activity_type}</ResponseField>
          <ResponseField label="Games session availability">{row.games_availability}</ResponseField>
          <ResponseField label="Mixed-company team">{row.mixed_team}</ResponseField>
          <div className="sm:col-span-2"><ResponseField label="Accessibility notes">
            {row.accessibility && <span className="whitespace-pre-wrap">{row.accessibility}</span>}
          </ResponseField></div>
        </dl>
      </div>
    </div>
  </details>;
}

export default function KeyRootsRegistrations({ live = false }: { live?: boolean }) {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const { data, dataUpdatedAt, isPending, isError, isFetching, refetch } = useQuery({
    queryKey: ['admin', 'key-roots-registrations', user?.id],
    queryFn: ({ signal }) => fetchRegistrations(signal),
    enabled: Boolean(user),
    gcTime: 0,
    retry: false,
    refetchInterval: live ? 15_000 : false,
  });

  const term = search.trim().toLowerCase();
  const organisationTotals = new Map([
    ['Key Architectural', 0],
    ['Roots Hospitality International', 0],
    ['Other / Invited Guest', 0],
  ]);
  for (const row of data ?? []) {
    const organisation = row.organisation === 'Key Architects' ? 'Key Architectural' : row.organisation;
    organisationTotals.set(organisation, (organisationTotals.get(organisation) ?? 0) + 1);
  }
  const visibleRows = (data ?? []).filter(row => [row.full_name, row.organisation, row.department]
    .some(value => value.toLowerCase().includes(term)));

  return <section className="mx-auto max-w-[1400px] text-[#10291d]">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{live ? 'Live Roots registrations' : 'Key&Roots registrations'}</h1>
        <p className="mt-2 text-sm text-[#597064]">Wednesday, 9 December 2026 · The Conclave, Osu</p>
        {live && <p className="mt-2 text-sm text-[#597064]">Read-only roster · Refreshes every 15 seconds while open
          {dataUpdatedAt > 0 && ' · Last updated ' + ghanaDate.format(dataUpdatedAt) + ' (Ghana time)'}</p>}
      </div>
      <Button variant="outline" onClick={() => void refetch()} disabled={isFetching}>
        <RefreshCw aria-hidden="true" className={`mr-2 h-4 w-4 ${isFetching ? 'motion-safe:animate-spin' : ''}`} /> Refresh
      </Button>
    </header>

    {data && <section aria-labelledby="key-roots-organisation-totals" className="mt-6 rounded-xl border border-[#dfe8e1] bg-white p-4 sm:p-6">
      <h2 id="key-roots-organisation-totals" className="!font-sans !text-lg !font-semibold !tracking-normal">Registrations by organisation</h2>
      <dl className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[...organisationTotals].map(([organisation, total]) => <div key={organisation} className="rounded-lg bg-[#f5f9f4] p-3">
          <dt className="text-sm text-[#597064]">{organisation}</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">{total}</dd>
        </div>)}
      </dl>
    </section>}

    <div className="mt-6 overflow-hidden rounded-xl border border-[#dfe8e1] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e2ebe2] px-4 py-4 sm:px-6">
        <div>
          <h2 className="!font-sans !text-lg !font-semibold !tracking-normal">Participant responses</h2>
          {data && <p aria-live="polite" className="mt-1 text-sm text-[#597064]">
            {data.length} {data.length === 1 ? 'response' : 'responses'} · {data.filter(row => row.attendance === 'Yes').length} attending
            {term && ` · ${visibleRows.length} shown`}
          </p>}
        </div>
        <label className="relative w-full sm:w-72">
          <span className="sr-only">Search participants</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#597064]" />
          <Input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Name, organisation or department" className="pl-9" />
        </label>
      </div>
      {isPending && <p role="status" className="p-6 text-sm text-[#597064]">Loading registrations…</p>}
      {isError && <p role="alert" className="p-6 text-sm text-red-700">Couldn’t load registrations. Select Refresh to try again.</p>}
      {data && !visibleRows.length && <p className="p-6 text-sm text-[#597064]">{term ? 'No responses match your search.' : 'No registrations yet.'}</p>}
      {visibleRows.length > 0 && <>
        <div aria-hidden="true" className="hidden gap-3 bg-[#f5f9f4] px-6 py-2.5 text-xs font-semibold text-[#597064] lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_8rem_9rem_1rem]">
          <span>Participant</span><span>Organisation and department</span><span>Attendance</span><span>Received</span>
        </div>
        <div className="divide-y divide-[#e2ebe2]">{visibleRows.map(row => <RegistrationRow key={row.id} row={row} />)}</div>
      </>}
    </div>
  </section>;
}
