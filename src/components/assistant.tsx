'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Check, MessageSquarePlus, X } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/format';
import { Md } from './insights';
import { useMe } from './record-form';
import { Spinner } from './ui';
type Action = { id: string; operation: string; summary: string; status: string; origin: string; payload: { lines: { label: string; from?: string; to: string }[] }; result?: { url?: string } | null; message_id?: string };
type Msg = { id: string; role: 'user' | 'assistant'; content: string };
const ASKS = ['Which follow-ups are overdue?', 'Show me all compliance officers I have contacted', 'Which companies have not responded to my outreach?', 'Show me all vendors whose quotations are pending', 'How many prospects are discussing a CIP pilot?', 'Summarise my business activities this week'];
export function ActionCard({ a }: { a: Action }) {
  const [s, setS] = useState(a.status), [url, setUrl] = useState(a.result?.url), [busy, setBusy] = useState(false), [dup, setDup] = useState(false), router = useRouter(), me = useMe();
  const go = async (approve: boolean, allowDuplicate = false) => { setBusy(true); try { const r = await api(`/api/assistant/actions/${a.id}`, 'POST', { approve, allowDuplicate }); setS(r.status); setUrl(r.url); setDup(false); router.refresh(); } catch (e: any) { if (e.duplicates) setDup(true); else toast.error(e.message); } finally { setBusy(false); } };
  return (
    <div className="panel mt-3 p-4" data-action={s}>
      <p className="font-semibold">{a.summary}</p>
      {a.payload.lines?.length > 0 && <dl className="mt-2 space-y-1 text-[14.5px]">{a.payload.lines.map((l) => <div key={l.label} className="grid grid-cols-[8rem_1fr] gap-2"><dt className="text-faint">{l.label}</dt><dd className="whitespace-pre-wrap">{l.from && <><span className="text-faint line-through">{l.from}</span> </>}{l.to}</dd></div>)}</dl>}
      {dup && <p role="alert" className="mt-3 rounded-xl bg-warn-wash px-3 py-2 text-[14px]">A similar record already exists. Add this one anyway?</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">{s === 'pending' ? me.role === 'viewer' ? <span className="text-soft">Your account can’t make changes.</span> : <><button className="btn btn-main btn-sm" disabled={busy} onClick={() => go(true, dup)}>{busy ? <Spinner /> : <Check size={15} />}{dup ? 'Add anyway' : a.operation === 'trash' ? 'Move to trash' : 'Confirm'}</button><button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => go(false)}><X size={15} />Reject</button></> : <span className={s === 'confirmed' ? 'text-good' : 'text-faint'}>{s === 'confirmed' ? 'Saved' : 'Rejected. Nothing was changed.'}{url && <> <Link className="link" href={url}>Open record</Link></>}</span>}</div>
    </div>
  );
}
export function Assistant({ conversation, messages, actions, recent, waiting }: { conversation?: string; messages: Msg[]; actions: Action[]; recent: { id: string; title: string }[]; waiting: Action[] }) {
  const me = useMe(), [cid, setCid] = useState(conversation), [list, setList] = useState(messages), [acts, setActs] = useState(actions), [text, setText] = useState(''), [busy, setBusy] = useState(false), end = useRef<HTMLDivElement>(null), router = useRouter();
  useEffect(() => { if (list.length) end.current?.scrollIntoView({ block: 'end' }); }, [list, busy]);
  const send = async (m: string) => {
    if (!m.trim() || busy) return; setText(''); setBusy(true); const tmp = { id: 'tmp' + Date.now(), role: 'user' as const, content: m }; setList((l) => [...l, tmp]);
    try { const r = await api('/api/assistant', 'POST', { message: m, conversationId: cid }); setCid(r.conversationId); setList((l) => [...l, { id: r.messageId, role: 'assistant', content: r.text }]); setActs((a) => [...a, ...r.actions]); if (!cid) { window.history.replaceState(null, '', `/assistant?c=${r.conversationId}`); router.refresh(); } }
    catch (e: any) { setList((l) => l.filter((x) => x.id !== tmp.id)); setText(m); toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_240px]">
      <div className="flex min-h-[calc(100dvh-190px)] min-w-0 flex-col lg:min-h-[calc(100dvh-130px)]">
        <header className="flex items-center gap-2"><h1 className="mr-auto text-[24px] font-semibold sm:text-[27px]">AI assistant</h1>{list.length > 0 && <a className="btn btn-quiet" href="/assistant"><MessageSquarePlus size={16} />New chat</a>}</header>
        {waiting.length > 0 && <section className="mt-4"><h2 className="font-semibold">Waiting for your approval</h2><p className="text-soft">A connected AI app asked to make these changes.</p>{waiting.map((a) => <ActionCard key={a.id} a={a} />)}</section>}
        {!me.gemini ? <div className="panel mt-5 p-6"><h2 className="text-[17px] font-semibold">Gemini isn’t connected yet</h2><p className="mt-1 max-w-lg text-soft">The assistant needs a Gemini API key on the server. Once it’s added, you can ask about any record and have changes prepared for you to confirm.</p><Link className="btn btn-main mt-4" href="/integrations">See how to connect</Link></div> : <>
          <div className="flex-1 py-5" aria-live="polite">
            {!list.length && <div className="pt-4"><p className="max-w-lg text-[17px]">Ask about your companies, contacts, vendors, investors and follow-ups. Answers come from your records, with links to each one.</p><div className="mt-5 grid gap-2 sm:grid-cols-2">{ASKS.map((a) => <button key={a} onClick={() => send(a)} className="panel px-4 py-3.5 text-left hover:border-brand/50 active:scale-[.99]">{a}</button>)}</div></div>}
            <ul className="space-y-6">{list.map((m) => m.role === 'user' ? <li key={m.id} className="ml-auto w-fit max-w-[85%] rounded-3xl rounded-br-lg bg-brand-wash px-4 py-2.5 whitespace-pre-wrap">{m.content}</li> : <li key={m.id} className="max-w-2xl"><Md>{m.content}</Md>{acts.filter((a) => a.message_id === m.id).map((a) => <ActionCard key={a.id} a={a} />)}</li>)}{busy && <li className="flex items-center gap-2 text-soft"><Spinner />Looking through your records</li>}</ul>
            <div ref={end} className="h-2" />
          </div>
          <form className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] flex items-end gap-2 rounded-3xl border bg-panel p-2 pl-4 shadow-float lg:bottom-5" onSubmit={(e) => { e.preventDefault(); send(text); }}><textarea rows={1} aria-label="Ask the assistant" placeholder="Ask about your records, or ask for a change" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } }} className="field-sizing-content max-h-40 min-h-10 flex-1 resize-none bg-transparent py-2 text-[16px] outline-none placeholder:text-faint" /><button className="btn btn-main btn-icon" aria-label="Send" disabled={busy || !text.trim()}><ArrowUp size={19} strokeWidth={2.4} /></button></form>
        </>}
      </div>
      {recent.length > 0 && <aside className="hidden lg:block"><h2 className="px-3 text-[14px] font-medium text-faint">Earlier chats</h2><ul className="mt-1">{recent.map((r) => <li key={r.id}><a href={`/assistant?c=${r.id}`} className={`block truncate rounded-lg px-3 py-2 text-[14px] hover:bg-sunk ${r.id === cid ? 'bg-brand-wash text-brand' : 'text-soft'}`}>{r.title}</a></li>)}</ul></aside>}
    </div>
  );
}
