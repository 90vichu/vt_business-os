'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { fmtDate, fmtTime, plusDays } from '@/lib/format';
import { useForms, useMe } from './record-form';
type Ev = { id: string; title: string; date: string; time?: string; status: string; kind: string; category: string };
const color = (e: Ev) => e.status === 'Overdue' ? 'bg-bad-wash text-bad' : e.status === 'Completed' ? 'bg-sunk text-faint line-through' : e.kind === 'interactions' ? 'bg-info-wash text-info' : e.kind === 'tasks' ? 'bg-brand-wash text-brand' : 'bg-warn-wash text-warn';
export function CalendarView({ month, events, today, start }: { month: string; events: Ev[]; today: string; start: string }) {
  const { open } = useForms(), me = useMe(), router = useRouter(), days = Array.from({ length: 42 }, (_, i) => plusDays(start, i)), weeks = days[35].slice(0, 7) === month ? 6 : 5, [pick, setPick] = useState(today.startsWith(month) ? today : `${month}-01`);
  useEffect(() => setPick(today.startsWith(month) ? today : `${month}-01`), [month, today]);
  const by = (d: string) => events.filter((e) => e.date === d), step = (n: number) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); }, add = (d: string) => open({ entity: 'tasks', title: 'New follow-up', defaults: { category: 'Follow-up', due_date: d } });
  const line = (e: Ev) => <li key={e.kind + e.id}><Link href={`/${e.kind}/${e.id}`} className="flex gap-3 py-2.5"><span className="num w-18 shrink-0 text-[13.5px] text-soft">{e.time ? fmtTime(e.time) : 'All day'}</span><span className="min-w-0"><span className={`block font-medium ${e.status === 'Overdue' ? 'text-bad' : e.status === 'Completed' ? 'text-faint line-through' : ''}`}>{e.title}</span><span className="text-[13.5px] text-soft">{e.category}{e.status === 'Overdue' && ', overdue'}</span></span></Link></li>;
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center gap-2"><h1 className="mr-auto text-[22px] whitespace-nowrap font-semibold sm:text-[27px]">{fmtDate(`${month}-01`, { month: 'long', year: 'numeric' })}</h1><Link className="btn btn-quiet btn-icon" aria-label="Previous month" href={`?month=${step(-1)}`}><ChevronLeft size={17} /></Link><button className="btn btn-quiet" onClick={() => router.push('/calendar')}>Today</button><Link className="btn btn-quiet btn-icon" aria-label="Next month" href={`?month=${step(1)}`}><ChevronRight size={17} /></Link><Link className="btn btn-quiet hidden sm:inline-flex" href="/tasks">List view</Link></header>
      <div className="panel overflow-hidden">
        <div className="grid grid-cols-7 border-b text-center text-[13px] text-faint">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="py-2">{d}</div>)}</div>
        <div className="-mr-px -mb-px grid grid-cols-7">{days.slice(0, weeks * 7).map((d) => { const l = by(d), out = d.slice(0, 7) !== month; return (
          <div key={d} className={`group relative border-r border-b md:min-h-30 ${out ? 'bg-bg/60' : ''}`}>
            <button aria-label={`${fmtDate(d)}, ${l.length} scheduled`} aria-pressed={pick === d} onClick={() => setPick(d)} className={`flex w-full flex-col items-center gap-1 py-2 md:hidden ${pick === d ? 'bg-brand-wash' : ''}`}><span className={`num grid size-8 place-items-center rounded-full text-[15px] ${d === today ? 'bg-brand font-semibold text-on-brand' : out ? 'text-faint/60' : ''}`}>{+d.slice(8)}</span><span className="flex h-1.5 gap-0.5">{l.slice(0, 3).map((e) => <span key={e.id} className={`size-1.5 rounded-full ${e.status === 'Overdue' ? 'bg-bad' : e.kind === 'interactions' ? 'bg-info' : 'bg-brand'}`} />)}</span></button>
            <div className="hidden p-1.5 md:block"><div className="flex items-center justify-between"><span className={`num grid size-7 place-items-center rounded-full text-[13.5px] ${d === today ? 'bg-brand font-semibold text-on-brand' : out ? 'text-faint/60' : 'text-soft'}`}>{+d.slice(8)}</span>{me.role !== 'viewer' && <button className="grid size-7 place-items-center rounded-full text-soft opacity-0 group-hover:opacity-100 hover:bg-sunk focus:opacity-100" aria-label={`Add a follow-up on ${fmtDate(d)}`} onClick={() => add(d)}><Plus size={15} /></button>}</div>
              {l.slice(0, 4).map((e) => <Link key={e.kind + e.id} href={`/${e.kind}/${e.id}`} title={e.title} className={`mt-1 block truncate rounded-md px-1.5 py-0.5 text-[12.5px] ${color(e)}`}>{e.time && <span className="num">{fmtTime(e.time).replace(':00', '')} </span>}{e.title}</Link>)}{l.length > 4 && <button className="mt-1 px-1.5 text-[12.5px] text-soft hover:underline" onClick={() => setPick(d)}>{l.length - 4} more</button>}</div>
          </div>); })}</div>
      </div>
      <section className="panel p-5"><div className="flex items-center gap-2"><h2 className="mr-auto text-[17px] font-semibold">{pick === today ? 'Today' : fmtDate(pick, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>{me.role !== 'viewer' && <button className="btn btn-quiet btn-sm" onClick={() => add(pick)}><Plus size={14} />Add follow-up</button>}</div>{by(pick).length ? <ul className="mt-1 divide-y">{by(pick).map(line)}</ul> : <p className="mt-1 text-soft">Nothing scheduled.</p>}</section>
    </div>
  );
}
