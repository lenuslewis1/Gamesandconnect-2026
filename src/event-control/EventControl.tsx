import { useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { BarChart3, CalendarDays, CheckSquare, ChevronLeft, ChevronRight, Gamepad2, House, LogOut, MapPin, Menu, Monitor, Settings2, ShieldCheck, Trophy, UserCheck, UsersRound, Workflow } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { isAllowedAdminEmail } from '@/lib/adminAccess';
import { supabase } from '@/lib/supabase';
import KeyRootsRegistrations from '@/pages/admin/KeyRootsRegistrations';
import { saveEvent, useEventData } from './api';
import { ConfirmProvider } from './ConfirmDialog';
import { Leaderboard, Scoring } from './Games';
import { GameWorkspace } from './GameWorkspace';
import { RulesTab } from './RulesTab';
import { liveRootsPreview, RegistrationCountSource } from './LiveRegistrationCount';
import { Dashboard, Facilitators, OperationsList, Reports, Settings } from './Operations';
import { Participants, Teams } from './Participants';
import { DisplayControl, Programme } from './Programme';
import { controlPath, date, displayPath, isLead, roleLabels, rootEvent, usesCheckIn, type Role, type Save, type Snapshot } from './model';
import { EventBrand, Field, Form, PanelNotice } from './ui';
import './event-control.css';

const modules = [
  { key: 'dashboard', name: 'Event Dashboard', icon: House, group: 'Overview' },
  { key: 'participants', name: 'Participants', icon: UsersRound, group: 'People' },
  { key: 'check-in', name: 'Check-In', icon: UserCheck, group: 'People' },
  { key: 'teams', name: 'Teams', icon: ShieldCheck, group: 'People' },
  { key: 'games', name: 'Games', icon: Gamepad2, group: 'Competition' },
  { key: 'rules', name: 'Rules & Scoring', icon: CheckSquare, group: 'Competition' },
  { key: 'scoring', name: 'Live Scoring', icon: BarChart3, group: 'Competition' },
  { key: 'leaderboard', name: 'Leaderboard', icon: Trophy, group: 'Competition' },
  { key: 'programme', name: 'Programme & Timers', icon: CalendarDays, group: 'Event operations' },
  { key: 'facilitators', name: 'Facilitators', icon: UsersRound, group: 'Event operations' },
  { key: 'equipment', name: 'Equipment Checklist', icon: CheckSquare, group: 'Event operations' },
  { key: 'awards', name: 'Awards', icon: Trophy, group: 'Event operations' },
  { key: 'display', name: 'Live Display', icon: Monitor, group: 'Event operations' },
  { key: 'reports', name: 'Reports', icon: Workflow, group: 'Administration' },
  { key: 'settings', name: 'Settings', icon: Settings2, group: 'Administration' },
];
const access: Partial<Record<Role, string[]>> = {
  facilitator: ['dashboard','teams','games','rules','scoring','leaderboard','programme','facilitators','equipment','display'],
  judge: ['dashboard','games','rules','scoring','leaderboard','programme','awards','display'],
  technical: ['dashboard','games','rules','leaderboard','programme','facilitators','equipment','display'],
  check_in: ['check-in','participants','teams'],
};
const groups = [...new Set(modules.map(module => module.group))];
const pathFor = (event: string, view: string) => controlPath + '/' + event + '/' + view;
const rehearsal = import.meta.env.DEV && import.meta.env.VITE_EVENT_REHEARSAL === 'true'
  && ['localhost', '127.0.0.1'].includes(window.location.hostname);

export default function EventControl() {
  return import.meta.env.VITE_ROOTS_LIVE_ROSTER === 'true' ? <LiveRootsRoster /> : <EventWorkspace />;
}

function LiveRootsRoster() {
  const { pathname, search } = useLocation();
  const { user, loading, signOut } = useAuth();
  if (new URLSearchParams(search).get('view') === 'count' && window.parent !== window) return <RegistrationCountSource />;
  if (loading) return <Entry>Loading account…</Entry>;
  if (!user) return <AccountForm pathname={pathname} signup={false} liveRoster />;
  if (!isAllowedAdminEmail(user.email)) return <Entry>
    <h1>Registration access required</h1>
    <p>Use a Games &amp; Connect account with access to Roots registrations.</p>
    <button onClick={() => void signOut()}>Sign out</button>
  </Entry>;
  return <main className="ecc">
    <header className="ecc-topbar"><EventBrand /><div className="ecc-actions">
      <button onClick={() => void signOut()}><LogOut size={17} /> Sign out</button></div></header>
    <div className="ecc-content"><KeyRootsRegistrations live /></div>
  </main>;
}

function EventWorkspace() {
  const { eventKey = rootEvent, view } = useParams();
  const { user, loading, signOut } = useAuth();
  const query = useEventData(eventKey, user?.id);
  if (loading) return <Entry>Loading account…</Entry>;
  if (!user) return <SignIn />;
  if (query.isPending) return <Entry>Loading event…</Entry>;
  if (query.isError && 'code' in query.error && query.error.code === '42501') return <Entry>
    <h1>Event access pending</h1>
    <p>Share your account ID with your event lead so they can assign your role.</p>
    <Field label="Your account ID"><input readOnly value={user.id} onFocus={event => event.currentTarget.select()} /></Field>
    <p>Once your role is assigned, check access again.</p>
    <div className="ecc-actions"><button className="ecc-primary" onClick={() => void query.refetch()}>Check access</button>
      <button onClick={() => void signOut()}>Sign out</button></div>
    {rehearsal && <RehearsalSignIn />}
    <EventPicker userId={user.id} eventKey={eventKey} />
  </Entry>;
  if (query.isError) return <Entry>
    <h1>Event unavailable</h1><p role="alert">{query.error.message}</p>
    <div className="ecc-actions"><button onClick={() => void query.refetch()}>Try again</button><button onClick={() => void signOut()}>Sign out</button></div>
    {rehearsal && <RehearsalSignIn />}
    <EventPicker userId={user.id} eventKey={eventKey} />
  </Entry>;
  if (query.data.role === 'viewer') return <Navigate to={displayPath + '/' + eventKey} replace />;
  return <Workspace key={user.id + ':' + eventKey} data={query.data} userId={user.id} view={view} refresh={() => query.refetch()} />;
}

function SignIn() {
  const { pathname, search } = useLocation();
  const signup = new URLSearchParams(search).get('mode') === 'signup';
  return <AccountForm key={pathname + ':' + signup} pathname={pathname} signup={signup} />;
}

function AccountForm({ pathname, signup, liveRoster = false }: { pathname: string; signup: boolean; liveRoster?: boolean }) {
  const [error, setError] = useState('');
  const [checkEmail, setCheckEmail] = useState(false);
  if (checkEmail) return <Entry><h1>{rehearsal ? 'Sign in to your account' : 'Check your email'}</h1>
    <p>{rehearsal ? 'Use your existing account to continue the rehearsal.'
      : 'If the address is eligible for a new account, you’ll receive a confirmation link. Confirm your email, then sign in to request event access.'}</p>
    <Link className="ecc-button ecc-primary" to={pathname}>Back to sign in</Link>
  </Entry>;
  return <Entry><h1>{liveRoster ? 'Live Roots registrations' : signup ? 'Create a staff account' : 'Event Control Centre'}</h1>
    <p>{liveRoster ? 'Sign in with your existing Games & Connect account to view the live roster.'
      : signup ? 'Your event lead assigns your role after you sign up.' : 'Sign in with your Games & Connect staff account.'}</p>
    {signup && rehearsal && <p className="ecc-muted">Local rehearsal. Accounts are temporary and signup sends no email.</p>}
    <Form label={signup ? 'Create account' : 'Sign in'} onSave={async values => {
      setError('');
      const email = values.email.trim().toLowerCase();
      try {
        if (!signup) {
          const { error } = await supabase.auth.signInWithPassword({ email, password: values.password });
          if (error) throw error;
          return true;
        }
        if (values.password !== values.confirm_password) {
          setError('Passwords must match.');
          return false;
        }
        const { data, error } = await supabase.auth.signUp({
          email, password: values.password,
          options: { emailRedirectTo: new URL(pathname, window.location.origin).href },
        });
        if (error && !['user_already_exists','email_exists'].includes(error.code ?? '')) throw error;
        if (!data?.session) setCheckEmail(true);
        return true;
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : 'Account service unavailable. Try again.');
        return false;
      }
    }}>
      <Field label="Email"><input type="email" name="email" autoComplete="username" required maxLength={254} /></Field>
      <Field label={signup ? 'Password (at least 12 characters)' : 'Password'}>
        <input type="password" name="password" autoComplete={signup ? 'new-password' : 'current-password'} required minLength={signup ? 12 : undefined} />
      </Field>
      {signup && <Field label="Confirm password"><input type="password" name="confirm_password" autoComplete="new-password" required /></Field>}
    </Form>
    {error && <p className="ecc-feedback ecc-feedback-error" role="alert">{error}</p>}
    {!liveRoster && <p>{signup ? 'Already have an account? ' : 'New event staff? '}
      <Link className="ecc-auth-link" to={signup ? pathname : { pathname, search: '?mode=signup' }}>{signup ? 'Sign in' : 'Create an account'}</Link>
    </p>}
    {rehearsal && <RehearsalSignIn />}
  </Entry>;
}

