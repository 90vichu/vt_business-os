import Link from 'next/link';
import { Mail, Phone } from 'lucide-react';
import { Dossier } from '@/components/dossier';
import { SearchField } from '@/components/search-field';
import { Empty, Pill } from '@/components/ui';
import { requirePage } from '@/lib/auth';
import { fmtWhen, relDay } from '@/lib/format';
import { getDossier } from '@/lib/records';
import { search } from '@/lib/search';
export const metadata = { title: 'Search' };
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const me = await requirePage(), q = (await searchParams).q?.trim() ?? '', groups = q ? await search(me, q, 12) : [];
  // When the words clearly name one organisation or person, show everything connected to them first
  const named = groups.filter((g) => ['companies', 'contacts', 'vendors', 'investors'].includes(g.kind)).flatMap((g) => g.hits).filter((h) => h.score >= 0.9 || (h.fuzzy && h.score >= 0.35)).sort((a, b) => b.score - a.score);
  const best = named[0] && (named.length === 1 || named[0].score > named[1].score || named[0].title.toLowerCase() === q.toLowerCase()) ? named[0] : null, d = best && (await getDossier(me, best.kind, best.id));
  return (
    <div className="space-y-6"><h1 className="text-[24px] font-semibold sm:text-[27px]">Search everything</h1><SearchField q={q} />
      {!q && <p className="max-w-xl text-soft">Type a company, person, designation, email, phone number, place, tag, or a phrase from your notes. Small spelling mistakes are fine.</p>}
      {q && !groups.length && <div className="panel"><Empty title={`Nothing matches “${q}”`} body="Check the spelling, or try one word instead of several." /></div>}
      {d && best && <section aria-label={`Best match: ${best.title}`}>{best.fuzzy && <p className="mb-3 text-soft">No exact match for “{q}”. Showing the closest name.</p>}<Dossier entity={best.kind} data={d} tz={me.tz} compact /></section>}
      {groups.length > 0 && <section className="space-y-5 pt-2">{d && <h2 className="text-[19px] font-semibold">All matches</h2>}{groups.map((g) => <div key={g.kind}><h3 className="mb-1.5 font-medium text-soft">{g.label} <span className="num text-faint">{g.hits.length}</span></h3><ul className="panel divide-y">{g.hits.map((h) => <li key={h.id} className="flex items-center gap-1 pr-2"><Link href={`/${h.kind}/${h.id}`} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 hover:text-brand"><span className="min-w-0 flex-1"><span className="font-medium">{h.title}</span><span className="line-clamp-2 block text-[13.5px] text-soft">{[h.date && (h.kind === 'tasks' ? relDay(h.date, me.tz) : fmtWhen(h.date, me.tz, false)), h.subtitle, h.email, h.phone].filter(Boolean).join(', ')}</span></span>{h.status && <Pill>{h.status}</Pill>}</Link>{h.phone && <a className="btn btn-text btn-icon" href={`tel:${h.phone.replace(/[^\d+]/g, '')}`} aria-label={`Call ${h.title}`}><Phone size={17} /></a>}{h.email && <a className="btn btn-text btn-icon" href={`mailto:${h.email}`} aria-label={`Email ${h.title}`}><Mail size={17} /></a>}</li>)}</ul></div>)}</section>}
    </div>
  );
}
