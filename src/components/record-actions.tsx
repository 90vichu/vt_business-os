'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CalendarPlus, Check, Download, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ENTITIES, type EntityKey } from '@/lib/entities';
import { api, plusDays, today } from '@/lib/format';
import { useForms, useMe } from './record-form';
import { Spinner, useConfirm } from './ui';
type R = Record<string, any>;
export function AddButtons({ items, defaults, small }: { items: [EntityKey, string, R?][]; defaults?: R; small?: boolean }) {
  const { open } = useForms(), me = useMe(); if (me.role === 'viewer') return null;
  return <>{items.map(([e, label, d]) => <button key={label} className={`btn btn-quiet ${small ? 'btn-sm' : ''}`} onClick={() => open({ entity: e, defaults: { ...defaults, ...d, ...(d?.due_date === '+1' ? { due_date: plusDays(today(me.tz), 1) } : {}) }, title: label, stay: !!defaults })}><Plus size={small ? 14 : 16} />{label}</button>)}</>;
}
export function DetailActions({ entity, record }: { entity: EntityKey; record: R }) {
  const { open, completeTask } = useForms(), me = useMe(), ask = useConfirm(), router = useRouter(), [busy, setBusy] = useState(false); const def = ENTITIES[entity];
  const cal = async () => { setBusy(true); try { const r = await api('/api/google/event', 'POST', { entity, id: record.id }); toast.success(record.google_event_id ? 'Calendar event updated' : 'Added to Google Calendar', { action: { label: 'Open', onClick: () => window.open(r.link, '_blank', 'noopener') } }); router.refresh(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); } };
  const trash = async () => { if (!(await ask({ title: `Move this ${def.singular} to the trash?`, body: 'It will disappear from lists and search. You can restore it from Settings.', action: 'Move to trash', bad: true }))) return; try { await api(`/api/records/${entity}/${record.id}`, 'DELETE'); toast.success('Moved to trash'); router.push(`/${entity}`); router.refresh(); } catch (e: any) { toast.error(e.message); } };
  return (
    <div className="flex flex-wrap gap-2">
      {entity === 'documents' && <><a className="btn btn-main" href={`/api/documents/${record.id}/file`} target="_blank" rel="noreferrer">Open file</a><a className="btn btn-quiet" href={`/api/documents/${record.id}/file?download`}><Download size={16} />Download</a></>}
      {me.role !== 'viewer' && <>
        {entity === 'tasks' && ['Pending', 'In progress'].includes(record.status) && <button className="btn btn-main" onClick={() => completeTask(record)}><Check size={16} />Mark as completed</button>}
        {me.calendar && ((entity === 'tasks' && record.due_date) || (entity === 'interactions' && record.status === 'Scheduled')) && <button className="btn btn-quiet" disabled={busy} onClick={cal}>{busy ? <Spinner /> : <CalendarPlus size={16} />}{record.google_event_id ? 'Update calendar event' : 'Add to Google Calendar'}</button>}
        <button className="btn btn-quiet" onClick={() => open({ entity, record })}><Pencil size={15} />Edit</button>
        <button className="btn btn-text btn-icon" aria-label="Move to trash" onClick={trash}><Trash2 size={17} /></button>
      </>}
    </div>
  );
}