function RehearsalSignIn() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { eventKey = rootEvent } = useParams();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function openRehearsal() {
    setPending(true);
    setError('');
    try {
      const response = await fetch('/auth/v1/rehearsal-admin', { method: 'POST' });
      if (!response.ok) throw new Error('The rehearsal sign-in is unavailable.');
      const { access_token, refresh_token } = await response.json();
      const { error } = await supabase.auth.setSession({ access_token, refresh_token });
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ['event-control'] });
      navigate(pathFor(eventKey, 'dashboard'), { replace: true });
    } catch {
      setError('Could not open the rehearsal. Try again.');
    } finally {
      setPending(false);
    }
  }
  return <div className="ecc-rehearsal-signin">
    <button className="ecc-primary" disabled={pending} onClick={() => void openRehearsal()}>
      {pending ? 'Signing in…' : 'Open rehearsal as Games & Connect'}
    </button>
    {error && <p role="alert">{error}</p>}
  </div>;
}

function Entry({ children }: { children: ReactNode }) {
  return <main className="ecc ecc-entry"><div><EventBrand />{children}</div></main>;
}

function EventPicker({ userId, eventKey }: { userId: string; eventKey: string }) {
  const { data: events } = useQuery({
    queryKey: ['event-ops-list',userId],
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('event_ops_list').abortSignal(signal);
      if (error) throw error;
      return data as { id: string; name: string }[];
    },
  });
  if (!events?.length || (events.length === 1 && events[0].id === eventKey)) return null;
  return <details className="ecc-event-picker">
    <summary>Switch event</summary>
    <ul>{events.map(event => <li key={event.id}><Link to={pathFor(event.id, 'dashboard')}>{event.name}</Link></li>)}</ul>
  </details>;
}

