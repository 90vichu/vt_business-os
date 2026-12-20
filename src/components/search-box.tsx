'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Dialog as D } from 'radix-ui';
import { Mail, Phone, Search } from 'lucide-react';
import { Pill, Spinner } from './ui';
import type { Group } from '@/lib/search';

const Ctx = createContext<() => void>(() => {});
export const useSearch = () => useContext(Ctx);
export function SearchProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false), [q, setQ] = useState(''), [groups, setGroups] = useState<Group[] | null>(null), [busy, setBusy] = useState(false), [at, setAt] = useState(0), router = useRouter(), list = useRef<HTMLDivElement>(null);
  useEffect(() => { const k = (e: KeyboardEvent) => { const typing = (e.target as HTMLElement).closest?.('input,textarea,select'); if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) { e.preventDefault(); setOpen(true); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  useEffect(() => {
    if (!open) return; if (q.trim().length < 2) { setGroups(null); setBusy(false); return; }
    const c = new AbortController(); setBusy(true);
    const t = setTimeout(() => fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: c.signal }).then((r) => r.json()).then((g) => { setGroups(Array.isArray(g) ? g : []); setAt(0); setBusy(false); }).catch(() => { if (!c.signal.aborted) setBusy(false); }), 150);
    return () => { clearTimeout(t); c.abort(); };
  }, [q, open]);
  const hits = groups?.flatMap((g) => g.hits) ?? [], go = (u: string) => { setOpen(false); router.push(u); };
  useEffect(() => { list.current?.querySelector(`[data-i="${at}"]`)?.scrollIntoView({ block: 'nearest' }); }, [at]);
  let i = -1;
  return (
    <Ctx.Provider value={() => setOpen(true)}>
      {children}
      <D.Root open={open} onOpenChange={setOpen}><D.Portal>
        <D.Overlay className="overlay fixed inset-0 z-50 bg-[#0a0d20]/45" />
        <D.Content aria-describedby={undefined} className="fixed inset-0 z-50 flex flex-col bg-panel outline-none sm:inset-auto sm:top-[9vh] sm:left-1/2 sm:max-h-[78vh] sm:w-[calc(100vw-3rem)] sm:max-w-2xl sm:-translate-x-1/2 sm:rounded-3xl sm:border sm:shadow-float">
          <D.Title className="sr-only">Search everything</D.Title>
          <div className="flex items-center gap-3 border-b px-4 pt-[env(safe-area-inset-top)] sm:px-5">
            {busy ? <Spinner /> : <Search size={19} className="shrink-0 text-faint" />}
            <input autoFocus className="h-15 min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-faint" placeholder="Company, person, email, phone or note" aria-label="Search everything" value={q} onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt((a) => Math.min(a + 1, hits.length)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => Math.max(a - 1, 0)); } else if (e.key === 'Enter' && q.trim()) { e.preventDefault(); const h = hits[at]; go(h ? `/${h.kind}/${h.id}` : `/search?q=${encodeURIComponent(q)}`); } }} />
            <D.Close className="btn btn-text btn-sm">Close</D.Close>
          </div>
          <div ref={list} className="min-h-0 flex-1 overflow-y-auto p-2">
            {!groups && <p className="px-4 py-8 text-center text-soft">Search across every company, contact, vendor, investor, opportunity, interaction, task and document.</p>}
            {groups && !hits.length && !busy && <p className="px-4 py-8 text-center text-soft">Nothing matches “{q}”. Check the spelling or try a shorter word.</p>}
            {groups?.map((g) => <section key={g.kind} className="mb-2"><h3 className="px-3 pt-2 pb-1 text-[13px] font-medium text-faint">{g.label}</h3>{g.hits.map((h) => { i++; const n = i; return (
              <div key={h.id} data-i={n} onMouseMove={() => setAt(n)} className={`flex items-center gap-1 rounded-xl pr-1 ${at === n ? 'bg-sunk' : ''}`}>
                <Link href={`/${h.kind}/${h.id}`} onClick={() => setOpen(false)} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5"><span className="min-w-0 flex-1"><span className="block truncate font-medium">{h.title}</span><span className="block truncate text-[13.5px] text-soft">{h.fuzzy && 'Close match. '}{h.subtitle}</span></span>{h.status && <Pill>{h.status}</Pill>}</Link>
                {h.phone && <a className="btn btn-text btn-icon" href={`tel:${h.phone.replace(/[^\d+]/g, '')}`} aria-label={`Call ${h.title}`}><Phone size={16} /></a>}{h.email && <a className="btn btn-text btn-icon" href={`mailto:${h.email}`} aria-label={`Email ${h.title}`}><Mail size={16} /></a>}
              </div>); })}</section>)}
          </div>
          {hits.length > 0 && <button data-i={hits.length} onClick={() => go(`/search?q=${encodeURIComponent(q)}`)} className={`border-t px-5 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))] text-left font-medium text-brand sm:rounded-b-3xl ${at === hits.length ? 'bg-sunk' : ''}`}>See everything connected to “{q}”</button>}
        </D.Content>
      </D.Portal></D.Root>
    </Ctx.Provider>
  );
}
