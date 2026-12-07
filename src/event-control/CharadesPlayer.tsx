import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Expand, Minimize, Pause, Play, SkipForward } from 'lucide-react';
import type { Item } from './model';
import { Field, Panel } from './ui';

const decks = [
  { key: 'all', label: 'All prompts', prefix: '' },
  { key: 'general', label: 'General words', prefix: 'General words · ' },
  { key: 'hospitality', label: 'Hospitality', prefix: 'Hospitality · ' },
  { key: 'architecture', label: 'Architecture', prefix: 'Architecture · ' },
];
const roundSeconds = 120;
type Round = {
  cards: Item[];
  index: number;
  correct: number;
  deadline: number;
  result?: 'time' | 'deck' | 'stopped';
};

export function CharadesPlayer({ items }: { items: Item[] }) {
  const stage = useRef<HTMLElement>(null);
  const [deckKey, setDeck] = useState('all');
  const [round, setRound] = useState<Round | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(roundSeconds);
  const [seconds, setSeconds] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  const [screenError, setScreenError] = useState('');
  const deck = decks.find(entry => entry.key === deckKey) ?? decks[0];
  const cards = items.filter(item => item.details.startsWith(deck.prefix));
  const running = Boolean(round && !round.result);
  const current = running && round ? round.cards[round.index] : undefined;
  const deadline = running ? round?.deadline : undefined;
  const clock = Math.floor(secondsLeft / 60) + ':' + String(secondsLeft % 60).padStart(2, '0');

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

  useEffect(() => {
    const change = () => setFullScreen(document.fullscreenElement === stage.current);
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);

  function start() {
    if (!cards.length) return;
    for (let position = cards.length - 1; position > 0; position--) {
      const swap = Math.floor(Math.random() * (position + 1));
      [cards[position], cards[swap]] = [cards[swap], cards[position]];
    }
    setSecondsLeft(roundSeconds);
    setRound({ cards, index: 0, correct: 0, deadline: performance.now() + roundSeconds * 1000 });
    setPlaying(seconds > 0);
  }

  function reset() {
    setRound(null);
    setSecondsLeft(roundSeconds);
    setPlaying(false);
  }

  function end() {
    const now = performance.now();
    setRound(active => active && !active.result ? {
      ...active, result: now >= active.deadline ? 'time' : 'stopped',
    } : active);
  }

  async function toggleFullScreen() {
    setScreenError('');
    try {
      if (document.fullscreenElement === stage.current) await document.exitFullscreen();
      else await stage.current?.requestFullscreen();
    } catch {
      setScreenError('Fullscreen is unavailable here. The prompt still works in this window.');
    }
  }

  return <Panel title="Play Charades">
    <div className="ecc-field-grid ecc-charades-select">
      <Field label="Prompt deck"><select value={deckKey} disabled={running} onChange={event => { reset(); setDeck(event.target.value); }}>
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
    <section ref={stage} className="ecc-charades-stage" aria-label="Charades actor screen">
      <header><span>Charades · {deck.label}</span>
        <div className="ecc-charades-score">
          <span role="timer" aria-label="Time remaining">{round?.result === 'time' ? '0:00' : clock}</span>
          <span>{round?.correct ?? 0} correct</span>
        </div>
        <button type="button" onClick={() => void toggleFullScreen()}>
          {fullScreen ? <Minimize size={17} /> : <Expand size={17} />}{fullScreen ? 'Exit fullscreen' : 'Fullscreen'}
        </button>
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
        </> : <button className="ecc-primary" onClick={start} disabled={!cards.length}><Play size={17} />
          {round?.result ? 'Start new round' : 'Start 2-minute round'}</button>}
      </div>
      {screenError && <p role="alert">{screenError}</p>}
    </section>
  </Panel>;
}
