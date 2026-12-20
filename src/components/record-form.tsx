'use client';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, FileUp, X } from 'lucide-react';
import { toast } from 'sonner';
import { ENTITIES, REF_NAME, type EntityKey, type Field } from '@/lib/entities';
import { api, plusDays, size, today, toLocalInput } from '@/lib/format';
import { MAX_FILE, typeOf } from '@/lib/files';
import { Modal, Spinner } from './ui';

type R = Record<string, any>;
export type Me = { id: string; name: string; email: string; role: 'admin' | 'member' | 'viewer'; tz: string; calendar: boolean; gemini: boolean };
const MeCtx = createContext<Me>(null as any);
export const useMe = () => useContext(MeCtx);
type OpenArgs = { entity: EntityKey; record?: R; defaults?: R; title?: string; stay?: boolean };
const FormCtx = createContext<{ open: (a: OpenArgs) => void; completeTask: (t: R) => void }>(null as any);
export const useForms = () => useContext(FormCtx);

function RefPicker({ field, value, name, onPick, id, invalid, company }: { field: Field; value?: string; name?: string; onPick: (id: string | null, title?: string) => void; id: string; invalid?: boolean; company?: string }) {
  const [text, setText] = useState(''), [open, setOpen] = useState(false), [opts, setOpts] = useState<{ id: string; title: string; hint?: string }[]>([]), [at, setAt] = useState(0), [busy, setBusy] = useState(false), entity = field.ref!;
  useEffect(() => { if (!open) return; const c = new AbortController(); const t = setTimeout(() => { fetch(`/api/options?entity=${entity}&q=${encodeURIComponent(text)}${company ? `&company=${company}` : ''}`, { signal: c.signal }).then((r) => r.json()).then((o) => { if (Array.isArray(o)) { setOpts(o); setAt(0); } }).catch(() => {}); }, 140); return () => { clearTimeout(t); c.abort(); }; }, [open, text, entity, company]);
  const canAdd = ['companies', 'vendors', 'investors'].includes(entity) && text.trim().length > 1 && !opts.some((o) => o.title.toLowerCase() === text.trim().toLowerCase());
  const add = async () => { setBusy(true); try { const r = await api(`/api/records/${entity}`, 'POST', { name: text.trim(), allowDuplicate: true }); onPick(r.id, r.title); setOpen(false); toast.success(`Added ${r.title}`); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); } };
  if (value) return <div className="field flex items-center gap-2"><span className="min-w-0 flex-1 truncate">{name ?? 'Selected'}</span><button type="button" id={id} className="-mr-1 grid size-7 place-items-center rounded-full text-soft hover:bg-sunk" aria-label={`Remove ${name ?? field.label}`} onClick={() => { onPick(null); setText(''); }}><X size={15} /></button></div>;
  const total = opts.length + (canAdd ? 1 : 0);
  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <input id={id} className="field" role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-invalid={invalid} autoComplete="off" placeholder={`Search ${ENTITIES[entity].plural}`} value={text} onFocus={() => setOpen(true)} onChange={(e) => { setText(e.target.value); setOpen(true); }}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt((a) => Math.min(a + 1, total - 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => Math.max(a - 1, 0)); } else if (e.key === 'Enter' && open) { e.preventDefault(); if (opts[at]) { onPick(opts[at].id, opts[at].title); setOpen(false); } else if (canAdd) add(); } else if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }} />
      {open && (total > 0 || text) && (
        <ul id={`${id}-list`} role="listbox" className="absolute inset-x-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-xl border bg-panel p-1 shadow-float">
          {opts.map((o, i) => <li key={o.id} role="option" aria-selected={i === at}><button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(o.id, o.title); setOpen(false); }} className={`block w-full rounded-lg px-3 py-2 text-left ${i === at ? 'bg-sunk' : ''} hover:bg-sunk`}>{o.title}{o.hint && <span className="block truncate text-[13px] text-faint">{o.hint}</span>}</button></li>)}
          {canAdd && <li role="option" aria-selected={at === opts.length}><button type="button" tabIndex={-1} disabled={busy} onMouseDown={(e) => e.preventDefault()} onClick={add} className={`block w-full rounded-lg px-3 py-2 text-left font-medium text-brand hover:bg-sunk ${at === opts.length ? 'bg-sunk' : ''}`}>Add “{text.trim()}” as a new {ENTITIES[entity].singular}</button></li>}
          {total === 0 && <li className="px-3 py-2 text-soft">Nothing matches “{text}”</li>}
        </ul>
      )}
    </div>
  );
}

