import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft, ChevronRight, Download, Mail, Phone, Upload } from 'lucide-react';
import { Board } from '@/components/board';
import { Cell } from '@/components/cells';
import { ListControls } from '@/components/list-controls';
import { AddButtons } from '@/components/record-actions';
import { TaskRow } from '@/components/task-row';
import { Empty, Pill } from '@/components/ui';
import { requirePage } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { ENTITIES } from '@/lib/entities';
import { fmtWhen, relDay } from '@/lib/format';
import { getIn, isEntity, listRecords, type Filter } from '@/lib/records';
import { isUuid } from '@/lib/validate';
type P = { params: Promise<{ entity: string }>; searchParams: Promise<Record<string, string | undefined>> };
export async function generateMetadata({ params }: P): Promise<Metadata> { const { entity } = await params; return { title: isEntity(entity) ? ENTITIES[entity].nav : undefined }; }
export default async function Page({ params, searchParams }: P) {
  const me = await requirePage(), { entity: e } = await params, s = await searchParams; if (!isEntity(e)) notFound();
  const def = ENTITIES[e], board = e === 'opportunities' && s.view === 'board', page = Math.max(1, parseInt(s.page ?? '1') || 1);
  const filters: Filter[] = def.filters.filter((f) => s[f] && (!f.endsWith('_id') && f !== 'assigned_to' || isUuid(s[f]))).map((f) => ({ field: f, op: 'any_of', value: s[f]!.split('|') }));
  if (e === 'opportunities' && s.open) filters.push({ field: 'is_open', op: 'is', value: 'true' });
  if (e === 'vendors' && s.engaged) ['Identified', 'Researching', 'Rejected', 'Archived'].forEach((value) => filters.push({ field: 'engagement_status', op: 'is_not', value }));
  const due = e === 'tasks' ? (s.due ?? (s.effective_status || s.q ? undefined : 'open')) : undefined;
  const data = await listRecords(me, e, { q: s.q, filters, sort: s.sort, page: board ? 1 : page, size: board ? 200 : 40, due, from: s.from, to: s.to });
  const refNames: Record<string, string> = {};
  await asUser(me, async (tx) => { for (const f of def.filters) { const fd = def.fields.find((x) => x.name === f), v = s[f]; if (fd?.ref && isUuid(v)) { const r = await getIn(tx, fd.ref, v); if (r) refNames[f] = r.title; } if (fd?.type === 'member' && isUuid(v)) { const [m] = await tx`select full_name from members where id = ${v}`; if (m) refNames[f] = m.full_name; } } });
  const filtered = !!(s.q || filters.length || s.from || s.to || (s.due && s.due !== 'open')), pages = Math.ceil(data.total / data.size), qs = (n: number) => `?${new URLSearchParams({ ...Object.fromEntries(Object.entries(s).filter(([, v]) => v)) as any, page: String(n) })}`;
  const addLabel = e === 'tasks' ? 'Add follow-up' : `Add ${def.singular}`;
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2"><div className="mr-auto"><h1 className="text-[24px] leading-tight font-semibold sm:text-[27px]">{def.nav}</h1><p className="num text-soft">{data.total.toLocaleString('en-IN')} {data.total === 1 ? def.singular : def.plural}{filtered ? ' found' : ''}</p></div>
        {e === 'tasks' && <Link className="btn btn-quiet" href="/calendar">Calendar</Link>}{def.importable && me.role !== 'viewer' && <Link className="btn btn-quiet" href={`/import?entity=${e}`}><Upload size={15} /><span className="max-sm:sr-only">Import</span></Link>}<a className="btn btn-quiet btn-icon" href={`/api/export?entity=${e}`} aria-label={`Download all ${def.plural} as CSV`}><Download size={16} /></a><span className="hidden sm:contents"><AddButtons items={[[e, addLabel, e === 'tasks' ? { category: 'Follow-up', due_date: '+1' } : undefined]]} /></span></header>
      <ListControls entity={e} refNames={refNames} />
      {!data.rows.length ? <div className="panel">{filtered ? <Empty title="Nothing matches" body="Try a shorter search or remove a filter." /> : <Empty title={e === 'tasks' ? 'No open follow-ups' : `No ${def.plural} yet`} body={e === 'tasks' ? 'Schedule one from here or from any company, contact, vendor or opportunity.' : def.importable ? `Add your first ${def.singular}, or import a spreadsheet you already have.` : `Add your first ${def.singular} to see it here.`}><AddButtons items={[[e, addLabel, e === 'tasks' ? { category: 'Follow-up', due_date: '+1' } : undefined]]} />{def.importable && me.role !== 'viewer' && <Link className="btn btn-main" href={`/import?entity=${e}`}>Import a spreadsheet</Link>}</Empty>}</div>
        : board ? <Board rows={data.rows} />
        : e === 'tasks' ? <div className="panel divide-y px-1.5 sm:px-3">{data.rows.map((t) => <TaskRow key={t.id} t={t} />)}</div>
        : <>
          <div className="panel hidden overflow-x-auto md:block"><table className="w-full text-[14.5px]"><thead><tr className="border-b text-left text-[13px] text-faint">{def.columns.map((c) => <th key={c.name} scope="col" className="px-3 py-3 font-medium whitespace-nowrap first:pl-5 last:pr-5">{c.label}</th>)}</tr></thead><tbody>{data.rows.map((r) => <tr key={r.id} className="border-b last:border-0 hover:bg-sunk/60">{def.columns.map((c) => <td key={c.name} className="max-w-72 px-3 py-3 align-top first:pl-5 last:pr-5"><Cell c={c} r={r} entity={e} tz={me.tz} /></td>)}</tr>)}</tbody></table></div>
          <ul className="panel divide-y md:hidden">{data.rows.map((r) => <li key={r.id} className="flex items-center gap-1 pr-2"><Link href={`/${e}/${r.id}`} className="min-w-0 flex-1 px-4 py-3"><span className="flex items-start justify-between gap-2"><span className="font-medium">{r.title}</span>{def.status && r[def.status] && e !== 'contacts' && <span className="shrink-0"><Pill>{r[def.status]}</Pill></span>}</span><span className="line-clamp-2 block text-[13.5px] text-soft">{e === 'contacts' ? [r.designation, r.organisation].filter(Boolean).join(', ') : e === 'interactions' ? `${fmtWhen(r.occurred_at, me.tz)}. ${r.summary}` : def.columns.slice(1, 3).filter((c) => c.kind !== 'status').map((c) => r[c.name]).filter(Boolean).join(', ')}</span>{r.next_follow_up && <span className="block text-[13px] text-faint">Follow-up {relDay(r.next_follow_up, me.tz).toLowerCase()}</span>}</Link>{r.phone && <a className="btn btn-text btn-icon text-brand" href={`tel:${r.phone.replace(/[^\d+]/g, '')}`} aria-label={`Call ${r.title}`}><Phone size={18} /></a>}{r.email && <a className="btn btn-text btn-icon text-brand" href={`mailto:${r.email}`} aria-label={`Email ${r.title}`}><Mail size={18} /></a>}</li>)}</ul>
        </>}
      {!board && pages > 1 && <nav aria-label="Pages" className="flex items-center justify-center gap-3"><Link aria-label="Previous page" aria-disabled={page <= 1} className={`btn btn-quiet btn-icon ${page <= 1 ? 'pointer-events-none opacity-40' : ''}`} href={qs(page - 1)}><ChevronLeft size={17} /></Link><span className="num text-soft">Page {page} of {pages}</span><Link aria-label="Next page" aria-disabled={page >= pages} className={`btn btn-quiet btn-icon ${page >= pages ? 'pointer-events-none opacity-40' : ''}`} href={qs(page + 1)}><ChevronRight size={17} /></Link></nav>}
    </div>
  );
}
