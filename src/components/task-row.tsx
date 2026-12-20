'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Check } from 'lucide-react';
import { fmtTime, relDay } from '@/lib/format';
import { useForms, useMe } from './record-form';
import { Pill } from './ui';
export function TaskRow({ t, who = true }: { t: Record<string, any>; who?: boolean }) {
  const { completeTask } = useForms(), me = useMe(), [done, setDone] = useState(false), closed = ['Completed', 'Cancelled'].includes(t.effective_status) || done, overdue = t.effective_status === 'Overdue';
  const person = [t.contact_name, t.company_name ?? t.vendor_name ?? t.investor_name].filter(Boolean).join(', ') || t.opportunity_name;
  return (
    <div className="flex items-start gap-1">
      <button disabled={closed || me.role === 'viewer'} aria-label={closed ? `${t.title} is ${t.effective_status.toLowerCase()}` : `Mark “${t.title}” as completed`} onClick={() => { setDone(true); completeTask(t); setTimeout(() => setDone(false), 4000); }} className="group grid size-11 shrink-0 place-items-center"><span className={`grid size-[22px] place-items-center rounded-full border-2 transition-colors ${closed ? 'border-brand bg-brand text-on-brand' : 'border-faint/60 group-hover:border-brand'}`}>{closed && <Check size={13} strokeWidth={3.5} />}</span></button>
      <Link href={`/tasks/${t.id}`} className="min-w-0 flex-1 rounded-lg py-2 pr-2">
        <span className={`block font-medium ${closed ? 'text-faint line-through' : ''}`}>{t.title}</span>
        <span className="flex flex-wrap items-center gap-x-2 text-[13.5px] text-soft">{t.due_date && <span className={overdue ? 'font-medium text-bad' : ''}>{relDay(t.due_date, me.tz)}{t.due_time && `, ${fmtTime(t.due_time)}`}</span>}{who && person && <span className="truncate">{person}</span>}{['High', 'Urgent'].includes(t.priority) && <Pill>{t.priority}</Pill>}</span>
      </Link>
    </div>
  );
}
