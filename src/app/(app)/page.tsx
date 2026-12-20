import Link from 'next/link';
import { Insights } from '@/components/insights';
import { TaskRow } from '@/components/task-row';
import { AddButtons } from '@/components/record-actions';
import { requirePage } from '@/lib/auth';
import { dashboard } from '@/lib/dashboard';
import { ENTITIES, type EntityKey } from '@/lib/entities';
import { ago } from '@/lib/format';

const STATS: [string, string, string, boolean?][] = [
  ['pending_follow_ups', 'Pending follow-ups', '/tasks?due=open'], ['overdue_follow_ups', 'Overdue follow-ups', '/tasks?due=overdue', true], ['meetings', 'Meetings scheduled', '/interactions?status=Scheduled'], ['opportunities', 'Active opportunities', '/opportunities?open=1'], ['pilots', 'Pilot discussions', '/opportunities?stage=Pilot+discussion'], ['partnerships', 'Partnerships in progress', '/opportunities?type=Partnership'],
  ['companies', 'Companies', '/companies'], ['prospects', 'Prospective clients', '/companies?relationship_status=Prospect%7CIn+discussion'], ['contacts', 'Contacts', '/contacts'], ['compliance_officers', 'Compliance officers', '/contacts?contact_category=Chief+Compliance+Officer%7CCompliance+Officer%7CMoney+Laundering+Reporting+Officer'], ['vendors', 'Vendors', '/vendors'], ['vendor_engagements', 'Vendor engagements', '/vendors?engaged=1'],
];
const ACTION: Record<string, string> = { created: 'added', updated: 'updated', restored: 'restored' };
function describe(a: any) {
  const c = a.changes ?? {}, e = ENTITIES[a.table_name as EntityKey]?.singular;
  if (a.action === 'updated' && c.stage) return `moved to ${c.stage.to}`;
  if (a.action === 'updated' && c.status) return `marked ${String(c.status.to).toLowerCase()}`;
  if (a.action === 'updated' && (c.engagement_status || c.relationship_status || c.application_status)) return `changed to ${(c.engagement_status ?? c.relationship_status ?? c.application_status).to}`;
  return `${e} ${ACTION[a.action]}`;
}
export default async function Home() {
  const me = await requirePage(), d = await dashboard(me), s = d.stats, first = me.name.split(' ')[0];
  const hour = +new Intl.DateTimeFormat('en-GB', { timeZone: me.tz, hour: '2-digit', hourCycle: 'h23' }).format(new Date()), n = (k: string) => d.follow.filter((f) => f.bucket === k).length;
  const bits = [n('Overdue') && `${n('Overdue')} overdue`, n('Today') && `${n('Today')} due today`, s.meetings && `${s.meetings} ${s.meetings === 1 ? 'meeting' : 'meetings'} coming up`].filter(Boolean);
  const blank = !s.companies && !s.contacts && !s.vendors, peak = Math.max(1, ...d.pipeline.map((p) => p.n));
  return (
    <div className="space-y-6">
      <header><h1 className="text-[26px] leading-tight font-semibold sm:text-[30px]">{hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}{first && !first.includes('@') ? `, ${first}` : ''}</h1><p className="mt-1 text-[16px] text-soft">{blank ? 'Add your first company or import a spreadsheet to get going.' : bits.length ? bits.join(', ') + '.' : 'No follow-ups are due. You’re up to date.'}</p></header>
      {blank && <div className="panel flex flex-wrap items-center gap-3 p-5"><p className="mr-auto max-w-md"><b className="font-semibold">Start with what you have.</b> <span className="text-soft">Upload an existing contact list, or add records one at a time.</span></p><Link className="btn btn-main" href="/import">Import a spreadsheet</Link><AddButtons items={[['companies', 'Add a company'], ['contacts', 'Add a contact']]} /></div>}
      <section aria-label="Totals" className="panel overflow-hidden"><div className="-mr-px -mb-px grid grid-cols-3 lg:grid-cols-6">{STATS.map(([k, label, href, alarm]) => <Link key={k} href={href} data-stat={k} className="border-r border-b px-3.5 py-3.5 hover:bg-sunk sm:px-5 sm:py-4"><span className={`num block text-[25px] leading-none font-semibold tracking-tight sm:text-[30px] ${alarm && s[k] ? 'text-bad' : ''}`}>{s[k].toLocaleString('en-IN')}</span><span className="mt-1.5 block text-[12.5px] leading-tight text-soft sm:text-[13.5px]">{label}</span></Link>)}</div></section>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <section className="panel p-5"><div className="flex items-center"><h2 className="flex-1 text-[17px] font-semibold">Upcoming follow-ups</h2><Link className="link text-[14px]" href="/calendar">Calendar</Link></div>
            {!d.follow.length && <p className="mt-2 text-soft">Nothing is due in the next seven days.</p>}
            {['Overdue', 'Today', 'Tomorrow', 'Next seven days'].map((b) => { const l = d.follow.filter((f) => f.bucket === b); return l.length > 0 && <div key={b} className="mt-4"><h3 className={`text-[14px] font-medium ${b === 'Overdue' ? 'text-bad' : 'text-soft'}`}>{b}</h3><div className="-ml-3">{l.slice(0, 6).map((t) => <TaskRow key={t.id} t={t} />)}</div>{l.length > 6 && <Link className="link text-[14px]" href={b === 'Overdue' ? '/tasks?due=overdue' : '/tasks?due=open'}>{l.length - 6} more</Link>}</div>; })}
          </section>
          <section className="panel p-5"><div className="flex items-center"><h2 className="flex-1 text-[17px] font-semibold">Business pipeline</h2><Link className="link text-[14px]" href="/opportunities?view=board">Open board</Link></div>
            <ol className="mt-3">{d.pipeline.map((p) => <li key={p.stage}><Link href={`/opportunities?stage=${encodeURIComponent(p.stage)}`} className="-mx-2 grid grid-cols-[9.5rem_1fr_1.5rem] items-center gap-3 rounded-lg px-2 py-1.25 text-[14px] hover:bg-sunk"><span className={p.n ? '' : 'text-faint'}>{p.stage}</span><span className="h-2.5 rounded-full bg-sunk">{p.n > 0 && <span className="block h-full rounded-full" style={{ width: `${Math.max(7, (p.n / peak) * 100)}%`, background: p.stage === 'Lost opportunity' ? 'var(--faint)' : p.stage === 'Client onboarded' ? 'var(--good)' : 'var(--brand)' }} />}</span><span className={`num text-right font-medium ${p.n ? '' : 'text-faint'}`}>{p.n}</span></Link></li>)}</ol>
          </section>
        </div>
        <div className="space-y-6">
          <Insights facts={d.facts} insight={d.insight as any} />
          <section className="panel p-5"><h2 className="text-[17px] font-semibold">Recent activity</h2>
            {!d.activity.length && <p className="mt-2 text-soft">New contacts, meetings and changes will appear here.</p>}
            <ul className="mt-2">{d.activity.map((a) => <li key={a.id}><Link href={`/${a.table_name}/${a.record_id}`} className="-mx-2 flex items-baseline gap-3 rounded-lg px-2 py-1.5 hover:bg-sunk"><span className="min-w-0 flex-1"><span className="font-medium">{a.record_label}</span> <span className="text-soft">{describe(a)}</span></span><span className="shrink-0 text-[13px] text-faint">{ago(a.at)}</span></Link></li>)}</ul>
          </section>
        </div>
      </div>
    </div>
  );
}
