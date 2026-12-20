'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { DropdownMenu as M } from 'radix-ui';
import { Bell, Building2, CalendarDays, CheckSquare, FileText, Handshake, Home, Landmark, LogOut, Menu, MessageSquareText, Moon, Plug, Plus, Search, Settings, Sparkles, Sun, Target, Upload, Users } from 'lucide-react';
import { Toaster } from 'sonner';
import { ago, api, plusDays, today } from '@/lib/format';
import type { EntityKey } from '@/lib/entities';
import { ConfirmProvider, Modal } from './ui';
import { FormsProvider, useForms, useMe, type Me } from './record-form';
import { SearchProvider, useSearch } from './search-box';

export const NAV = [
  ['/', 'Overview', Home], ['/search', 'Global search', Search], ['/companies', 'Companies & clients', Building2], ['/contacts', 'Contacts & compliance officers', Users], ['/vendors', 'Vendors & service providers', Handshake], ['/investors', 'Investors & incubators', Landmark], ['/opportunities', 'Business opportunities', Target], ['/interactions', 'Interactions', MessageSquareText],
  ['/tasks', 'Tasks & follow-ups', CheckSquare], ['/calendar', 'Calendar', CalendarDays], ['/documents', 'Documents', FileText], ['/assistant', 'AI assistant', Sparkles], ['/integrations', 'Integrations', Plug], ['/settings', 'Settings', Settings],
] as const;
export function Mark({ size = 30 }: { size?: number }) { const g = useId(); return <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden><defs><linearGradient id={g} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#4a3fd6" /><stop offset="1" stopColor="#2f6bea" /></linearGradient></defs><rect width="64" height="64" rx="16" fill={`url(#${g})`} /><path d="M17 20 L32 46 L47 20" fill="none" stroke="#fff" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" /><circle cx="32" cy="20" r="4.2" fill="#fff" /></svg>; }
const on = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(href + '/'));

const ADD: [string, EntityKey, any?][] = [['Contact', 'contacts'], ['Company', 'companies'], ['Vendor', 'vendors'], ['Investor', 'investors'], ['Opportunity', 'opportunities'], ['Interaction', 'interactions'], ['Follow-up', 'tasks', 'follow'], ['Task', 'tasks'], ['Document', 'documents'], ['Quotation', 'quotations']];
function useAdd() { const { open } = useForms(), me = useMe(); return (label: string, e: EntityKey, k?: string) => open({ entity: e, title: `New ${label.toLowerCase()}`, defaults: k === 'follow' ? { category: 'Follow-up', due_date: plusDays(today(me.tz), 1) } : e === 'tasks' ? { category: 'Other' } : undefined }); }

function Bells() {
  const [items, setItems] = useState<any[]>([]), router = useRouter();
  useEffect(() => { const load = () => document.visibilityState === 'visible' && api('/api/notifications').then(setItems).catch(() => {}); load(); const t = setInterval(load, 120000); return () => clearInterval(t); }, []);
  const unread = items.filter((i) => !i.read_at).length;
  return (
    <M.Root onOpenChange={(o) => { if (o && unread) api('/api/notifications', 'PATCH').then(() => setTimeout(() => setItems((x) => x.map((i) => ({ ...i, read_at: i.read_at ?? 'now' }))), 1500)); }}>
      <M.Trigger className="btn btn-text btn-icon relative" aria-label={unread ? `Reminders, ${unread} new` : 'Reminders'}><Bell size={19} />{unread > 0 && <span className="num absolute top-1 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-bad px-1 text-[10.5px] font-semibold text-panel">{unread}</span>}</M.Trigger>
      <M.Portal><M.Content align="end" sideOffset={8} className="z-40 max-h-[70vh] w-[min(380px,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border bg-panel p-1.5 shadow-float">
        <M.Label className="px-3 py-2 font-semibold">Reminders</M.Label>
        {!items.length && <p className="px-3 pb-4 text-soft">No reminders yet. They appear here when a follow-up or meeting is due.</p>}
        {items.map((i) => <M.Item key={i.id} onSelect={() => router.push(i.url)} className="cursor-pointer rounded-xl px-3 py-2.5 outline-none data-highlighted:bg-sunk"><span className="flex gap-2"><span className={`mt-2 size-1.5 shrink-0 rounded-full ${i.read_at ? '' : 'bg-brand'}`} /><span className="min-w-0"><span className="block font-medium">{i.title}</span><span className="block text-[13.5px] text-soft">{i.body}</span><span className="text-[12.5px] text-faint">{ago(i.created_at)}</span></span></span></M.Item>)}
      </M.Content></M.Portal>
    </M.Root>
  );
}
function ThemeButton() { const [dark, setDark] = useState(false); useEffect(() => setDark(document.documentElement.classList.contains('dark')), []); return <button className="btn btn-text btn-icon" aria-label={dark ? 'Use light mode' : 'Use dark mode'} onClick={() => { const d = !dark; setDark(d); document.documentElement.classList.toggle('dark', d); try { localStorage.setItem('theme', d ? 'dark' : 'light'); } catch { /* private mode */ } }}>{dark ? <Sun size={19} /> : <Moon size={19} />}</button>; }
export async function signOut(all = false) { await api(`/api/account/sessions${all ? '?all' : ''}`, 'DELETE').catch(() => {}); try { const s = await (await navigator.serviceWorker?.getRegistration())?.pushManager.getSubscription(); if (s && all) await s.unsubscribe(); } catch { /* no push here */ } location.href = '/login'; }

