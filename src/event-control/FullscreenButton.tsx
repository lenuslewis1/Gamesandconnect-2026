import { useEffect, useState, type RefObject } from 'react';
import { Expand, Minimize } from 'lucide-react';

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
};
type FullscreenElement = HTMLElement & { webkitRequestFullscreen?: () => void };
type Mode = 'native' | 'expanded' | null;

function displayMode(element: HTMLElement): Mode {
  const doc = element.ownerDocument as FullscreenDocument;
  if ((doc.fullscreenElement ?? doc.webkitFullscreenElement) === element) return 'native';
  return element.hasAttribute('data-ecc-expanded') ? 'expanded' : null;
}

export function FullscreenButton({ target, name, projection = false }: {
  target: RefObject<HTMLElement>; name?: string; projection?: boolean;
}) {
  const [mode, setMode] = useState<Mode>(null);

  useEffect(() => {
    const element = target.current;
    if (!element) return;
    const doc = element.ownerDocument;
    const sync = () => setMode(displayMode(element));
    const expand = (event: Event) => {
      if (event.target !== element) return;
      element.setAttribute('data-ecc-expanded', '');
      sync();
    };
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && element?.hasAttribute('data-ecc-expanded')) {
        element.removeAttribute('data-ecc-expanded');
        sync();
      }
    }
    doc.addEventListener('fullscreenchange', sync);
    doc.addEventListener('webkitfullscreenchange', sync);
    doc.addEventListener('keydown', escape);
    element.addEventListener('webkitfullscreenerror', expand);
    return () => {
      doc.removeEventListener('fullscreenchange', sync);
      doc.removeEventListener('webkitfullscreenchange', sync);
      doc.removeEventListener('keydown', escape);
      element.removeEventListener('webkitfullscreenerror', expand);
    };
  }, [target]);

  async function toggle() {
    const element = target.current as FullscreenElement | null;
    if (!element) return;
    const doc = element.ownerDocument as FullscreenDocument;
    const current = displayMode(element);
    if (current === 'expanded') {
      element.removeAttribute('data-ecc-expanded');
      setMode(null);
      return;
    }
    if (current === 'native') {
      const exit = doc.exitFullscreen ?? doc.webkitExitFullscreen;
      try { await exit?.call(doc); }
      catch { /* The browser can still exit with its own fullscreen shortcut. */ }
      finally { setMode(displayMode(element)); }
      return;
    }

    const request = element.requestFullscreen ?? element.webkitRequestFullscreen;
    if (request) {
      try {
        await request.call(element);
        setMode(displayMode(element));
        return;
      } catch { /* Expand within the viewport when the browser declines fullscreen. */ }
    }
    element.setAttribute('data-ecc-expanded', '');
    setMode('expanded');
  }

  const label = mode === 'expanded' ? 'Exit expanded view' : mode === 'native' ? 'Exit fullscreen' : 'Fullscreen';
  const controlLabel = name ? `${label} · ${name}` : label;
  return <>
    <button type="button" className="ecc-fullscreen-button" onClick={() => void toggle()} aria-label={controlLabel} title={controlLabel}>
      {mode ? <Minimize size={17} /> : <Expand size={17} />}<span>{label}</span>
    </button>
    {projection && mode === 'expanded' && <p className="ecc-fullscreen-hint" role="status">
      {window.self !== window.top ? <a href={window.location.href} target="_blank" rel="noreferrer">Open the display in a browser tab for fullscreen.</a> :
        'Use your browser’s fullscreen command to hide its controls.'}
    </p>}
  </>;
}
