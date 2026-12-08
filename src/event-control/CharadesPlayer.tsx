import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Check, Monitor, Pause, Play, SkipForward } from 'lucide-react';
import { FullscreenButton } from './FullscreenButton';
import { canSubmitGameScore } from './Games';
import { displayPath, isLead, rootEvent } from './model';
import type { Item, Save, Snapshot, Team } from './model';
import { Field, Panel } from './ui';
import { useCharadesProjection, type CharadesFrame } from './useCharadesProjection';

const decks = [
  { key: 'all', label: 'All prompts', prefix: '' },
  { key: 'general', label: 'General words', prefix: 'General words · ' },
  { key: 'hospitality', label: 'Hospitality', prefix: 'Hospitality · ' },
  { key: 'architecture', label: 'Architecture', prefix: 'Architecture · ' },
];
type Round = {
  team: Team;
  scoreGame?: string;
  cards: Item[];
  index: number;
  correct: number;
  deadline: number;
  screenDeadline: string;
  result?: 'time' | 'deck' | 'stopped';
};

export function CharadesPlayer({ data, save, userId }: { data: Snapshot; save: Save; userId: string }) {
  const roundSeconds = data.event.id === rootEvent ? 60 : 120;
  const stage = useRef<HTMLElement>(null);
  const picker = useRef<HTMLDialogElement>(null);
  const attemptedRound = useRef<Round | null>(null);
  const [deckKey, setDeck] = useState('all');
  const [teamNumber, setTeamNumber] = useState('');
  const [round, setRound] = useState<Round | null>(null);
  const [saveStatus, setSaveStatus] = useState<'saving' | 'saved' | 'failed' | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(roundSeconds);
  const [seconds, setSeconds] = useState(0);
  const [playing, setPlaying] = useState(false);
  const items = data.items.filter(item => item.kind === 'charades');
  const game = data.games.find(item => item.id === 'charades');
  const canScore = game && canSubmitGameScore(data, game, userId);
  const team = data.teams.find(item => String(item.number) === teamNumber);
  const scores = new Map(data.scores.filter(item => item.game === game?.id).map(item => [item.team, item]));
  const existingScore = team && scores.get(team.number);
  const deck = decks.find(entry => entry.key === deckKey) ?? decks[0];
  const cards = items.filter(item => item.details.startsWith(deck.prefix));
  const running = Boolean(round && !round.result);
  const current = running && round ? round.cards[round.index] : undefined;
  const deadline = running ? round?.deadline : undefined;
  const clock = Math.floor(secondsLeft / 60) + ':' + String(secondsLeft % 60).padStart(2, '0');
  const canProject = isLead(data.role) || data.role === 'technical';
  const frame = useMemo<CharadesFrame>(() => {
    if (!round) return {state:'ready'};
    const score = {team:round.team.number,correct:round.correct};
    return current ? {...score,state:'playing',card_id:current.id,deadline:round.screenDeadline} : {...score,state:'finished'};
  },[current,round]);
  const projection = useCharadesProjection(data.event.id,frame);

  const advance = useCallback((expected: Round, correct: boolean) => {
    const now = performance.now();
    if (now >= expected.deadline) setSecondsLeft(0);
    setRound(active => {
      if (active !== expected || active.result) return active;
      if (now >= active.deadline) return { ...active, result: 'time' };
      const index = active.index + 1;
      return { ...active, index, correct: active.correct + Number(correct),
        result: index === active.cards.length ? 'deck' : undefined };
    });
  }, []);

  useEffect(() => {
    if (deadline === undefined) return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0) {
        setRound(active => active?.deadline === deadline && !active.result ? { ...active, result: 'time' } : active);
      }
    };
    const interval = window.setInterval(tick, 100);
    return () => window.clearInterval(interval);
  }, [deadline]);

  useEffect(() => {
    if (!round || round.result || !playing || !seconds) return;
    const timeout = window.setTimeout(() => advance(round, false), seconds * 1000);
    return () => window.clearTimeout(timeout);
  }, [advance, playing, seconds, round]);

  const saveRound = useCallback(async (completed: Round) => {
    if (!completed.scoreGame) return;
    setSaveStatus('saving');
    const saved = await save('submit_score', {
      game: completed.scoreGame,
      team: completed.team.number,
      raw: `${completed.correct} correct`,
    });
    setSaveStatus(saved ? 'saved' : 'failed');
  }, [save]);

  useEffect(() => {
    if (!round?.result || !round.scoreGame || attemptedRound.current === round) return;
    attemptedRound.current = round;
    void saveRound(round);
  }, [round, saveRound]);

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!team || !cards.length || (canScore && existingScore?.status === 'approved')) return;
    picker.current?.close();
    for (let position = cards.length - 1; position > 0; position--) {
      const swap = Math.floor(Math.random() * (position + 1));
      [cards[position], cards[swap]] = [cards[swap], cards[position]];
    }
    setSaveStatus(null);
    setSecondsLeft(roundSeconds);
    setRound({ team, scoreGame: canScore ? game.id : undefined, cards, index: 0, correct: 0,
      deadline: performance.now() + roundSeconds * 1000, screenDeadline:new Date(Date.now()+roundSeconds*1000).toISOString() });
    setPlaying(seconds > 0);
  }

  function reset() {
    setRound(null);
    setSaveStatus(null);
    setSecondsLeft(roundSeconds);
    setPlaying(false);
  }

  function end() {
    const now = performance.now();
    setRound(active => active && !active.result ? {
      ...active, result: now >= active.deadline ? 'time' : 'stopped',
    } : active);
  }

  return <Panel title="Play Charades">
    <div className="ecc-field-grid ecc-charades-select">
      <Field label="Prompt deck"><select value={deckKey} disabled={running || saveStatus === 'saving' || saveStatus === 'failed'} onChange={event => { reset(); setDeck(event.target.value); }}>
        {decks.map(option => <option key={option.key} value={option.key} disabled={!items.some(item => item.details.startsWith(option.prefix))}>
          {option.label}
        </option>)}
      </select></Field>
      <Field label="Advance prompts"><select value={seconds} onChange={event => {
        const delay = Number(event.target.value);
        setSeconds(delay);
        setPlaying(running && delay > 0);
      }}>
        <option value={0}>Manually</option>
        <option value={5}>Every 5 seconds</option>
        <option value={10}>Every 10 seconds</option>
        <option value={15}>Every 15 seconds</option>
        <option value={30}>Every 30 seconds</option>
      </select></Field>
    </div>
    <section ref={stage} className="ecc-charades-stage ecc-activity-fullscreen" aria-label="Charades actor screen">
      <header><span>Charades · {deck.label}{round && ` · ${round.team.name}`}</span>
        <div className="ecc-charades-score">
          <span role="timer" aria-label="Time remaining">{round?.result === 'time' ? '0:00' : clock}</span>
          <span>{round?.correct ?? 0} correct</span>
        </div>
        <div className="ecc-actions">
          {canProject && <button type="button" disabled={projection.busy} onClick={() => void projection.toggle()}>
            <Monitor size={17} aria-hidden="true" /> {projection.active ? 'Stop projecting' : 'Project Charades'}
          </button>}
          <a className="ecc-button ecc-primary" href={`${displayPath}/${data.event.id}`} target="_blank" rel="noreferrer">Open live display ↗</a>
          <FullscreenButton target={stage} name="Charades actor screen" />
        </div>
      </header>
      <div className="ecc-charades-word" aria-live="polite" aria-atomic="true">
        {current && round && <small>Prompt {round.index + 1} of {round.cards.length}</small>}
        {round?.result && <small>{round.result === 'time' ? 'Time’s up' : round.result === 'deck' ? 'Deck complete' : 'Round ended'}</small>}
        <h3>{round?.result ? round.correct + ' correct' : current?.title ?? (cards.length ? 'Ready to play' : 'No prompts in this deck')}</h3>
      </div>
      <div className="ecc-actions">
        {running && round ? <>
          <button className="ecc-primary" onClick={() => advance(round, true)}><Check size={17} /> Correct</button>
          <button onClick={() => advance(round, false)}><SkipForward size={17} /> Pass</button>
          {seconds > 0 && <button onClick={() => setPlaying(!playing)}>{playing ? <Pause size={17} /> : <Play size={17} />}
            {playing ? 'Pause auto advance' : 'Resume auto advance'}</button>}
          <button onClick={end}>End round</button>
        </> : <button className="ecc-primary" onClick={() => { setTeamNumber(''); picker.current?.showModal(); }}
          disabled={!cards.length || !data.teams.length || saveStatus === 'saving' || saveStatus === 'failed'}><Play size={17} />
          {round?.result ? 'Start new round' : `Start ${roundSeconds / 60}-minute round`}</button>}
      </div>
      {projection.active && !projection.error && <p className="ecc-charades-result" role="status">On display · Aim the prompt screen at the actor.</p>}
      {projection.error && <div className="ecc-charades-result" role="alert"><p>{projection.error}</p>
        {projection.active && !projection.busy && <button type="button" onClick={projection.retry}>Retry display sync</button>}
      </div>}
      {round?.result && <div className="ecc-charades-result" role="status">
        {saveStatus === 'saving' && <p>Saving {round.team.name}’s score…</p>}
        {saveStatus === 'saved' && <p>{round.team.name}’s result is in the score sheet.</p>}
        {saveStatus === 'failed' && <><p>Couldn’t save {round.team.name}’s score.</p><div className="ecc-actions">
          <button onClick={() => void saveRound(round)}>Retry saving score</button>
          <button onClick={reset}>Discard unsaved score</button>
        </div></>}
        {!round.scoreGame && <p>Practice round</p>}
      </div>}
      <dialog ref={picker} className="ecc-charades-picker" aria-labelledby="ecc-charades-picker-title">
        <form onSubmit={start}>
          <h3 id="ecc-charades-picker-title">Select the playing team</h3>
          <p>{canScore ? 'The round score will be saved for this team.' : 'This is a practice round. Only scoring staff can save official results.'}</p>
          <Field label="Team"><select value={teamNumber} onChange={event => setTeamNumber(event.target.value)} required autoFocus>
            <option value="" disabled>Choose a team</option>
            {data.teams.map(entry => <option key={entry.number} value={entry.number} disabled={Boolean(canScore && scores.get(entry.number)?.status === 'approved')}>
              {entry.name}{canScore && scores.get(entry.number)?.status === 'approved' ? ' · Score approved' : ''}
            </option>)}
          </select></Field>
          {canScore && existingScore && <p>This round will replace {team?.name}’s previous unapproved result.</p>}
          <div className="ecc-actions">
            <button type="button" onClick={() => picker.current?.close()}>Cancel</button>
            <button type="submit" className="ecc-primary" disabled={!team}>Start round</button>
          </div>
        </form>
      </dialog>
    </section>
  </Panel>;
}
