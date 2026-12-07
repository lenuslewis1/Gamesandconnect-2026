import { useRef } from 'react';
import { useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { useDisplay, useNow } from './api';
import { duration, remaining, rootEvent, statusLabels } from './model';
import { Dot, EventBrand } from './ui';
import { FullscreenButton } from './FullscreenButton';
import './event-control.css';

export default function AudienceDisplay() {
  const viewport = useRef<HTMLElement>(null);
  const { eventKey = rootEvent } = useParams();
  const { data, isError } = useDisplay(eventKey);
  const now = useNow();
  const activity = data?.activity;
  return <main className="ecc ecc-audience" ref={viewport}>
    <Helmet><title>{data?.event ? data.event + ' | Live Display' : 'Games & Connect | Live Display'}</title><meta name="robots" content="noindex, nofollow" /></Helmet>
    <header><EventBrand />{data && <span className="ecc-audience-event">{data.event}</span>}<FullscreenButton target={viewport} /></header>
    <div className="ecc-audience-body">
      {data?.mode === 'activity' && activity ? <>
        <p>{statusLabels[activity.status]}</p><h1>{activity.title}</h1>
        {['in_progress','paused'].includes(activity.status) && <strong className="ecc-screen-clock">{duration(remaining(activity,now))}</strong>}
      </> : data?.mode === 'announcement' ? <h1>{data.announcement}</h1>
        : data?.mode === 'leaderboard' ? <>
          <p>{data.final ? 'Final results' : 'Championship'}</p><h1>Leaderboard</h1>
          <ol>{data.leaderboard?.map(team => <li key={team.name + team.colour}>
            <span>{1 + (data.leaderboard?.findIndex(item => item.points === team.points) ?? 0)}</span>
            <Dot colour={team.colour}/><span>{team.name}</span><strong>{team.points}</strong>
          </li>)}</ol>
        </> : <h1>{isError ? 'Reconnecting to the event' : 'Standing by'}</h1>}
    </div>
    {data && <footer>{data.venue}</footer>}
  </main>;
}
