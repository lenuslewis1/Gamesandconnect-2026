import { useEffect, useRef, useState, type ReactNode } from 'react';
import { EventPlanner } from './EventPlanner';
import { EventDirectory } from './EventDirectory';
import { useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowUpRight, ChevronsUpDown, LayoutGrid, PanelLeftClose, PanelLeftOpen, BarChart3, CalendarDays, CheckSquare, ChevronRight, Gamepad2, House, LogOut, MapPin, Menu, Monitor, Play, Settings2, ShieldCheck, Trophy, UserCheck, UsersRound, Workflow } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { isAllowedAdminEmail } from '@/lib/adminAccess';
import { supabase } from '@/lib/supabase';
import KeyRootsRegistrations from '@/pages/admin/KeyRootsRegistrations';
import { saveEvent, useEventData } from './api';
import { ConfirmProvider } from './ConfirmDialog';
import { ScoreSheet } from './ScoreSheet';
import { Leaderboard, Scoring } from './Games';
import { GameWorkspace } from './GameWorkspace';
import { RulesTab } from './RulesTab';
import { liveRootsPreview, RegistrationCountSource } from './LiveRegistrationCount';
import { Dashboard, Facilitators, OperationsList, Reports, Settings } from './Operations';
import { Participants, Teams } from './Participants';
import { DisplayControl, Programme } from './Programme';
import { controlPath, date, displayPath, isLead, roleLabels, rootEvent, usesCheckIn, type Role, type Save, type Snapshot } from './model';
import { EventBrand, Field, Form, PanelNotice } from './ui';
import { JumpMenu } from './JumpMenu';
import './event-control.css';
import './workspace.css';

const modules = [
  { key: 'dashboard', name: 'Event Dashboard', icon: House, group: 'Overview' },
  { key: 'plan', name: 'Plan programme', icon: Workflow, group: 'Overview' },
  { key: 'participants', name: 'Guest list', icon: UsersRound, group: 'People' },
  { key: 'check-in', name: 'Check-in', icon: UserCheck, group: 'People' },
  { key: 'teams', name: 'Teams', icon: ShieldCheck, group: 'People' },
  { key: 'games', name: 'Games', icon: Gamepad2, group: 'Competition' },
  { key: 'rules', name: 'Game rules', icon: CheckSquare, group: 'Competition' },
  { key: 'scoring', name: 'Scoring', icon: BarChart3, group: 'Competition' },
  { key: 'leaderboard', name: 'Leaderboard', icon: Trophy, group: 'Competition' },
  { key: 'programme', name: 'Programme', icon: CalendarDays, group: 'Event operations' },
  { key: 'facilitators', name: 'Staff', icon: UsersRound, group: 'Event operations' },
  { key: 'equipment', name: 'Equipment', icon: CheckSquare, group: 'Event operations' },
  { key: 'awards', name: 'Awards', icon: Trophy, group: 'Event operations' },
  { key: 'display', name: 'Live display', icon: Monitor, group: 'Event operations' },
  { key: 'reports', name: 'Reports', icon: Workflow, group: 'Administration' },
  { key: 'settings', name: 'Event details', icon: Settings2, group: 'Administration' },
];
const access: Partial<Record<Role, string[]>> = {
  facilitator: ['dashboard','teams','games','rules','scoring','leaderboard','programme','facilitators','equipment','display'],
  judge: ['dashboard','games','rules','scoring','leaderboard','programme','awards','display'],
  technical: ['dashboard','games','rules','leaderboard','programme','facilitators','equipment','display'],
  check_in: ['check-in','participants','teams'],
};
const sections = [
  {name:'Overview',icon:LayoutGrid,keys:['dashboard']},
  {name:'Event setup',icon:Settings2,keys:['plan','equipment','facilitators','settings']},
  {name:'Guests & teams',icon:UsersRound,keys:['participants','check-in','teams']},
  {name:'Run event',icon:Play,keys:['programme','games','rules']},
  {name:'Results',icon:Trophy,keys:['scoring','leaderboard','awards']},
  {name:'Live display',icon:Monitor,keys:['display']},
  {name:'Reports',icon:BarChart3,keys:['reports']},
];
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
  const { eventKey = '', view } = useParams();
  const { user, loading, signOut } = useAuth();
  const query = useEventData(eventKey, eventKey ? user?.id : undefined);
  if (loading) return <Entry>Loading account…</Entry>;
  if (!user) return <SignIn />;
  if (!eventKey) return <EventDirectory userId={user.id} signOut={signOut} />;
  if (query.isPending) return <Entry>Loading event…</Entry>;
  if (query.isError && 'code' in query.error && query.error.code === '42501') return <Entry>
    <h1>Event access pending</h1>
    <p>Share your account ID with your event lead so they can assign your role.</p>
    <Field label="Your account ID"><input readOnly value={user.id} onFocus={event => event.currentTarget.select()} /></Field>
    <p>Once your role is assigned, check access again.</p>
    <div className="ecc-actions"><button className="ecc-primary" onClick={() => void query.refetch()}>Check access</button>
      <button onClick={() => void signOut()}>Sign out</button></div>
    {rehearsal && <RehearsalSignIn />}
    <Link className="ecc-button" to={controlPath}>All events</Link>
  </Entry>;
  if (query.isError) return <Entry>
    <h1>Event unavailable</h1><p role="alert">{query.error.message}</p>
    <div className="ecc-actions"><button onClick={() => void query.refetch()}>Try again</button><button onClick={() => void signOut()}>Sign out</button></div>
    {rehearsal && <RehearsalSignIn />}
    <Link className="ecc-button" to={controlPath}>All events</Link>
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
  const { eventKey = '' } = useParams();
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
      navigate(eventKey ? pathFor(eventKey, 'dashboard') : controlPath, { replace: true });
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

