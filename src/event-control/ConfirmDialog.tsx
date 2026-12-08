import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

type Confirmation = {
  title: string;
  description?: string;
  action: string;
  destructive?: boolean;
};
type Confirm = (options: Confirmation) => Promise<boolean>;
type Request = Confirmation & { resolve: (confirmed: boolean) => void };
const ConfirmContext = createContext<Confirm | null>(null);

export function useConfirm() {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error('Confirmation must be inside ConfirmProvider.');
  return confirm;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<Request | null>(null);
  const active = useRef<Request | null>(null);

  useLayoutEffect(() => () => {
    active.current?.resolve(false);
    active.current = null;
  },[]);

  function confirm(options: Confirmation) {
    if (active.current) return Promise.resolve(false);
    return new Promise<boolean>(resolve => {
      const next = {...options,resolve};
      active.current = next;
      setRequest(next);
    });
  }

  function finish(confirmed: boolean) {
    const current = active.current;
    if (!current) return;
    active.current = null;
    setRequest(null);
    current.resolve(confirmed);
  }

  return <ConfirmContext.Provider value={confirm}>
    {children}
    {request && <ConfirmDialog request={request} finish={finish} />}
  </ConfirmContext.Provider>;
}

function ConfirmDialog({ request, finish }: { request: Confirmation; finish: (confirmed: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const title = useId();
  const description = useId();

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    cancel.current?.focus();
    return () => element.close();
  },[]);

  return <dialog ref={dialog} className="ecc-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby={title}
    aria-describedby={request.description ? description : undefined}
    onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation(); }}
    onCancel={event => { event.preventDefault(); finish(false); }}>
    <h2 id={title}>{request.title}</h2>
    {request.description && <p id={description}>{request.description}</p>}
    <div className="ecc-actions">
      <button type="button" ref={cancel} onClick={() => finish(false)}>Cancel</button>
      <button type="button" className={request.destructive ? 'ecc-danger' : 'ecc-primary'} onClick={() => finish(true)}>
        {request.action}
      </button>
    </div>
  </dialog>;
}
