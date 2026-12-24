import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Plus, Search, MapPin, LogOut, CalendarDays, Gamepad2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { saveEvent } from './api';
import { controlPath, date, time, roleLabels, type EventInfo, type Role } from './model';
import { EventFields } from './Operations';
import { EventBrand, Field, Form, Panel } from './ui';

type Listing = EventInfo & {role: Role; activities: number; completed: number};
const phases = ['All','In progress','Upcoming','Past'];

export function EventDirectory({userId, signOut}: {userId:string; signOut:()=>void}) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [term,setTerm] = useState('');
  const [phase,setPhase] = useState('All');
  const [creating,setCreating] = useState(false);
  const [source,setSource] = useState('');
  const [error,setError] = useState('');
  const query = useQuery({
    queryKey:['event-ops-list',userId], refetchInterval:30000, gcTime:0,
    queryFn:async ({signal}) => {
      const {data,error} = await supabase.rpc('event_ops_list').abortSignal(signal);
      if (error) throw error;
      return data as Listing[];
    },
  });
  const events = query.data ?? [];
  const legacy = events.some(e=>!e.starts_at);
  const template = events.find(e => e.id === source);
  const admin = events.some(e=>e.role==='super_admin');
  const now = Date.now();
  const period = (e:Listing) => !e.starts_at ? 'Open event' : Date.parse(e.closes_at)<=now ? 'Past' : Date.parse(e.starts_at)>now ? 'Upcoming' : 'In progress';
  const matching = events.filter(e => [e.name,e.venue,e.id].join(' ').toLowerCase().includes(term.trim().toLowerCase()));
  const visible = matching.filter(e=>phase==='All'||period(e)===phase).sort((a,b)=>
    phases.indexOf(period(a))-phases.indexOf(period(b)) || (Date.parse(a.starts_at)-Date.parse(b.starts_at))*(period(a)==='Past'?-1:1));

  async function create(values:Record<string,string>) {
    setError('');
    if (values.starts_at>=values.closes_at) { setError('Choose a closing time after the start.'); return false; }
    const slug = values.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,56).replace(/^-|-$/g,'') || 'event';
    const key = slug+'-'+values.starts_at.slice(0,10)+'-'+crypto.randomUUID().slice(0,8);
    try {
      await saveEvent(key,'create_event',values);
      void client.invalidateQueries({queryKey:['event-ops-list',userId]});
      navigate(controlPath+'/'+key+'/plan?new=1');
      return true;
    } catch (failure) {
      setError((failure as Error).message || 'Could not create the event.');
      return false;
    }
  }
  return <main className="ecc ecc-directory">
    <header className="ecc-topbar"><EventBrand subtitle="Event Control Centre" /><button onClick={signOut}><LogOut size={16}/>Sign out</button></header>
    <div className="ecc-directory-body">
      <div className="ecc-page-heading"><h1>{creating?'New event':'All events'}</h1>
        {admin && <button className="ecc-primary" onClick={()=>{setCreating(!creating);setError('');setSource('');}}>
          {creating?'Cancel':<><Plus size={18}/> New event</>}</button>}
      </div>
      {query.isPending ? <p>Loading events…</p> : query.isError ? <p role="alert">Could not load events. <button onClick={()=>void query.refetch()}>Try again</button></p> :
        legacy ? <Panel title="Event directory update pending">
          <p>Apply the event management migration to enable setup and scheduling filters.</p>
          <div className="ecc-actions">{events.map(e=><Link className="ecc-button" key={e.id} to={controlPath+'/'+e.id+'/dashboard'}>{e.name}</Link>)}</div>
        </Panel> : !events.length ? <Panel title="Request event access">
          <p>Share your account ID with your event lead to join an event.</p>
          <Field label="Account ID"><input readOnly value={userId} onFocus={e=>e.currentTarget.select()}/></Field>
          <button onClick={()=>void query.refetch()}>Check access</button>
        </Panel> : creating && admin ? <Panel className="ec-create" title="1 of 2 · Event details">
          <Form label="Next · Plan programme" onSave={create}>
            <Field label="Start from"><select name="source" value={source} onChange={e=>setSource(e.target.value)}>
              <option value="">Blank event</option>{events.map(e=><option key={e.id} value={e.id}>{e.name} · {date(e.starts_at,e.time_zone)}</option>)}
            </select></Field>
            {template && <p>Activity times shift to the new start. Equipment starts unchecked. Team competitions also copy team names, games and question banks. Check timings and instructions before going live. People, assignments and results stay in the original event.</p>}
            <EventFields key={source} template={template}/>
            {error && <p className="ecc-feedback ecc-feedback-error" role="alert">{error}</p>}
          </Form>
        </Panel> : <>
          <div className="ecc-directory-tools">
            <div className="ecc-actions">{phases.map(p=><button key={p} aria-pressed={phase===p} onClick={()=>setPhase(p)}>
              {p} · {matching.filter(e=>p==='All'||period(e)===p).length}</button>)}</div>
            <label className="ecc-search"><Search size={18}/><input type="search" aria-label="Search events" placeholder="Search events or venues" value={term} onChange={e=>setTerm(e.target.value)}/></label>
          </div>
          {!visible.length && <p className="ecc-empty">No matching events.</p>}
          {visible.length>0 && <div className="ec-directory-list">
            <div className="ec-directory-caption"><span>Date</span><span>Event &amp; venue</span><span>Format</span><span>Programme</span><span>Status</span></div>
            {visible.map(e=><Link key={e.id} className="ecc-event-row" to={controlPath+'/'+e.id+'/dashboard'}>
              <time dateTime={e.starts_at} title={date(e.starts_at,e.time_zone)}>
                <span>{new Intl.DateTimeFormat('en-GB',{month:'short',timeZone:e.time_zone}).format(new Date(e.starts_at))}</span>
                <strong>{new Intl.DateTimeFormat('en-GB',{day:'2-digit',timeZone:e.time_zone}).format(new Date(e.starts_at))}</strong>
              </time>
              <div className="ec-directory-title"><h2>{e.name}</h2><p><MapPin size={13}/>{e.venue}</p>
                <p>{date(e.starts_at,e.time_zone)} · {time(e.starts_at,e.time_zone)} · {roleLabels[e.role]}</p></div>
              <div className="ec-format">{e.competition?<Gamepad2 size={17}/>:<CalendarDays size={17}/>}{e.competition?'Team competition':'Programme only'}</div>
              <div className="ec-directory-progress">{e.activities?<><span>{e.completed} of {e.activities} activities completed</span>
                <progress aria-label={e.name+' activities completed'} value={e.completed} max={e.activities}/></>:'No activities yet'}</div>
              <span className="ec-state" data-phase={period(e)}>{period(e)}</span><ArrowRight size={18}/>
            </Link>)}
          </div>}
          <details className="ecc-account-id"><summary>My account ID</summary>
            <Field label="Share with your event lead to request access"><input value={userId} readOnly onFocus={e=>e.target.select()}/></Field>
          </details>
        </>}
    </div>
  </main>;
}
