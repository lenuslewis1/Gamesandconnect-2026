import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { DisplaySnapshot, RegistrationDetails, Snapshot } from './model';

export function useEventData(event: string, user: string | undefined) {
  const queryClient = useQueryClient();
  const queryKey = ['event-control', event, user];
  const query = useQuery({
    queryKey, enabled: Boolean(user), retry: false, refetchInterval: 15000, gcTime: 0,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('event_ops_snapshot', { event_key: event }).abortSignal(signal);
      if (error) throw error;
      return data as Snapshot;
    },
  });
  useEffect(() => {
    if (!user) return;
    const channel = supabase.channel('event-ops:' + event + ':' + user)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'event_ops_updates', filter: 'event_id=eq.' + event },
        () => void queryClient.invalidateQueries({ queryKey: ['event-control', event, user] }))
      .subscribe(status => {
        if (status === 'SUBSCRIBED') void queryClient.invalidateQueries({ queryKey: ['event-control', event, user] });
      });
    return () => { void supabase.removeChannel(channel); };
  }, [event, user, queryClient]);
  return query;
}

export async function saveEvent(event: string, operation: string, payload: Record<string, unknown>) {
  const params = { event_key: event, payload };
  const { error } = operation === 'record_score_points' || operation === 'reset_scores' || operation === 'reset_game' || operation === 'record_limbo_points' || operation === 'publish_seating' || operation === 'restart_team_setup' || operation === 'publish_rules'
    ? await supabase.rpc(`event_ops_${operation}`, params)
    : await supabase.rpc('event_ops_save', { ...params, operation });
  if (error) throw error;
}
export async function getPrivateDetails(event: string, person: string) {
  const { data, error } = await supabase.rpc('event_ops_registration_details', { event_key: event, person_id: person });
  if (error) throw error;
  return data as RegistrationDetails | null;
}
export function useDisplay(event: string) {
  const queryClient = useQueryClient();
  const query = useQuery<DisplaySnapshot | null>({
    queryKey: ['event-screen', event], retry: false,
    refetchInterval: query => query.state.data?.stage || query.state.data?.mode === 'charades' || query.state.data?.mode === 'seating' ? 1000 : 5000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.from('event_ops_display').select('snapshot').eq('event_id', event).abortSignal(signal).maybeSingle();
      if (error) throw error;
      return (data?.snapshot ?? null) as DisplaySnapshot | null;
    },
  });
  useEffect(() => {
    const channel = supabase.channel('event-screen:' + event)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_ops_display' }, () =>
        void queryClient.invalidateQueries({ queryKey: ['event-screen', event] }))
      .subscribe(status => {
        if (status === 'SUBSCRIBED') void queryClient.invalidateQueries({ queryKey: ['event-screen', event] });
      });
    return () => { void supabase.removeChannel(channel); };
  }, [event, queryClient]);
  return query;
}
export function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}
