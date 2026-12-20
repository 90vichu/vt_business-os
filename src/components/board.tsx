'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { STAGES } from '@/lib/entities';
import { api, money, relDay } from '@/lib/format';
import { useMe } from './record-form';
import { Pill } from './ui';
export function Board({ rows }: { rows: any[] }) {
  const [list, setList] = useState(rows), [over, setOver] = useState(''), router = useRouter(), me = useMe(); useEffect(() => setList(rows), [rows]);
  const move = async (id: string, stage: string) => { const was = list; if (was.find((r) => r.id === id)?.stage === stage) return; setList(was.map((r) => (r.id === id ? { ...r, stage } : r))); try { await api(`/api/records/opportunities/${id}`, 'PATCH', { stage }); toast.success(`Moved to ${stage}`); router.refresh(); } catch (e: any) { setList(was); toast.error(e.message); } };
  return (
    <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6">{STAGES.map((s) => { const here = list.filter((r) => r.stage === s); return (
      <section key={s} aria-label={s} onDragOver={(e) => { e.preventDefault(); setOver(s); }} onDragLeave={() => setOver('')} onDrop={(e) => { e.preventDefault(); setOver(''); move(e.dataTransfer.getData('id'), s); }} className={`w-[264px] shrink-0 snap-start rounded-2xl p-2 ${over === s ? 'bg-brand-wash' : 'bg-sunk'}`}>
        <h3 className="flex justify-between px-2 py-1.5 text-[14px] font-medium">{s}<span className="num text-faint">{here.length}</span></h3>
        <div className="min-h-16 space-y-2">{here.map((r) => <article key={r.id} draggable={me.role !== 'viewer'} onDragStart={(e) => e.dataTransfer.setData('id', r.id)} className="rounded-xl border bg-panel p-3 shadow-lift"><Link href={`/opportunities/${r.id}`} className="font-medium hover:text-brand">{r.title}</Link><p className="text-[13.5px] text-soft">{r.company_name}</p><div className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] text-soft">{r.value != null && <span className="num font-medium text-ink">{money(r.value, r.currency)}</span>}{r.next_follow_up && <span>{relDay(r.next_follow_up, me.tz)}</span>}{['High', 'Urgent'].includes(r.priority) && <Pill>{r.priority}</Pill>}</div>
          {me.role !== 'viewer' && <select aria-label={`Stage of ${r.title}`} className="field mt-2 h-9 text-[13.5px]" value={r.stage} onChange={(e) => move(r.id, e.target.value)}>{STAGES.map((x) => <option key={x}>{x}</option>)}</select>}</article>)}</div>
      </section>); })}</div>
  );
}