function FormBody({ args, close }: { args: OpenArgs; close: () => void }) {
  const { entity, record, defaults } = args, def = ENTITIES[entity], me = useMe(), router = useRouter(), uid = useId();
  const initial = () => { const v: R = {}; for (const f of def.fields) { let x = record ? record[f.name] : defaults?.[f.name] ?? f.default; if (f.type === 'datetime' && x) x = toLocalInput(x, me.tz); if (f.name === 'occurred_at' && !x) x = toLocalInput(new Date().toISOString(), me.tz); if (f.type === 'tags' && Array.isArray(x)) x = x.join(', '); if (f.virtual && record) x = ''; v[f.name] = x ?? ''; } return v; };
  const [v, setV] = useState<R>(initial), start = useRef(v), [names, setNames] = useState<R>(() => Object.fromEntries(def.fields.filter((f) => f.type === 'ref').map((f) => [f.name, (record ?? defaults)?.[REF_NAME[f.name]]])));
  const [errors, setErrors] = useState<R>({}), [busy, setBusy] = useState(false), [dups, setDups] = useState<R[] | null>(null), [people, setPeople] = useState<R[]>([]), [file, setFile] = useState<File | null>(null), [progress, setProgress] = useState<number | null>(null);
  const moreFields = def.fields.filter((f) => f.group === 'more'), [more, setMore] = useState(() => moreFields.some((f) => (record ?? defaults)?.[f.name] && f.type === 'ref' || (record && record[f.name] && String(record[f.name]) !== f.default)));
  useEffect(() => { if (def.fields.some((f) => f.type === 'member')) api('/api/options?entity=members').then(setPeople).catch(() => {}); }, [def]);
  const set = (k: string, x: unknown) => { setV((o) => ({ ...o, [k]: x })); setErrors(({ [k]: _, ...e }) => e); setDups(null); };

  const upload = async (body: R) => {
    if (!file) { setErrors({ file: 'Choose a file' }); throw new Error('Choose a file to upload.'); }
    const t = await api('/api/documents/upload', 'POST', { fileName: file.name, size: file.size });
    await new Promise<void>((ok, no) => { const x = new XMLHttpRequest(); x.open('PUT', t.url); x.setRequestHeader('Content-Type', t.type); x.upload.onprogress = (e) => setProgress(Math.round((e.loaded / e.total) * 100)); x.onload = () => (x.status < 300 ? ok() : no(new Error('The upload was refused. Try again.'))); x.onerror = () => no(new Error('The upload was interrupted. Try again.')); x.send(file); });
    return api('/api/documents/complete', 'POST', { ...body, path: t.path, fileName: file.name });
  };
  const save = async (allowDuplicate = false) => {
    setBusy(true); setErrors({});
    try {
      const body: R = {};
      for (const f of def.fields) if (!record || v[f.name] !== start.current[f.name]) body[f.name] = f.type === 'datetime' && v[f.name] ? v[f.name] : v[f.name];
      const r = entity === 'documents' && !record ? await upload(body) : record ? await api(`/api/records/${entity}/${record.id}`, 'PATCH', body) : await api(`/api/records/${entity}`, 'POST', { ...body, allowDuplicate });
      toast.success(record ? 'Changes saved' : `${def.singular[0].toUpperCase() + def.singular.slice(1)} added`, args.stay || record ? undefined : { action: { label: 'Open', onClick: () => router.push(`/${entity}/${r.id}`) } });
      close(); router.refresh();
    } catch (e: any) {
      if (e.duplicates) setDups(e.duplicates); else { if (e.fields) { setErrors(e.fields); if (moreFields.some((f) => e.fields[f.name])) setMore(true); } toast.error(e.message); }
    } finally { setBusy(false); setProgress(null); }
  };
  const control = (f: Field) => {
    const id = `${uid}-${f.name}`, bad = !!errors[f.name], common = { id, className: 'field', 'aria-invalid': bad, 'aria-describedby': bad || f.help ? `${id}-help` : undefined, value: v[f.name] ?? '', onChange: (e: any) => set(f.name, e.target.value) };
    let el: ReactNode;
    if (f.type === 'select') el = <select {...common}>{(f.default === undefined) && <option value="">Not set</option>}{f.options!.map((o) => <option key={o}>{o}</option>)}</select>;
    else if (f.type === 'member') el = <select {...common}><option value="">{record ? 'Nobody' : 'Me'}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.title || p.email}</option>)}</select>;
    else if (f.type === 'ref') el = <RefPicker field={f} id={id} value={v[f.name]} name={names[f.name]} invalid={bad} company={v.company_id || undefined} onPick={(x, t) => { set(f.name, x ?? ''); setNames((n) => ({ ...n, [f.name]: t })); }} />;
    else if (f.type === 'textarea') el = <textarea {...common} rows={3} />;
    else el = <input {...common} autoComplete="off" type={{ email: 'email', phone: 'tel', date: 'date', time: 'time', datetime: 'datetime-local', number: 'text', url: 'text', text: 'text', tags: 'text' }[f.type as string]} inputMode={f.type === 'number' ? 'decimal' : f.type === 'url' ? 'url' : undefined} />;
    const chips = f.type === 'date' && ['due_date', 'follow_up_date', 'next_follow_up_date'].includes(f.name);
    return (
      <div key={f.name} className={f.wide ? 'sm:col-span-2' : ''}>
        <label htmlFor={id} className="mb-1.5 block text-[14px] font-medium">{f.label}{f.required && <span className="text-bad" aria-hidden> *</span>}</label>{el}
        {chips && <div className="mt-1.5 flex flex-wrap gap-1.5">{([['Tomorrow', 1], ['3 days', 3], ['1 week', 7], ['2 weeks', 14]] as const).map(([l, n]) => <button type="button" key={l} className="rounded-full bg-sunk px-2.5 py-1 text-[12.5px] text-soft hover:text-ink" onClick={() => set(f.name, plusDays(today(me.tz), n))}>{l}</button>)}</div>}
        {(bad || f.help) && <p id={`${id}-help`} className={`mt-1 text-[13px] ${bad ? 'text-bad' : 'text-faint'}`}>{bad ? errors[f.name] : f.help}</p>}
      </div>
    );
  };
  const title = args.title ?? (record ? `Edit ${def.singular}` : `New ${def.singular}`);
  return (
    <Modal open onClose={close} wide title={title} footer={<><button className="btn btn-quiet" onClick={close}>Cancel</button><button className="btn btn-main" disabled={busy} onClick={() => save()}>{busy && <Spinner />}{progress !== null ? `Uploading ${progress}%` : record ? 'Save changes' : `Add ${def.singular}`}</button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        {dups && <div role="alert" className="mb-5 rounded-2xl bg-warn-wash p-4"><p className="font-medium">This may already be saved</p><ul className="my-2 space-y-1">{dups.map((d) => <li key={d.id}><a className="link" href={`/${entity}/${d.id}`} target="_blank" rel="noreferrer">{d.title}</a> <span className="text-soft">({d.match.toLowerCase()})</span></li>)}</ul><button type="button" className="btn btn-quiet btn-sm" onClick={() => save(true)}>Add it anyway</button></div>}
        {entity === 'documents' && !record && (
          <label className={`mb-5 flex cursor-pointer flex-col items-center gap-1 rounded-2xl border border-dashed p-6 text-center hover:bg-sunk ${errors.file ? 'border-bad' : ''}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) (document.getElementById(`${uid}-file`) as any).__pick(f); }}>
            <FileUp size={22} className="text-brand" /><span className="font-medium">{file ? file.name : 'Choose a file or drop it here'}</span><span className="text-[13.5px] text-soft">{file ? size(file.size) : 'PDF, Word, Excel, PowerPoint, text or image, up to 25 MB'}</span>
            <input id={`${uid}-file`} ref={(el) => { if (el) (el as any).__pick = (f: File) => { if (!typeOf(f.name)) return toast.error('That file type isn’t accepted.'); if (f.size > MAX_FILE) return toast.error('Files can be up to 25 MB.'); setFile(f); if (!v.name) set('name', f.name.replace(/\.[^.]+$/, '')); }; }} type="file" className="sr-only" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.png,.jpg,.jpeg,.webp" onChange={(e) => e.target.files?.[0] && (e.target as any).__pick(e.target.files[0])} />
          </label>
        )}
        <div className="grid gap-x-4 gap-y-4 sm:grid-cols-2">{def.fields.filter((f) => f.group !== 'more').map(control)}</div>
        {moreFields.length > 0 && <><button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="btn btn-text mt-4 -ml-3">More details<ChevronDown size={16} className={`transition-transform ${more ? 'rotate-180' : ''}`} /></button>{more && <div className="mt-3 grid gap-x-4 gap-y-4 sm:grid-cols-2">{moreFields.map(control)}</div>}</>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function NextFollowUp({ task, close }: { task: R; close: () => void }) {
  const me = useMe(), router = useRouter(), [title, setTitle] = useState(task.title), [date, setDate] = useState(plusDays(today(me.tz), 7)), [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); try { await api('/api/records/tasks', 'POST', { title, category: task.category, priority: task.priority, due_date: date, ...Object.fromEntries(['company_id', 'contact_id', 'vendor_id', 'investor_id', 'opportunity_id'].map((k) => [k, task[k] ?? ''])) }); toast.success('Next follow-up scheduled'); close(); router.refresh(); } catch (e: any) { toast.error(e.message); setBusy(false); } };
  return (
    <Modal open onClose={close} title="Schedule the next follow-up?" description={`“${task.title}” is complete.`} footer={<><button className="btn btn-quiet" onClick={close}>No, all done</button><button className="btn btn-main" disabled={busy || !date || !title.trim()} onClick={save}>Schedule</button></>}>
      <label className="mb-1.5 block font-medium" htmlFor="nf-t">Title</label><input id="nf-t" className="field" value={title} onChange={(e) => setTitle(e.target.value)} />
      <label className="mt-4 mb-1.5 block font-medium" htmlFor="nf-d">Due date</label><input id="nf-d" type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
      <div className="mt-2 flex flex-wrap gap-1.5">{([['Tomorrow', 1], ['3 days', 3], ['1 week', 7], ['2 weeks', 14], ['1 month', 30]] as const).map(([l, n]) => <button key={l} className="rounded-full bg-sunk px-3 py-1.5 text-[13px] text-soft hover:text-ink" onClick={() => setDate(plusDays(today(me.tz), n))}>{l}</button>)}</div>
    </Modal>
  );
}

export function FormsProvider({ me, children }: { me: Me; children: ReactNode }) {
  const [args, setArgs] = useState<OpenArgs | null>(null), [next, setNext] = useState<R | null>(null), router = useRouter(), n = useRef(0);
  const completeTask = async (t: R) => { try { const full = await api(`/api/records/tasks/${t.id}`, 'PATCH', { status: 'Completed' }); router.refresh(); toast.success('Marked as completed', { action: { label: 'Undo', onClick: async () => { await api(`/api/records/tasks/${t.id}`, 'PATCH', { status: 'Pending' }); setNext(null); router.refresh(); } } }); setNext(full); } catch (e: any) { toast.error(e.message); } };
  return (
    <MeCtx.Provider value={me}><FormCtx.Provider value={{ open: (a) => { n.current++; setArgs(a); }, completeTask }}>
      {children}
      {args && <FormBody key={n.current} args={args} close={() => setArgs(null)} />}
      {next && <NextFollowUp key={next.id} task={next} close={() => setNext(null)} />}
    </FormCtx.Provider></MeCtx.Provider>
  );
}
