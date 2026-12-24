import { useRef } from 'react';
import { useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ChantsWheel } from './ChantsWheel';
import { useDisplay, useNow } from './api';
import { fitnessExercises } from './fitnessExercises';
import { eventRules } from './eventRules';
import { RulesContent } from './RulesTab';
import { FullscreenButton } from './FullscreenButton';
import { PublishedSeating } from './SeatingBoard';
import { duration, remaining, rootEvent, rootsTeamSetupId, statusLabels, teamSetupInstructions } from './model';
import { Dot, EventBrand } from './ui';
import './event-control.css';

export default function AudienceDisplay() {
  const display = useRef<HTMLElement>(null);
  const { eventKey = rootEvent } = useParams();
  const { data, isError } = useDisplay(eventKey);
  const now = useNow();
  const activity = data?.activity;
  const teamSetup = eventKey === rootEvent && activity?.id === rootsTeamSetupId;
  const showStage = activity && !['skipped','paused'].includes(activity.status) &&
    (activity.status !== 'completed' || /\bchampion\b/i.test(data?.stage?.heading ?? ''));
  const stage = showStage ? data?.stage : undefined;
  const fitnessExercise = stage && fitnessExercises.find(({name}) =>
    stage.heading === `${name} timer` || stage.heading.startsWith(`${name} · `));
  const stageSeconds = stage?.deadline ? Math.max(0,Math.ceil((Date.parse(stage.deadline)-now)/1000)) : stage?.seconds;
  const prompt = stageSeconds && stageSeconds > 0 ? stage?.prompt : undefined;
  const charades = data?.charades;
  const charadesLeft = charades?.deadline ? Math.max(0,Math.ceil((Date.parse(charades.deadline)-now)/1000)) : 0;
  const showPrompt = charades?.state === 'playing' && charadesLeft > 0;
  const rules = data?.mode === 'rules' ? eventRules.find(rule=>rule.id===data.rules) : undefined;
  return <main className="ecc ecc-audience ecc-projection" ref={display}>
    <Helmet><title>{data?.event ? data.event + ' | Live Display' : 'Games & Connect | Live Display'}</title><meta name="robots" content="noindex, nofollow" /></Helmet>
    <header><EventBrand />{data && <span className="ecc-audience-event">{data.event}</span>}
      <FullscreenButton target={display} name="Audience display" projection />
    </header>
    <div className="ecc-audience-body">
      {rules ? <section className="ecc-audience-rules"><h1>{rules.title}</h1><RulesContent rule={rules} /></section> :
      data?.mode === 'seating' && data.seating ? <PublishedSeating eventId={eventKey} table={data.seating} /> :
      data?.mode === 'activity' && activity && stage ? <div className={fitnessExercise ? 'ecc-audience-exercise' : undefined}>
        <div>
          <p>{activity.title}{stage.team ? ` · ${stage.team}` : ''}</p>
          <h1 className={!prompt && ['Blue','Red','Yellow'].includes(stage.heading) ? 'ecc-colour-call' : undefined}
            data-colour={!prompt ? stage.heading : undefined}>{prompt || stage.heading}</h1>
          {stage.wheel && <ChantsWheel rotation={stage.wheel.rotation} teams={stage.wheel.teams} />}
          {stageSeconds !== undefined && (!stage.prompt || prompt) &&
            <strong className="ecc-screen-clock" role="timer" aria-label="Time remaining">{duration(stageSeconds)}</strong>}
          {stage.detail && <p className="ecc-audience-stage-detail">{stage.detail}</p>}
          {!!stage.lines?.length && <ul className="ecc-audience-stage-lines">
            {stage.lines.map((line,index) => <li key={index}>{line}</li>)}
          </ul>}
        </div>
        {fitnessExercise && <img className="ecc-audience-exercise-photo"
          src={`/assets/games-connect/fitness/${fitnessExercise.id}.webp`} alt={fitnessExercise.alt} />}
      </div> : data?.mode === 'activity' && activity ? <>
        <p>{statusLabels[activity.status]}</p><h1>{activity.title}</h1>
        {['in_progress','paused'].includes(activity.status) && <strong className="ecc-screen-clock" role="timer" aria-label="Time remaining">{duration(remaining(activity,now))}</strong>}
        {teamSetup && !['completed','skipped'].includes(activity.status) && <p className="ecc-audience-stage-detail">{teamSetupInstructions}</p>}
      </> : data?.mode === 'charades' && charades ? <>
        <p>Industry Charades{charades.team ? ` · ${charades.team}` : ''}</p>
        <h1>{showPrompt ? charades.prompt : charades.state === 'ready' ? 'Ready to play' : 'Round finished'}</h1>
        {showPrompt && <strong className="ecc-screen-clock" role="timer" aria-label="Time remaining">{duration(charadesLeft)}</strong>}
        {charades.correct !== undefined && <p>{charades.correct} correct</p>}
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
