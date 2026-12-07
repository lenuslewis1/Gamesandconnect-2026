import { useEffect, useRef, useState } from 'react';
import { Expand, Minimize, Pause, Play, SkipForward } from 'lucide-react';
import type { Item } from './model';
import { Field, Panel } from './ui';

const generalPrefix = 'General words · ';
const decks = [
  { key: 'general', label: 'General words', prefix: generalPrefix },
  { key: 'hospitality', label: 'Hospitality', prefix: 'Hospitality · ' },
  { key: 'architecture', label: 'Architecture', prefix: 'Architecture · ' },
  { key: 'all', label: 'All prompts', prefix: '' },
];

export function CharadesPlayer({ items }: { items: Item[] }) {
  const stage = useRef<HTMLElement>(null);
  const [deckKey, setDeck] = useState(items.some(item => item.details.startsWith(generalPrefix)) ? 'general' : 'all');
  const [round, setRound] = useState<Item[] | null>(null);
  const [index, setIndex] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  const [screenError, setScreenError] = useState('');
  const deck = decks.find(entry => entry.key === deckKey) ?? decks[3];
  const cards = items.filter(item => item.details.startsWith(deck.prefix)).sort((a,b) => {
    const aGeneral = a.details.startsWith(generalPrefix);
    const bGeneral = b.details.startsWith(generalPrefix);
    return aGeneral && bGeneral ? a.details.localeCompare(b.details, undefined, { numeric: true })
      : Number(bGeneral) - Number(aGeneral) || a.title.localeCompare(b.title);
  });
  const current = round?.[index];
  const finished = round !== null && index >= round.length;
  const running = Boolean(current);

  useEffect(() => {
    if (!playing || !seconds || !running) return;
    const timeout = window.setTimeout(() => setIndex(index + 1), seconds * 1000);
    return () => window.clearTimeout(timeout);
  }, [playing, seconds, running, index]);

  useEffect(() => {
    const change = () => setFullScreen(document.fullscreenElement === stage.current);
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);

  function start() {
    if (!cards.length) return;
    setIndex(0);
    setRound(cards);
    setPlaying(seconds > 0);
  }

  function end() {
    setPlaying(false);
    setRound(null);
    setIndex(0);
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
      <Field label="Prompt deck"><select value={deckKey} disabled={running} onChange={event => { end(); setDeck(event.target.value); }}>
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
        <button type="button" onClick={() => void toggleFullScreen()}>
          {fullScreen ? <Minimize size={17} /> : <Expand size={17} />}{fullScreen ? 'Exit fullscreen' : 'Fullscreen'}
        </button>
      </header>
      <div className="ecc-charades-word" aria-live="polite" aria-atomic="true">
        {current && <small>Prompt {index + 1} of {round?.length}</small>}
        <h3>{current?.title ?? (finished ? 'Deck complete' : cards.length ? 'Ready to play' : 'No prompts in this deck')}</h3>
      </div>
      <div className="ecc-actions">
        {running ? <>
          <button className="ecc-primary" onClick={() => setIndex(index + 1)}><SkipForward size={17} /> Next prompt</button>
          {seconds > 0 && <button onClick={() => setPlaying(!playing)}>{playing ? <Pause size={17} /> : <Play size={17} />}
            {playing ? 'Pause auto advance' : 'Resume auto advance'}</button>}
          <button onClick={end}>End round</button>
        </> : <button className="ecc-primary" onClick={start} disabled={!cards.length}><Play size={17} />
          {finished ? 'Play again' : 'Reveal first prompt'}</button>}
      </div>
      {screenError && <p role="alert">{screenError}</p>}
    </section>
  </Panel>;
}
