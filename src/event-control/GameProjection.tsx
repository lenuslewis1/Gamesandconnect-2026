import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Monitor } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { GameDisplayFrame } from './model';

const sources = ['charades','clock','play','round','chants','draw','fixtures','ready'] as const;
type Source = typeof sources[number];
type Stages = Partial<Record<Source, string>>;
type SetStage = (source: Source, stage?: string) => void;
type Session = { key: string; revision: number };
const StageContext = createContext<SetStage | null>(null);

export function useGameStage(source: Source, stage?: GameDisplayFrame) {
  const set = useContext(StageContext);
  const json = stage && JSON.stringify(stage);
  useLayoutEffect(() => {
    if (!set || !json) return;
    set(source,json);
    return () => set(source);
  },[set,source,json]);
}

async function send(eventId: string, activityId: string, session: Session, sequence: number, frame: GameDisplayFrame | null) {
  const { data, error } = await supabase.rpc('event_ops_project_game',{
    event_key:eventId,activity_key:activityId,session_key:session.key,sequence,frame,
  });
  if (error) throw error;
  return data === true;
}

export function GameProjection({ eventId, activityId, canPublish, rules, children }: {
  eventId: string; activityId?: string; canPublish: boolean; rules: string; children: (publish: ReactNode) => ReactNode;
}) {
  const [stages, setStages] = useState<Stages>({});
  const setStage = useCallback((source: Source, stage?: string) => setStages(current => ({...current,[source]:stage})),[]);
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const owner = useRef<Session | null>(null);
  const lastFrame = useRef('');
  const client = useQueryClient();
  const current = sources.find(source => stages[source]);
  const frame: GameDisplayFrame = current ? JSON.parse(stages[current]!) : {heading:'Rules and scoring',detail:rules};
  if ((current === 'clock' || current === 'play') && stages.round) {
    frame.team = (JSON.parse(stages.round) as GameDisplayFrame).team;
  }
  const frameJson = JSON.stringify(frame);

  useEffect(() => {
    const session = owner.current;
    if (!canPublish || !active || busy || !session || !activityId || lastFrame.current === frameJson) return;
    const revision = ++session.revision;
    void send(eventId,activityId,session,revision,JSON.parse(frameJson)).then(accepted => {
      if (owner.current !== session || session.revision !== revision) return;
      if (!accepted) {
        owner.current = null;
        setActive(false);
        setError('The live display switched to another view.');
        return;
      }
      setError('');
    }).catch(() => {
      if (owner.current === session && session.revision === revision) setError('The live display could not sync.');
    });
    // Record the last request immediately so a return to a previous stage still gets a new revision.
    lastFrame.current = frameJson;
  },[active,activityId,busy,canPublish,eventId,frameJson,retry]);

  async function publish() {
    if (!activityId || !canPublish || busy) return;
    setBusy(true);
    setError('');
    const session = {key:crypto.randomUUID(),revision:0};
    try {
      await send(eventId,activityId,session,0,frame);
      owner.current = session;
      lastFrame.current = frameJson;
      setActive(true);
      void client.invalidateQueries({queryKey:['event-control',eventId]});
    } catch {
      setError('Could not publish the game. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    const session = owner.current;
    if (!activityId || busy || !session) return;
    setBusy(true);
    try {
      await send(eventId,activityId,session,++session.revision,null);
      owner.current = null;
      setActive(false);
      setError('');
      void client.invalidateQueries({queryKey:['event-control',eventId]});
    } catch {
      setError('Could not stop projection. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <StageContext.Provider value={setStage}>
    {children(canPublish && <div className="ecc-actions">
      <button type="button" className="ecc-primary" disabled={!activityId || busy} onClick={() => void publish()}>
        <Monitor size={17} aria-hidden="true" /> Publish to display
      </button>
      {active && !error && <span className="ecc-pill ecc-pill-green" role="status">Following game stages</span>}
      {active && <button type="button" disabled={busy} onClick={() => void stop()}>Stop projecting</button>}
      {!activityId && <small className="ecc-muted">Schedule this game in the programme to publish it.</small>}
      {error && <small role="alert">{error}</small>}
      {error && active && <button type="button" onClick={() => { lastFrame.current = ''; setRetry(value => value+1); }}>
        Retry display sync
      </button>}
    </div>)}
  </StageContext.Provider>;
}
