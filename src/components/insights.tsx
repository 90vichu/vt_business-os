'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import Markdown from 'react-markdown';
import { Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { ago, api } from '@/lib/format';
import { useMe } from './record-form';
import { Spinner } from './ui';
export const Md = ({ children }: { children: string }) => <div className="prose-ai"><Markdown components={{ a: ({ href, children }) => <Link href={href ?? '#'}>{children}</Link>, img: () => null }}>{children}</Markdown></div>;
export function Insights({ facts, insight }: { facts: { key: string; title: string; rows: any[] }[]; insight: { content: string; generated_at: string } | null }) {
  const me = useMe(), [busy, setBusy] = useState(false), [now, setNow] = useState(insight), router = useRouter();
  const write = async () => { setBusy(true); try { setNow(await api('/api/insights', 'POST')); router.refresh(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); } };
  return (
    <section className="panel p-5">
      <div className="flex items-center gap-2"><h2 className="flex-1 text-[17px] font-semibold">Business insights</h2>{me.gemini && facts.length > 0 && <button className="btn btn-quiet btn-sm" disabled={busy} onClick={write}>{busy ? <Spinner /> : <Sparkles size={14} />}{now ? 'Update briefing' : 'Write briefing'}</button>}</div>
      {now && <div className="mt-3 rounded-2xl bg-brand-wash p-4"><Md>{now.content}</Md><p className="mt-2 text-[12.5px] text-soft">Written by Gemini from your records, {ago(now.generated_at)}</p></div>}
      {!facts.length && <p className="mt-2 text-soft">Nothing needs attention. Missed follow-ups, quiet prospects, pending quotations and deadlines will show up here as you add records.</p>}
      <div className="mt-3 space-y-4">{facts.map((f) => <div key={f.key}><h3 className="text-[14px] font-medium text-soft">{f.title}</h3><ul className="mt-1">{f.rows.slice(0, 4).map((r) => <li key={r.entity + r.id}><Link className="-mx-2 flex flex-wrap items-baseline justify-between gap-x-3 rounded-lg px-2 py-1 hover:bg-sunk" href={`/${r.entity}/${r.id}`}><span className="font-medium">{r.title}</span><span className="text-[13.5px] text-faint">{r.detail}</span></Link></li>)}</ul></div>)}</div>
      {!me.gemini && facts.length > 0 && <p className="mt-4 text-[13.5px] text-faint">These lists come straight from your database. <Link className="link" href="/integrations">Connect Gemini</Link> to get a written briefing too.</p>}
    </section>
  );
}