function Frame({ children }: { children: ReactNode }) {
  const path = usePathname(), me = useMe(), openSearch = useSearch(), add = useAdd(), [menu, setMenu] = useState(false), [adding, setAdding] = useState(false), router = useRouter(), write = me.role !== 'viewer';
  useEffect(() => setMenu(false), [path]);
  useEffect(() => { if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {}); }, []);
  const initials = (me.name || me.email).split(/[\s@.]+/).slice(0, 2).map((x) => x[0]?.toUpperCase()).join('');
  const item = ([href, label, Icon]: (typeof NAV)[number], big = false) => <Link key={href} href={href} aria-current={on(path, href) ? 'page' : undefined} className={`flex items-center gap-3 rounded-xl px-3 ${big ? 'min-h-12' : 'min-h-9.5 text-[14px]'} ${on(path, href) ? 'bg-brand-wash font-medium text-brand' : 'text-soft hover:bg-sunk hover:text-ink'}`}><Icon size={18} strokeWidth={1.9} className="shrink-0" />{label}</Link>;
  const tab = (href: string, label: string, Icon: any) => <Link href={href} aria-current={on(path, href) ? 'page' : undefined} className={`flex flex-col items-center gap-0.5 py-2 text-[11.5px] font-medium ${on(path, href) ? 'text-brand' : 'text-faint'}`}><Icon size={22} strokeWidth={1.9} />{label}</Link>;
  return (
    <div className="lg:pl-[280px]">
      <a href="#main" className="btn btn-main fixed top-2 left-2 z-[60] -translate-y-20 focus:translate-y-0">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 hidden w-[280px] flex-col border-r bg-panel lg:flex">
        <Link href="/" className="flex items-center gap-2.5 px-5 pt-5 pb-4"><Mark /><span className="leading-tight"><span className="block font-semibold">Business OS</span><span className="block text-[13px] text-faint">VRENCES Technologies</span></span></Link>
        <nav aria-label="Main" className="flex-1 space-y-0.5 overflow-y-auto px-3">{NAV.map((n) => item(n))}</nav>
        <div className="flex items-center gap-2.5 border-t p-3 pl-4"><span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-wash text-[13px] font-semibold text-brand">{initials}</span><span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium">{me.name}</span><span className="block truncate text-[12.5px] text-faint">{me.role === 'admin' ? 'Administrator' : me.role === 'viewer' ? 'Can view' : 'Team member'}</span></span><button className="btn btn-text btn-icon" aria-label="Sign out" onClick={() => signOut()}><LogOut size={17} /></button></div>
      </aside>
      <header className="sticky top-0 z-30 border-b bg-bg/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex h-15 max-w-[1320px] items-center gap-1.5 px-4 sm:px-6">
          <Link href="/" className="mr-1 lg:hidden" aria-label="Overview"><Mark /></Link>
          <button onClick={openSearch} className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-full border bg-panel px-4 text-left text-faint hover:border-brand/50 sm:max-w-xl"><Search size={17} className="shrink-0" /><span className="truncate">Search everything</span><kbd className="ml-auto hidden rounded-md bg-sunk px-1.5 font-sans text-[12px] sm:block">/</kbd></button>
          <span className="hidden flex-1 sm:block" />
          <span className="hidden sm:block"><ThemeButton /></span><Bells />
          {write && <M.Root><M.Trigger className="btn btn-main hidden sm:inline-flex"><Plus size={17} strokeWidth={2.4} />Add new</M.Trigger><M.Portal><M.Content align="end" sideOffset={8} className="z-40 w-56 rounded-2xl border bg-panel p-1.5 shadow-float">{ADD.map(([l, e, k]) => <M.Item key={l} onSelect={() => setTimeout(() => add(l, e, k))} className="cursor-pointer rounded-lg px-3 py-2 outline-none data-highlighted:bg-sunk">{l}</M.Item>)}<M.Separator className="my-1.5 h-px bg-line" /><M.Item onSelect={() => router.push('/import')} className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 outline-none data-highlighted:bg-sunk"><Upload size={15} />Import a spreadsheet</M.Item></M.Content></M.Portal></M.Root>}
        </div>
      </header>
      <main id="main" className="mx-auto min-h-[calc(100dvh-60px)] max-w-[1320px] px-4 pt-5 pb-28 sm:px-6 sm:pt-7 lg:pb-12">{children}</main>
      <nav aria-label="Quick" className={`fixed inset-x-0 bottom-0 z-30 grid border-t bg-panel/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden ${write ? 'grid-cols-5' : 'grid-cols-4'}`}>
        {tab('/', 'Home', Home)}{tab('/contacts', 'Contacts', Users)}
        {write && <button onClick={() => setAdding(true)} className="flex flex-col items-center justify-center" aria-label="Add new"><span className="btn-main grid size-12 place-items-center rounded-full shadow-float transition-transform active:scale-95"><Plus size={24} strokeWidth={2.3} /></span></button>}
        {tab('/tasks', 'Follow-ups', CheckSquare)}<button onClick={() => setMenu(true)} className="flex flex-col items-center gap-0.5 py-2 text-[11.5px] font-medium text-faint"><Menu size={22} strokeWidth={1.9} />More</button>
      </nav>
      <Modal open={menu} onClose={() => setMenu(false)} title="VRENCES Business OS"><nav aria-label="All sections" className="grid sm:grid-cols-2">{NAV.map((n) => item(n, true))}</nav><div className="mt-3 flex items-center justify-between border-t pt-3"><button className="btn btn-quiet" onClick={() => signOut()}><LogOut size={16} />Sign out</button><ThemeButton /></div></Modal>
      <Modal open={adding} onClose={() => setAdding(false)} title="Add new"><div className="grid grid-cols-2 gap-2">{ADD.map(([l, e, k]) => <button key={l} className="rounded-2xl bg-sunk px-4 py-3.5 text-left font-medium active:scale-[.98]" onClick={() => { setAdding(false); add(l, e, k); }}>{l}</button>)}<Link href="/import" onClick={() => setAdding(false)} className="col-span-2 flex items-center gap-2 rounded-2xl border px-4 py-3.5 font-medium"><Upload size={17} />Import a spreadsheet</Link></div></Modal>
    </div>
  );
}
export function Shell({ me, children }: { me: Me; children: ReactNode }) {
  return <ConfirmProvider><FormsProvider me={me}><SearchProvider><Frame>{children}</Frame></SearchProvider></FormsProvider><Toaster position="top-center" offset={{ top: 'calc(env(safe-area-inset-top) + 14px)' }} toastOptions={{ style: { background: 'var(--panel)', color: 'var(--ink)', border: '1px solid var(--line)', borderRadius: 16, fontFamily: 'inherit', fontSize: 14.5 } }} /></ConfirmProvider>;
}
