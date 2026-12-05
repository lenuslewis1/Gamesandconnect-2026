import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { UsersRound } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { isAllowedAdminEmail } from '@/lib/adminAccess';
import { supabase } from '@/lib/supabase';
import { controlPath, rootEvent } from './model';

const dashboardOrigin = 'http://localhost:4190';
const rosterOrigin = 'http://localhost:4193';
export const liveRootsPreview = rosterOrigin + controlPath + '/' + rootEvent + '/participants';
const messageType = 'games-connect:roots-registration-count';
type CountStatus = { state: 'pending' | 'sign-in' | 'unavailable' } | { state: 'ready'; count: number };

export function RegistrationCountSource() {
  const { user, loading } = useAuth();
  const allowed = isAllowedAdminEmail(user?.email);
  const query = useQuery({
    queryKey: ['live-roots-registration-count', user?.id], enabled: !loading && allowed,
    retry: false, refetchInterval: 15_000, refetchIntervalInBackground: true, gcTime: 0,
    queryFn: async ({ signal }) => {
      const { count, error } = await supabase.from('key_roots_registrations')
        .select('id', { count: 'exact', head: true }).abortSignal(signal);
      if (error) throw error;
      if (count === null) throw new Error('Registration count was unavailable.');
      return count;
    },
  });
  useEffect(() => {
    if (loading || window.parent === window) return;
    const status: CountStatus = !allowed ? { state: 'sign-in' }
      : query.isError ? { state: 'unavailable' }
      : query.data === undefined ? { state: 'pending' } : { state: 'ready', count: query.data };
    window.parent.postMessage({ type: messageType, ...status }, dashboardOrigin);
  }, [allowed, loading, query.data, query.isError]);
  return null;
}

export function LiveRegistrationCount() {
  const iframe = useRef<HTMLIFrameElement>(null);
  const [status, setStatus] = useState<CountStatus>({ state: 'pending' });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.origin !== rosterOrigin || event.source !== iframe.current?.contentWindow || event.data?.type !== messageType) return;
      const { state, count } = event.data;
      if (state === 'ready' && Number.isSafeInteger(count) && count >= 0) setStatus({ state, count });
      else if (state === 'sign-in' || state === 'unavailable') setStatus({ state });
    }
    const timeout = window.setTimeout(() => {
      setStatus(previous => previous.state === 'pending' ? { state: 'unavailable' } : previous);
    }, 12_000);
    window.addEventListener('message', receive);
    setReady(true);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener('message', receive);
    };
  }, []);
  return <div className="ecc-stat">
    {ready && <iframe ref={iframe} title="Live Roots registration count connection" src={liveRootsPreview + '?view=count'} hidden />}
    <div><span>Registered</span><UsersRound size={18} /></div>
    <strong>{status.state === 'ready' ? status.count : '—'}</strong>
    <small>{status.state === 'ready' ? 'Live Roots registrations'
      : status.state === 'pending' ? 'Connecting to live registrations…'
      : <a className="ecc-auth-link" href={liveRootsPreview} target="_blank" rel="noreferrer">
        {status.state === 'sign-in' ? 'Sign in to see live count ↗' : 'Open live roster ↗'}
      </a>}</small>
  </div>;
}
