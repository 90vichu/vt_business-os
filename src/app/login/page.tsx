import { redirect } from 'next/navigation';
import { Mark } from '@/components/shell';
import { currentMember } from '@/lib/auth';
import { LoginForm } from './form';
export const metadata = { title: 'Sign in' };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; link?: string }> }) {
  if (await currentMember()) redirect('/'); const s = await searchParams;
  return <main className="grid min-h-dvh place-items-center p-5"><div className="w-full max-w-sm"><Mark size={52} /><h1 className="mt-6 text-[28px] leading-tight font-semibold">VRENCES Business OS</h1><p className="mt-1 text-soft">Sign in to continue. This app is for VRENCES Technologies team members.</p>{s.link === 'expired' && <p role="alert" className="mt-4 rounded-xl bg-warn-wash px-3 py-2">That link has expired. Ask for a new one below.</p>}<LoginForm next={s.next ?? '/'} /></div></main>;
}
