'use client';
import { Dialog as D } from 'radix-ui';
import { X, Loader2 } from 'lucide-react';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { tone } from '@/lib/format';

const TONE: Record<string, string> = { good: 'bg-good-wash text-good', bad: 'bg-bad-wash text-bad', warn: 'bg-warn-wash text-warn', info: 'bg-info-wash text-info', plain: 'bg-sunk text-soft' };
export const Pill = ({ children }: { children: string }) => <span className={`inline-block max-w-full truncate rounded-full px-2.5 py-0.5 align-middle text-[12.5px] font-medium ${TONE[tone(children)]}`}>{children}</span>;
export const Spinner = () => <Loader2 size={17} className="animate-spin" aria-label="Loading" />;

export function Modal({ open, onClose, title, children, footer, wide, description }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean; description?: string }) {
  return (
    <D.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <D.Portal>
        <D.Overlay className="overlay fixed inset-0 z-50 bg-[#0a0d20]/45" />
        <D.Content {...(description ? {} : { 'aria-describedby': undefined })} className={`sheet fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-3xl border bg-panel shadow-float outline-none sm:inset-auto sm:top-1/2 sm:left-1/2 sm:max-h-[88dvh] sm:w-[calc(100vw-3rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}>
          <header className="flex items-start gap-3 px-5 pt-5 pb-3 sm:px-6">
            <div className="min-w-0 flex-1"><D.Title className="text-lg font-semibold">{title}</D.Title>{description && <D.Description className="mt-1 text-[14.5px] text-soft">{description}</D.Description>}</div>
            <D.Close className="btn btn-text btn-icon -mt-1.5 -mr-2" aria-label="Close"><X size={19} /></D.Close>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-6">{children}</div>
          {footer && <footer className="flex flex-wrap justify-end gap-2 border-t px-5 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:px-6">{footer}</footer>}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

type Ask = { title: string; body: string; action: string; bad?: boolean };
const ConfirmCtx = createContext<(a: Ask) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [ask, setAsk] = useState<(Ask & { done: (b: boolean) => void }) | null>(null);
  const end = (b: boolean) => { ask?.done(b); setAsk(null); };
  return (
    <ConfirmCtx.Provider value={(a) => new Promise((done) => setAsk({ ...a, done }))}>
      {children}
      <Modal open={!!ask} onClose={() => end(false)} title={ask?.title ?? ''} description={ask?.body} footer={<><button className="btn btn-quiet" onClick={() => end(false)}>Cancel</button><button className={`btn ${ask?.bad ? 'btn-bad' : 'btn-main'}`} onClick={() => end(true)}>{ask?.action}</button></>}>{null}</Modal>
    </ConfirmCtx.Provider>
  );
}
export function Toggle({ on, onChange, label, hint, disabled }: { on: boolean; onChange: (b: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className="flex cursor-pointer items-center gap-4 py-3">
      <span className="min-w-0 flex-1"><span className="block font-medium">{label}</span>{hint && <span className="block text-[13.5px] text-soft">{hint}</span>}</span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden className="relative h-[31px] w-[51px] shrink-0 rounded-full bg-sunk ring-1 ring-line transition-colors ring-inset peer-checked:bg-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand peer-disabled:opacity-50 after:absolute after:top-0.5 after:left-0.5 after:size-[27px] after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5" />
    </label>
  );
}
export const Empty = ({ title, body, children }: { title: string; body: string; children?: ReactNode }) => <div className="mx-auto max-w-sm px-5 py-12 text-center"><h3 className="font-semibold">{title}</h3><p className="mt-1 text-soft">{body}</p>{children && <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>}</div>;
