import { useEffect, useState, type RefObject } from 'react';
import { Expand, Minimize } from 'lucide-react';

export function FullscreenButton({ target, name }: { target: RefObject<HTMLElement>; name?: string }) {
  const [active, setActive] = useState(false);

  useEffect(() => {
    function sync() {
      const element = target.current;
      setActive(Boolean(element && (document.fullscreenElement === element || element.hasAttribute('data-ecc-expanded'))));
    }
    function escape(event: KeyboardEvent) {
      const element = target.current;
      if (event.key === 'Escape' && element?.hasAttribute('data-ecc-expanded')) {
        element.removeAttribute('data-ecc-expanded');
        sync();
      }
    }
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('keydown', escape);
    };
  }, [target]);

  async function toggle() {
    const element = target.current;
    if (!element) return;
    if (element.hasAttribute('data-ecc-expanded')) {
      element.removeAttribute('data-ecc-expanded');
      setActive(false);
    } else if (document.fullscreenElement === element) {
      await document.exitFullscreen().catch(() => {});
    } else {
      try {
        await element.requestFullscreen();
      } catch {
        element.setAttribute('data-ecc-expanded', '');
        setActive(true);
      }
    }
  }

  const label = active ? 'Exit fullscreen' : 'Fullscreen';
  const controlLabel = name ? `${label} · ${name}` : label;
  return <button type="button" className="ecc-fullscreen-button" onClick={() => void toggle()} aria-label={controlLabel} title={controlLabel}>
    {active ? <Minimize size={17} /> : <Expand size={17} />}<span>{label}</span>
  </button>;
}
