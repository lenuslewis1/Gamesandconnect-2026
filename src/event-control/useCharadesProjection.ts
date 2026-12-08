import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';

export type CharadesFrame = { state: 'ready' } | { state: 'finished'; team: number; correct: number }
  | { state: 'playing'; team: number; correct: number; card_id: string; deadline: string };
type Session = { key: string; revision: number };

async function send(eventId: string, command: 'show' | 'update' | 'hide', session: Session, sequence: number, frame?: CharadesFrame) {
  const { data, error } = await supabase.rpc('event_ops_project_charades', {
    event_key:eventId,command,session_key:session.key,sequence,payload:frame ?? {},
  });
  if (error) throw error;
  return data === true;
}

export function useCharadesProjection(eventId: string, frame: CharadesFrame) {
  const owner = useRef<Session | null>(null);
  const changing = useRef(false);
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, retrySync] = useState(0);

  useEffect(() => {
    const session = owner.current;
    if (!active || !session || changing.current) return;
    const revision = ++session.revision;
    void send(eventId,'update',session,revision,frame).then(accepted => {
      if (owner.current !== session || session.revision !== revision) return;
      if (!accepted) {
        owner.current = null;
        setActive(false);
        setError('The live display switched to another view.');
      } else setError('');
    }).catch(() => {
      if (owner.current === session && session.revision === revision) setError('The live display could not sync.');
    });
  },[active,eventId,frame,retry]);

  useEffect(() => () => {
    const session = owner.current;
    owner.current = null;
    if (session) void send(eventId,'hide',session,++session.revision).catch(() => {});
  },[eventId]);

  async function toggle() {
    if (changing.current) return;
    changing.current = true;
    setBusy(true);
    setError('');
    const session = owner.current;
    try {
      if (session) {
        await send(eventId,'hide',session,++session.revision);
        owner.current = null;
        setActive(false);
      } else {
        const next = {key:crypto.randomUUID(),revision:0};
        owner.current = next;
        await send(eventId,'show',next,0,frame);
        if (owner.current === next) setActive(true);
        else await send(eventId,'hide',next,++next.revision);
      }
    } catch {
      if (!session) owner.current = null;
      setError(session ? 'Could not stop projection. Try again.' : 'Could not start projection. Try again.');
    } finally {
      changing.current = false;
      setBusy(false);
    }
  }

  return {active,busy,error,toggle,retry:() => retrySync(value => value+1)};
}
