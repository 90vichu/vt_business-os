'use client';
import { useState } from 'react';
import { Toggle } from '@/components/ui';
import { api } from '@/lib/format';
export function Consent({ app, host, email, canWrite, q }: { app: string; host: string; email: string; canWrite: boolean; q: Record<string, string | undefined> }) {
  const [write, setWrite] = useState(false), [err, setErr] = useState(''), go = async (allow: boolean) => { try { location.href = (await api('/api/oauth/decision', 'POST', { ...q, allow, write })).redirect; } catch (e: any) { setErr(e.message); } };
  return <><h1 className="mt-5 text-xl font-semibold">Let {app} see your business records?</h1><p className="mt-1 text-soft">It will return to {host}. You’re signed in as {email}.</p><p className="mt-4">It will be able to search and read companies, contacts, vendors, investors, opportunities, interactions and follow-ups. Whatever it reads is sent to that app.</p>{canWrite && <div className="mt-2 border-y"><Toggle on={write} onChange={setWrite} label="Also let it suggest changes" hint="New follow-ups and interactions only" /></div>}<p className="mt-4 text-[14px] text-soft">Only continue if you started this yourself. You can disconnect it in Integrations at any time.</p>{err && <p role="alert" className="mt-3 text-bad">{err}</p>}<div className="mt-5 flex justify-end gap-2"><button className="btn btn-quiet" onClick={() => go(false)}>Cancel</button><button className="btn btn-main" onClick={() => go(true)}>Allow</button></div></>;
}
