import { createContext, useContext, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { FullscreenButton } from './FullscreenButton';
import type { Team } from './model';

export function EventBrand({ compact = false, subtitle }: { compact?: boolean; subtitle?: string }) {
  return <div className="ecc-brand">
    <img className="ecc-brand-logo" src="/assets/games-connect/event-control-logo.png"
      width={1954} height={1940} alt={compact ? 'Games & Connect' : ''} />
    {!compact && <div><strong>Games &amp; Connect</strong>{subtitle && <span>{subtitle}</span>}</div>}
  </div>;
}

export const PanelNotice = createContext<ReactNode>(null);

export function Panel({ title, children, actions, fullscreen = false, className = '' }: {
  title: string; children: ReactNode; actions?: ReactNode; fullscreen?: boolean; className?: string;
}) {
  const heading = useId();
  const target = useRef<HTMLElement>(null);
  const notice = useContext(PanelNotice);
  return <section ref={target} aria-labelledby={fullscreen ? heading : undefined}
    className={['ecc-panel', fullscreen && 'ecc-activity-fullscreen', className].filter(Boolean).join(' ')}>
    <header className="ecc-panel-heading"><h2 id={heading}>{title}</h2>{actions}
      {fullscreen && <FullscreenButton target={target} name={title} />}
    </header>
    {fullscreen && notice && <div className="ecc-panel-notice">{notice}</div>}
    {children}
  </section>;
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="ecc-empty">{children}</p>;
}
export function Dot({ colour }: { colour: string }) {
  return <span aria-hidden="true" className="ecc-dot" style={{ backgroundColor: colour }} />;
}
export function TeamName({ team }: { team?: Team }) {
  return team ? <span className="ecc-team-name"><Dot colour={team.colour} />{team.name}</span> : <span className="ecc-muted">Unassigned</span>;
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="ecc-field"><span>{label}</span>{children}</label>;
}
export function Form({ children, onSave, label = 'Save', reset = false, disabled = false }: {
  children: ReactNode; onSave: (data: Record<string, string>) => Promise<boolean>; label?: string; reset?: boolean; disabled?: boolean;
}) {
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || disabled) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(Array.from(new FormData(form), ([key, value]) => [key, String(value)]));
    setPending(true);
    try { if (await onSave(data) && reset) form.reset(); }
    finally { setPending(false); }
  }
  return <form className="ecc-form" onSubmit={submit}>
    <fieldset disabled={pending}>{children}<div><button className="ecc-primary" disabled={disabled}>{pending ? 'Saving…' : label}</button></div></fieldset>
  </form>;
}
export function TextField({ label, name, value, required, maxLength = 150 }: {
  label: string; name: string; value?: string; required?: boolean; maxLength?: number;
}) {
  return <Field label={label}><input name={name} defaultValue={value} required={required} maxLength={maxLength} /></Field>;
}
export function NoteField({ label, name, value, maxLength = 4000, required }: {
  label: string; name: string; value?: string; maxLength?: number; required?: boolean;
}) {
  return <Field label={label}><textarea name={name} defaultValue={value} rows={3} maxLength={maxLength} required={required} /></Field>;
}
export function Bars({ values, total }: { values: [string, number][]; total?: number }) {
  const scale = total ?? Math.max(1, ...values.map(([, value]) => value));
  return values.length ? <ul className="ecc-bars">{values.map(([label, value]) => <li key={label}>
    <div><span>{label}</span><strong>{value}</strong></div>
    <progress value={value} max={scale} aria-label={label} />
  </li>)}</ul> : <Empty>No data yet.</Empty>;
}