const saveMessages: Record<string,string> = {
  publish_rules: 'Rules published to the audience display.',
  publish_seating: 'Team published to the display.',
  restart_team_setup: 'Team Setup timer restarted.',
  check_in: 'Participant checked in.', undo_check_in: 'Check-in reversed.', walk_in: 'Walk-in registered and checked in.',
  allocate: 'Team assignments published.', submit_score: 'Result saved.', review_score: 'Score decision saved.', record_score_points: 'Championship points saved.',
  display: 'Audience display updated.', create_event: 'Event created.', reset_scores: 'Scores reset.', reset_game: 'Game reset. You can start a fresh round.',
  record_limbo_points: 'Limbo points saved.',
};
function Workspace({ data, userId, view, refresh }: { data: Snapshot; userId: string; view?: string; refresh: () => Promise<unknown> }) {
  const location = useLocation();
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const pending = useRef(false);
  const checkInEnabled = usesCheckIn(data.event.id);
  const canOpenCheckIn = isLead(data.role) && checkInEnabled;
  const allowed = modules.filter(module => (data.event.id === rootEvent || module.key !== 'rules') && (checkInEnabled || module.key !== 'check-in')
    && (isLead(data.role) || access[data.role]?.includes(module.key)));
  const module = allowed.find(item => item.key === view) ?? allowed[0];
  const { event } = data;

  async function write(eventKey: string, operation: string, payload: Record<string, unknown>) {
    if (pending.current) return false;
    pending.current = true;
    setNotice(null);
    try {
      await saveEvent(eventKey, operation, payload);
      if (operation === 'create_event') await queryClient.invalidateQueries({ queryKey: ['event-ops-list',userId] });
      await refresh();
      setNotice({ text: saveMessages[operation] ?? 'Changes saved.' });
      return true;
    } catch (error) {
      setNotice({ error: true, text: typeof error === 'object' && error && 'message' in error ? String(error.message) : 'Could not save the change.' });
      return false;
    } finally { pending.current = false; }
  }
  const save: Save = (operation, payload) => write(event.id, operation, payload);
  const feedback = notice && <div role={notice.error ? 'alert' : 'status'} className={'ecc-feedback' + (notice.error ? ' ecc-feedback-error' : '')}>
    <span>{notice.text}</span><button aria-label="Dismiss message" onClick={() => setNotice(null)}>×</button>
  </div>;
  const legacyGame = view === 'charades' ? 'charades' : view === 'quiz' ? 'kahoot' : view === 'fixtures' ? 'tug' : null;
  if (legacyGame && allowed.some(item => item.key === 'games')) {
    const search = new URLSearchParams(location.search);
    search.set('game',legacyGame);
    return <Navigate replace to={{pathname:pathFor(event.id,'games'),search:`?${search}`,hash:location.hash}} />;
  }
  if (view && view !== module.key) return <Navigate replace to={pathFor(event.id, module.key)} />;
  return <div className={'ecc ecc-shell' + (collapsed ? ' ecc-collapsed' : '')}>
    {mobile && <button className="ecc-scrim" onClick={() => setMobile(false)} aria-label="Close navigation" />}
    <aside className={'ecc-sidebar' + (mobile ? ' ecc-sidebar-open' : '')} id="event-control-navigation">
      <div className="ecc-sidebar-brand"><EventBrand compact={collapsed && !mobile} subtitle="Event Control Centre" /></div>
      <nav aria-label="Event Control Centre" className="ecc-nav">
        {groups.map(group => {
          const entries = allowed.filter(item => item.group === group);
          return entries.length > 0 && <div key={group}><h2>{group}</h2>{entries.map(({ key,name,icon: Icon }) => <Link to={pathFor(event.id,key)}
            aria-current={module.key === key ? 'page' : undefined} key={key} title={name} onClick={() => { setMobile(false); setNotice(null); }}>
            <Icon size={17}/><span>{name}</span>
          </Link>)}</div>;
        })}
      </nav>
      <div className="ecc-sidebar-foot"><button onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}>
        {collapsed ? <ChevronRight size={18} /> : <><ChevronLeft size={18} /> Collapse sidebar</>}
      </button></div>
    </aside>
    <main className="ecc-workspace">
      <header className="ecc-topbar">
        <button className="ecc-menu" aria-expanded={mobile} aria-controls="event-control-navigation" aria-label="Open navigation" onClick={() => setMobile(!mobile)}><Menu size={22} /></button>
        <div className="ecc-topbar-brand"><EventBrand compact /></div>
        <span className="ecc-topbar-context">{module.group} <ChevronRight size={14} /> <strong>{module.name}</strong></span>
        <div className="ecc-actions"><EventPicker userId={userId} eventKey={event.id} />
          <span className="ecc-role">{roleLabels[data.role]}</span>
          <button onClick={() => void signOut()} title="Sign out" aria-label="Sign out"><LogOut size={17} /></button></div>
      </header>
      <div className="ecc-content">
        <header className="ecc-page-heading"><div>
          <h1>{module.key === 'dashboard' ? event.name : module.name}</h1>
          <p><span><CalendarDays size={15} /> {date(event.starts_at,event.time_zone)}</span><span><MapPin size={15} /> {event.venue}</span></p>
        </div>
        <div className="ecc-actions">
          {rehearsal && event.id === rootEvent && ['dashboard', 'participants'].includes(module.key) &&
            <a className="ecc-button" href={liveRootsPreview} target="_blank" rel="noreferrer">Open live Roots roster ↗</a>}
          {module.key === 'dashboard' && <Link className="ecc-button ecc-primary" to={pathFor(event.id,canOpenCheckIn ? 'check-in' : 'programme')}>
            {canOpenCheckIn ? <><UserCheck size={17} /> Open check-in</> : <><CalendarDays size={17} /> View programme</>}
          </Link>}
        </div></header>
        {feedback}
        <ConfirmProvider key={module.key}><PanelNotice.Provider value={feedback}>
        <div className="ecc-sections" key={module.key}>
          {module.key === 'dashboard' && <Dashboard data={data} save={save} userId={userId} go={next => navigate(pathFor(event.id,next))}
            liveRoster={rehearsal && event.id === rootEvent} />}
          {module.key === 'participants' && <Participants data={data} save={save} />}
          {module.key === 'check-in' && <Participants data={data} save={save} checkIn />}
          {module.key === 'teams' && <Teams data={data} save={save} />}
          {module.key === 'games' && <GameWorkspace data={data} save={save} userId={userId} refresh={refresh} onSelect={() => setNotice(null)} />}
          {module.key === 'rules' && <RulesTab data={data} save={save} />}
          {module.key === 'scoring' && <Scoring data={data} save={save} userId={userId} />}
          {module.key === 'leaderboard' && <Leaderboard data={data} save={save} />}
          {module.key === 'programme' && <Programme data={data} save={save} />}
          {module.key === 'display' && <DisplayControl data={data} save={save} />}
          {module.key === 'facilitators' && <Facilitators data={data} save={save} userId={userId} />}
          {module.key === 'reports' && <Reports data={data} />}
          {module.key === 'settings' && <Settings data={data} save={save} create={(key, values) => write(key,'create_event',values)} />}
          {(module.key === 'equipment' || module.key === 'awards') &&
            <OperationsList data={data} save={save} kind={module.key} />}
        </div>
        </PanelNotice.Provider></ConfirmProvider>
      </div>
    </main>
  </div>;
}