const saveMessages: Record<string,string> = {
  save_plan: 'Event plan saved.',
  register: 'Participant added to the guest list.',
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

  const canPlan = isLead(data.role) && data.event.id !== rootEvent &&
    data.activities.every(a=>['upcoming','preparing','ready'].includes(a.status));
  const allowed = modules.filter(module => (module.key !== 'plan' || canPlan)
    && (data.games.length > 0 || !['scoring','leaderboard'].includes(module.key))
    && (data.event.competition !== false || (module.group !== 'Competition' && module.key !== 'teams')) && (module.key !== 'rules' || data.games.length > 0) && (checkInEnabled || module.key !== 'check-in')
    && (isLead(data.role) || access[data.role]?.includes(module.key)));
  const module = allowed.find(item => item.key === view) ?? (data.role==='check_in' ? allowed.find(item=>item.key==='check-in') : undefined) ?? allowed[0];
  const { event } = data;
  const visibleSections = sections.map(section=>({...section,name:section.name==='Guests & teams' && !event.competition?'Guests':section.name,entries:section.keys.flatMap(key=>allowed.filter(item=>item.key===key))})).filter(section=>section.entries.length);
  const current = visibleSections.find(section=>section.keys.includes(module.key))!;
  useEffect(()=>{
    setMobile(false);
    if (!location.search.includes('activity=')) window.scrollTo(0,0);
    setNotice(previous=>previous?.error ? null : previous);
  },[module.key]);
  useEffect(()=>{
    if (!notice || notice.error) return;
    const timer = window.setTimeout(()=>setNotice(null),3500);
    return ()=>window.clearTimeout(timer);
  },[notice]);

  async function write(eventKey: string, operation: string, payload: Record<string, unknown>) {
    if (pending.current) return false;
    pending.current = true;
    setNotice(null);
    try {
      await saveEvent(eventKey, operation, payload);
      if (operation === 'settings' || operation === 'save_plan') await queryClient.invalidateQueries({ queryKey: ['event-ops-list',userId] });
      await refresh();
      setNotice(operation==='activity' ? null : { text: saveMessages[operation] ?? 'Changes saved.' });
      return true;
    } catch (error) {
      if (operation === 'save_plan') window.scrollTo(0,0);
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
  return <div data-page={module.key} className={'ecc ecc-shell' + (collapsed ? ' ecc-collapsed' : '')}>
    {mobile && <button className="ecc-scrim" onClick={() => setMobile(false)} aria-label="Close navigation" />}
    <aside className={'ecc-sidebar' + (mobile ? ' ecc-sidebar-open' : '')} id="event-control-navigation">
      <div className="ecc-sidebar-brand"><EventBrand compact={collapsed && !mobile} subtitle="Event control" /></div>
      <Link className="ec-switch" to={controlPath} title="All events"><CalendarDays size={17}/><span><small>Current event</small><strong>{event.name}</strong></span><ChevronsUpDown size={15}/></Link>
      <nav aria-label="Event Control Centre" className="ecc-nav">
        <h2>Workspace</h2><div>{visibleSections.map(({name,icon:Icon,entries})=>
          <Link key={name} title={name} aria-label={name} aria-current={current.name===name?'page':undefined}
            to={pathFor(event.id,entries[0].key)} onClick={()=>{setMobile(false);setNotice(null);}}>
            <Icon size={19}/><span>{name}</span>
          </Link>)}</div>
      </nav>
      <div className="ec-user">
        <span>{roleLabels[data.role].split(' ').map(word=>word[0]).join('').slice(0,2)}</span>
        <div><strong>{roleLabels[data.role]}</strong><small>{rehearsal?'Local rehearsal':'Event access'}</small></div>
        <button onClick={() => void signOut()} title="Sign out" aria-label="Sign out"><LogOut size={17}/></button>
      </div>
      <div className="ecc-sidebar-foot"><button onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}>
        {collapsed ? <PanelLeftOpen size={18} /> : <><PanelLeftClose size={18} /> Collapse sidebar</>}
      </button></div>
    </aside>
    <main className="ecc-workspace">
      <header className="ecc-topbar">
        <button className="ecc-menu" aria-expanded={mobile} aria-controls="event-control-navigation" aria-label="Open navigation" onClick={() => setMobile(!mobile)}><Menu size={22} /></button>
        <div className="ecc-topbar-brand"><EventBrand compact /></div>
        <span className="ecc-topbar-context"><Link to={controlPath}>All events</Link><ChevronRight size={14}/>
          {module.key!=='dashboard' && allowed.some(m=>m.key==='dashboard') && <><Link to={pathFor(event.id,'dashboard')}>{event.name}</Link><ChevronRight size={14}/></>}
          <strong>{current.name}</strong></span>
        <div className="ecc-actions">
          {module.key!=='dashboard' && allowed.some(m=>m.key==='dashboard') && <Link className="ecc-button ecc-home-link" to={pathFor(event.id,'dashboard')} aria-label="Overview"><House size={17}/></Link>}
          <JumpMenu data={data} allowed={allowed}/>
          <Link className="ecc-button ec-all-mobile" to={controlPath}>All events</Link>
          {module.key!=='display' && allowed.some(m=>m.key==='display') && <a className="ecc-button ec-project" href={displayPath+'/'+event.id} target="_blank" rel="noreferrer" aria-label="Open audience display"><Monitor size={16}/><span>Audience display</span><ArrowUpRight size={14}/></a>}
        </div>
      </header>
      <div className="ecc-content">
        <header className="ecc-page-heading"><div>
          <h1>{module.key === 'dashboard' ? event.name : module.key==='plan' && location.search==='?new=1' ? '2 of 2 · Plan programme' : module.name}</h1>
          <p>{module.key !== 'dashboard' && <span>{event.name}</span>}<span><CalendarDays size={15} /> {date(event.starts_at,event.time_zone)}</span><span><MapPin size={15} /> {event.venue}</span></p>
        </div>
        <div className="ecc-actions">
          {rehearsal && event.id === rootEvent && ['dashboard', 'participants'].includes(module.key) &&
            <a className="ecc-button" href={liveRootsPreview} target="_blank" rel="noreferrer">Open live Roots roster ↗</a>}
          {canPlan && ['games','programme'].includes(module.key) &&
            <Link className="ecc-button ecc-primary" to={pathFor(event.id,'plan')}>Choose games &amp; plan</Link>}
          {module.key==='dashboard' && checkInEnabled && isLead(data.role) &&
            <Link className="ecc-button ec-checkin" to={pathFor(event.id,'check-in')}><UserCheck size={17}/> Check-in</Link>}
        </div></header>
        {current.entries.length>1 && <nav className="ecc-subnav" aria-label={current.name}>
          {current.entries.map(({icon:Icon,...item})=><Link key={item.key} aria-current={item.key===module.key?'page':undefined} to={pathFor(event.id,item.key)}><Icon size={16}/>{item.name}</Link>)}
        </nav>}
        {feedback}
        <ConfirmProvider key={module.key}><PanelNotice.Provider value={feedback}>
        <div className="ecc-sections" key={module.key}>
          {module.key === 'dashboard' && <Dashboard data={data} save={save} userId={userId} go={next => navigate(pathFor(event.id,next))}
            liveRoster={rehearsal && event.id === rootEvent} />}
          {module.key === 'plan' && <EventPlanner data={data} save={save} />}
          {module.key === 'participants' && <Participants data={data} save={save} />}
          {module.key === 'check-in' && <Participants data={data} save={save} checkIn />}
          {module.key === 'teams' && <Teams data={data} save={save} />}
          {module.key === 'games' && <GameWorkspace data={data} save={save} userId={userId} refresh={refresh} onSelect={() => setNotice(null)} />}
          {module.key === 'rules' && <RulesTab data={data} save={save} />}
          {module.key === 'scoring' && <><ScoreSheet data={data} save={save} userId={userId} /><Scoring data={data} save={save} userId={userId} /></>}
          {module.key === 'leaderboard' && <Leaderboard data={data} save={save} />}
          {module.key === 'programme' && <Programme data={data} save={save} />}
          {module.key === 'display' && <DisplayControl data={data} save={save} />}
          {module.key === 'facilitators' && <Facilitators data={data} save={save} userId={userId} />}
          {module.key === 'reports' && <Reports data={data} />}
          {module.key === 'settings' && <Settings data={data} save={save} />}
          {(module.key === 'equipment' || module.key === 'awards') &&
            <OperationsList data={data} save={save} kind={module.key} />}
        </div>
        </PanelNotice.Provider></ConfirmProvider>
      </div>
    </main>
  </div>;
}
